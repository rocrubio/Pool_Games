import type { Level } from '../bots/level';
import { createRng } from '../physics/dmath';
import { releaseAll } from './control';
import {
  BALL,
  BARS,
  DT,
  forwardOf,
  GOAL,
  KEEPER,
  MIDFIELD,
  ROLES,
  RULES,
  SLIDE,
  TABLE,
  type Role,
} from './config';
import { OFFSETS } from './geometry';
import type { FoosballMatch, FoosEvent, FoosInput } from './match';
import { copySim, queueInput, simTime, stepSim } from './sim';

/*
 * The regulars at the foosball table. A regular holds the same bars through the same keys as a
 * person, and sees the ball only as it was a reaction time ago.
 */

/** How every regular plays: the same for all of them, so that only the hand and eye differ. */
export const STRATEGY = {
  /** How long a ball at its feet is steadied before striking, seconds. */
  hesitation: 0.35,
  /** Seconds it stays wound up waiting for the lane ahead to open. */
  patience: 0.35,
  /** How long it winds up on keeper and defence, whose long swing would leave the goal open. */
  backWind: 0.1,
  /** How strictly the keeper stays between the ball and the goal mouth, 0 to 1. */
  guard: 0.6,
  /** The front bar tips up out of the way of its own shot from behind. */
  clear: true,
};

type Strategy = typeof STRATEGY;

export interface Skill extends Strategy {
  /** Seconds behind the ball. */
  reaction: number;
  /** How far off the hand places a player, m. */
  error: number;
  /** How much of its own delay it makes up by reading where the ball goes, 0 to 1. */
  lead: number;
  /** Seconds of winding for a shot: from and to. */
  wind: readonly [number, number];
  /** Chance that it tries its shot out in its head first, and so sees the better one. */
  foresight: number;
  /** Share of the time its mind is off a bar. */
  lapse: number;
  /** Further from its place than this a key is held; nearer, it taps, which is slower. */
  holdBeyond: number;
  /** Seconds between two taps of a key. */
  tapGap: number;
}

/**
 * Every number of a regular's hand and eye, from the weakest (0) to the best (1). Each moves one way
 * only, so that a handicap can only hurt.
 */
export function skillAt(q: number): Skill {
  const mix = (worst: number, best: number): number => worst + (best - worst) * q;
  return {
    ...STRATEGY,
    reaction: mix(0.7, 0.07),
    error: mix(0.12, 0.002),
    lead: mix(0, 1),
    wind: [mix(0.1, 0.34), mix(0.22, 0.46)],
    foresight: mix(0, 1),
    lapse: mix(0.6, 0),
    holdBeyond: mix(0.11, 0.022),
    tapGap: mix(0.08, 0.025),
  };
}

/** Where each regular stands on that scale. */
export const FOOSBALL_STANDING: Record<Level, number> = {
  easy: 0,
  fair: 0.25,
  medium: 0.5,
  strong: 0.75,
  hard: 1,
};

export const FOOSBALL_SKILL: Record<Level, Skill> = {
  easy: skillAt(FOOSBALL_STANDING.easy),
  fair: skillAt(FOOSBALL_STANDING.fair),
  medium: skillAt(FOOSBALL_STANDING.medium),
  strong: skillAt(FOOSBALL_STANDING.strong),
  hard: skillAt(FOOSBALL_STANDING.hard),
};

/** After this long on one bar even the weakest sees that the ball is stuck, seconds. */
const STUCK = 5;

/** How often a regular looks and acts, seconds. */
const THINK = 0.01;

interface Seen {
  t: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
}

interface Hand {
  /** The slide key held down, and the world direction it moves the bar. */
  key?: 'up' | 'down';
  way: number;
  nextTap: number;
  /** When to let go of the shoot key, and why it went down. */
  release: number;
  why?: 'shot' | 'clear';
  /** Since when there has been a ball to strike, or one behind the feet. */
  ready: number;
  behind: number;
  /** The winding times still to be tried, and the best so far. */
  plan?: { left: number[]; wind: number; score: number };
  /**
   * Fetching a ball from behind the feet: slid aside by `aside`, then wound up for `wind` seconds
   * and more, slid back and let go.
   */
  trick?: { aside: number; wind: number; down: boolean; at: number; until: number };
  /** Not minding this bar for the moment. */
  away: boolean;
}

export interface FoosBot {
  seat: number;
  level: Level;
  seed: number;
  draws: number;
  next: number;
  seen: Seen[];
  /** The aim error it has just now, and until when. */
  drift: number[];
  driftUntil: number;
  /** When it will press for the kick-off. */
  kickAt: number;
  hands: Hand[];
}

const hand = (): Hand => ({ way: 0, nextTap: 0, release: 0, ready: 0, behind: 0, away: false });

export function createFoosBot(seat: number, level: Level, seed: number): FoosBot {
  return {
    seat,
    level,
    seed,
    draws: 0,
    next: 0,
    seen: [],
    drift: [0, 0, 0, 0],
    driftUntil: 0,
    kickAt: 0,
    hands: [hand(), hand(), hand(), hand()],
  };
}

const random = (bot: FoosBot): number =>
  createRng((bot.seed + Math.imul(bot.draws++, 0x2545f491)) >>> 0)();

const clamp = (v: number, limit: number): number => Math.min(limit, Math.max(-limit, v));

/** A position across the table after bouncing off the side walls. */
function folded(y: number): number {
  const w = TABLE.width - 2 * BALL.radius;
  const u = (((y + w / 2) % (2 * w)) + 2 * w) % (2 * w);
  return (u > w ? 2 * w - u : u) - w / 2;
}

/** How many of the other side's feet stand straight ahead of the ball. */
function blockers(match: FoosballMatch, side: 0 | 1, x: number, y: number): number {
  const dir = forwardOf(side);
  let count = 0;
  BARS.forEach((b, i) => {
    const ahead = (b.x - x) * dir;
    if (b.side === side || ahead <= 0.02) return;
    const s = match.state.sim.bars[i]!.s;
    if (OFFSETS[b.role]!.some((o) => Math.abs(s + o - y) < 0.036)) count++;
  });
  return count;
}

/** Winding times a regular tries out, and how far ahead it follows the ball. */
const TRIES = [0.06, 0.3, 0.6];
const FORESEE = 0.35;

/**
 * What would come of holding shoot on bar `i` for `wind` seconds (none at all for 0), for `side`:
 * the other bars stay as they are.
 */
function foresee(match: FoosballMatch, i: number, side: 0 | 1, seen: Seen, wind: number): number {
  const sim = copySim(match.state.sim);
  sim.queue = [];
  sim.bars.forEach((b, j) => {
    if (j !== i) releaseAll(b);
  });
  Object.assign(sim.ball, { x: seen.x, y: seen.y, z: seen.z, vx: seen.vx, vy: seen.vy });
  const t = simTime(sim);
  if (wind) {
    queueInput(sim, { t, bar: i, key: 'shoot', down: true, fine: false });
    queueInput(sim, { t: t + wind, bar: i, key: 'shoot', down: false, fine: false });
  }
  const dir = forwardOf(side);
  const { ball } = sim;
  for (let k = 0; k < FORESEE / DT; k++) {
    stepSim(sim);
    // Over a wall and gone.
    if (ball.z > TABLE.wallHeight) return -1;
    if (Math.abs(ball.x) > TABLE.length / 2) {
      const inGoal = Math.abs(ball.y) < GOAL.width / 2 && ball.z < GOAL.height;
      return inGoal ? 5 * Math.sign(ball.x * dir) : -1;
    }
    // Come to rest: nothing more will happen.
    if (k > 100 && ball.vx * ball.vx + ball.vy * ball.vy < 0.0004) break;
  }
  return (ball.x + 0.15 * ball.vx) * dir;
}

/** Where a ball cannot be struck forward: winding up would drag it back. */
const isBehind = (rel: number): boolean => rel < 0.012 && rel > -RULES.reach;

/** The key changes this regular makes now. Call it often; it acts every hundredth of a second. */
export function thinkFoos(bot: FoosBot, match: FoosballMatch): FoosInput[] {
  const s = match.state;
  const now = match.time;
  const out: FoosInput[] = [];
  if (s.pausedBy >= 0) {
    // Pausing let go of every key.
    bot.hands = bot.hands.map(hand);
    return out;
  }
  if (now + 1e-9 < bot.next) return out;
  bot.next = now + THINK;

  // Between balls the hands rest.
  if (s.phase === 'rollin' || s.phase === 'between' || s.phase === 'over') {
    for (const i of match.barsOf(bot.seat)) {
      const { role } = BARS[i]!;
      const h = bot.hands[role]!;
      if (h.key) out.push({ role, key: h.key, down: false, t: now });
      if (h.why || h.trick?.down) out.push({ role, key: 'shoot', down: false, t: now });
    }
    bot.hands = bot.hands.map(hand);
    bot.seen = [];
    return out;
  }

  const seat = s.seats[bot.seat]!;
  const skill = FOOSBALL_SKILL[bot.level];
  const { side } = seat;
  const dir = forwardOf(side);
  const { ball } = s.sim;
  bot.seen.push({ t: now, x: ball.x, y: ball.y, z: ball.z, vx: ball.vx, vy: ball.vy });
  while (bot.seen.length > 1 && bot.seen[1]!.t <= now - skill.reaction) bot.seen.shift();
  const seen = bot.seen[0]!;
  const ahead = skill.reaction * skill.lead;
  const ballX = clamp(seen.x + seen.vx * ahead * 0.35, TABLE.length / 2);
  const ballY = folded(seen.y + seen.vy * ahead);

  if (now >= bot.driftUntil) {
    bot.driftUntil = now + 0.3 + 0.4 * random(bot);
    bot.drift = bot.drift.map(() => (random(bot) + random(bot) - 1) * 2 * skill.error);
    for (const h of bot.hands) h.away = random(bot) < skill.lapse;
  }

  const roles = match.barsOf(bot.seat).map((i) => BARS[i]!.role);
  const send = (role: Role, key: FoosInput['key'], down: boolean, later = 0): void => {
    out.push({ role, key, down, t: now + later });
  };

  // The kick-off: a natural moment first.
  if (s.phase === 'kickoff' && !s.rolling && s.kickoff === side && roles.includes(MIDFIELD)) {
    if (!bot.kickAt) bot.kickAt = now + 0.8 + random(bot) * 0.8;
    else if (now >= bot.kickAt) {
      send(MIDFIELD, 'shoot', true);
      send(MIDFIELD, 'shoot', false, 0.08);
      bot.kickAt = 0;
    }
  } else bot.kickAt = 0;

  const moving = Math.hypot(seen.vx, seen.vy);
  for (const i of match.barsOf(bot.seat)) {
    const { role, x } = BARS[i]!;
    const h = bot.hands[role]!;
    const bar = s.sim.bars[i]!;
    const spec = ROLES[role]!;
    /** Positive when the ball is in front of this bar. */
    const rel = (ballX - x) * dir;
    const inPlay = s.phase === 'play' && seen.z < 0.08;

    // Where across the table the ball will cross this bar.
    let y = ballY;
    const time = Math.abs(seen.vx) > 0.15 ? (x - ballX) / seen.vx : -1;
    if (time > 0 && time < 0.8) y = folded(ballY + seen.vy * time * skill.lead);
    // The back bars cover their goal: they stand between the ball and its middle.
    if (role <= 1 && rel > 0.07) {
      const goalX = (-dir * TABLE.length) / 2;
      const share = Math.abs((x - goalX) / (ballX - goalX || 1));
      const cover = y * Math.min(1, share + 0.35 * (1 - skill.lead));
      y = role === KEEPER ? cover : cover + (ballY > 0 ? -0.035 : 0.035);
    }
    // The keeper leaves its goal only for a ball at its feet well to one side.
    const stuck = inPlay && s.holder === i && s.heldFor > STUCK && moving < 0.3;
    if (role === KEEPER && !stuck && (Math.abs(rel) > RULES.reach || Math.abs(ballY) < 0.13)) {
      y += (clamp(y, GOAL.width / 2 - 0.035) - y) * skill.guard;
    }

    const striking = inPlay && rel > 0.006 && rel < 0.064 && moving < 1.2;
    const offset = isBehind(rel) ? 0.02 * (ballY > 0 ? 1 : -1) : 0;
    let wanted = stuck ? ballY : y - offset + bot.drift[role]!;
    const { trick } = h;
    if (trick) wanted = trick.down && now >= trick.at ? ballY : ballY + trick.aside;

    // The player that has least far to go.
    let target = bar.s;
    let far = Infinity;
    for (const o of OFFSETS[role]!) {
      const t = clamp(wanted - o, spec.travel / 2);
      const miss = Math.abs(wanted - o - t) * 10 + Math.abs(t - bar.s);
      if (miss < far) [far, target] = [miss, t];
    }
    let err = h.away && !stuck && !trick ? 0 : target - bar.s;
    // A ball just behind the heels is left alone: a slide into it sends it at their own goal.
    const heeled =
      inPlay && (role <= 1 ? rel < 0.012 && rel > -0.08 : isBehind(rel) && moving < 0.6);
    if (heeled && !trick) err = 0;

    // The slide keys.
    const press = (way: number): 'up' | 'down' => (way * dir > 0 ? 'up' : 'down');
    if (h.key) {
      const stop = (bar.v * bar.v) / (2 * SLIDE.maxAccel) + 0.008;
      if (err * h.way < stop) {
        send(role, h.key, false);
        h.key = undefined;
      }
    } else if (Math.abs(err) > skill.holdBeyond) {
      h.way = Math.sign(err);
      h.key = press(h.way);
      send(role, h.key, true);
    } else if (Math.abs(err) > SLIDE.tapStep && now >= h.nextTap) {
      const key = press(Math.sign(err));
      send(role, key, true);
      send(role, key, false, 0.004);
      h.nextTap = now + skill.tapGap;
    }

    // The shoot key.
    const aligned = OFFSETS[role]!.some((o) => Math.abs(bar.s + o - ballY) < 0.022);
    const behind = inPlay && isBehind(rel) && moving < 0.25;
    h.behind = behind ? h.behind || now : 0;
    const onward = seen.vx * dir;
    // A team-mate further back is about to shoot: get out of its way.
    const mateShoots = match.barsOf(bot.seat).some((j) => {
      const mate = bot.hands[BARS[j]!.role]!;
      const ahead = (ballX - BARS[j]!.x) * dir;
      return (
        j !== i && mate.why === 'shot' && (x - BARS[j]!.x) * dir > 0 && ahead > 0 && ahead < 0.065
      );
    });

    if (trick) {
      const still = s.holder === i && moving < 0.6 && now < trick.until;
      const there = !h.key && Math.abs(err) < 0.012;
      if (!trick.down) {
        if (!still) h.trick = undefined;
        else if (there) {
          trick.down = true;
          trick.at = now + trick.wind;
          send(role, 'shoot', true);
        }
      } else if (!still || (there && now >= trick.at)) {
        send(role, 'shoot', false);
        h.trick = undefined;
        h.ready = h.behind = 0;
      }
      continue;
    }

    if (h.plan) {
      // One try at a time, so that no moment costs much.
      const next = h.plan.left.pop();
      if (next !== undefined) {
        const score = foresee(match, i, side, seen, next);
        if (score > h.plan.score) Object.assign(h.plan, { wind: next, score });
        // A goal is as good as it gets.
        if (score >= 5) h.plan.left = [];
      } else {
        const { wind } = h.plan;
        h.plan = undefined;
        h.ready = h.behind = 0;
        if (wind) {
          h.why = 'shot';
          h.release = now + wind;
          send(role, 'shoot', true);
        }
      }
      continue;
    }
    if (h.why) {
      let done = now >= h.release;
      // A ball getting away is struck at once; one that has come through from behind, too.
      if (h.why === 'shot') {
        const waiting = now < h.release + skill.patience && striking;
        if (role > 1 && waiting && blockers(match, side, ballX, ballY) > 0) done = false;
        done ||= rel > 0.045 && onward > 0.1;
      }
      if (h.why === 'clear') done ||= !mateShoots && (rel > 0.08 || rel < -0.2);
      if (done) {
        send(role, 'shoot', false);
        h.why = undefined;
        h.ready = h.behind = 0;
      }
      continue;
    }
    const plan = (): void => {
      // Leaving the ball alone is the thing to beat, but:
      // A ball that has sat here too long has to be played, even badly.
      const leave = s.heldFor > 3 ? -Infinity : foresee(match, i, side, seen, 0) + 0.03;
      h.plan = { left: [...TRIES], wind: 0, score: leave };
    };
    const fetch = (): void => {
      // Aside, away from the ball, so that nothing is dragged over it.
      let near = Infinity;
      for (const o of OFFSETS[role]!) {
        if (Math.abs(bar.s + o - ballY) < Math.abs(near)) near = bar.s + o - ballY;
      }
      const aside = (near < 0 ? -1 : 1) * 0.065;
      // Deep behind, only a short swing comes down on the right side of the ball.
      // Fully wound up before sliding back, the feet pass over the ball. A deep one on the front
      // bars only needs nudging with the heel.
      const wind = rel > -0.038 ? 0.55 + 0.1 * random(bot) : 0.06 + 0.04 * random(bot);
      h.trick = { aside, wind, down: false, at: 0, until: now + 3 };
    };
    const lift = (why: 'shot' | 'clear', seconds: number): void => {
      h.why = why;
      h.release = now + seconds;
      send(role, 'shoot', true);
    };
    if (h.away && !stuck) continue;
    // From the back bars a deep ball would only go into their own goal: it is left to be put in again.
    if (stuck && isBehind(rel) && (role > 1 || rel > -0.038)) {
      fetch();
      continue;
    }
    if (skill.clear && inPlay && role > 1 && mateShoots && rel < -0.08) lift('clear', 1.2);
    else if (h.behind && now - h.behind > 0.25 + skill.hesitation) {
      // Never wound straight back into: from the back bars that is a goal against.
      h.behind = 0;
      fetch();
    } else if (striking && aligned) {
      if (!h.ready) h.ready = now;
      else if (now - h.ready >= skill.hesitation) {
        const [lo, hi] = skill.wind;
        if (random(bot) < skill.foresight) {
          plan();
          continue;
        }
        let wind = lo + (hi - lo) * random(bot);
        // No time for a long wind-up with a ball that is on the move.
        if (moving > 0.25) wind = Math.min(wind, 0.2);
        if (role <= 1) wind = skill.backWind * (0.85 + 0.3 * random(bot));
        lift('shot', wind);
      }
    } else if (!striking) h.ready = 0;
  }
  return out;
}

/** Runs a match with regulars at some seats for `seconds` of play. */
export function playFoos(
  match: FoosballMatch,
  bots: readonly FoosBot[],
  seconds: number,
): FoosEvent[] {
  const events: FoosEvent[] = [];
  for (let t = 0; t < seconds - 1e-9 && match.state.phase !== 'over'; t += THINK) {
    for (const bot of bots) {
      for (const input of thinkFoos(bot, match)) match.input(bot.seat, input);
    }
    events.push(...match.advance(THINK));
  }
  return events;
}
