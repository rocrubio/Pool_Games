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

interface Skill {
  /** Seconds behind the ball. */
  reaction: number;
  /** How far off the hand places a player, m. */
  error: number;
  /** How much of its own delay it makes up by reading where the ball goes, 0 to 1. */
  lead: number;
  /** Seconds of winding for a shot: from and to. */
  wind: readonly [number, number];
  /**
   * The longest wind-up on keeper and defence. A long one lifts them out of the way of their own
   * goal, which the better regulars know.
   */
  backWind: number;
  /** Share of its shots and knock-backs it first tries out in its head. */
  foresight: number;
  /** How long it steadies a ball at its feet before striking: a poor player snatches at it. */
  hesitation: number;
  /** Seconds it stays wound up waiting for the lane ahead to open. */
  patience: number;
  /** Share of the time its mind is off a bar. */
  lapse: number;
  /** How strictly the keeper stays between the ball and the goal mouth, 0 to 1. */
  guard: number;
  /** Further from its place than this a key is held; nearer, it taps, which is slower. */
  holdBeyond: number;
  /** Seconds between two taps of a key. */
  tapGap: number;
}

export const FOOSBALL_SKILL: Record<Level, Skill> = {
  // A real beginner: slow, wide of the mark and soft-wristed, but always taking part.
  easy: {
    reaction: 0.6,
    error: 0.095,
    lead: 0,
    wind: [0.1, 0.22],
    backWind: 0.5,
    foresight: 0,
    hesitation: 0.12,
    patience: 0,
    lapse: 0.5,
    guard: 0,
    holdBeyond: 0.11,
    tapGap: 0.08,
  },
  fair: {
    reaction: 0.32,
    error: 0.038,
    lead: 0.3,
    wind: [0.18, 0.33],
    backWind: 0.35,
    foresight: 0.3,
    hesitation: 0.22,
    patience: 0.08,
    lapse: 0.27,
    guard: 0.2,
    holdBeyond: 0.07,
    tapGap: 0.06,
  },
  medium: {
    reaction: 0.23,
    error: 0.025,
    lead: 0.6,
    wind: [0.24, 0.38],
    backWind: 0.22,
    foresight: 0.6,
    hesitation: 0.32,
    patience: 0.2,
    lapse: 0.16,
    guard: 0.4,
    holdBeyond: 0.048,
    tapGap: 0.045,
  },
  strong: {
    reaction: 0.15,
    error: 0.014,
    lead: 0.85,
    wind: [0.3, 0.44],
    backWind: 0.1,
    foresight: 0.85,
    hesitation: 0.4,
    patience: 0.35,
    lapse: 0.07,
    guard: 0.55,
    holdBeyond: 0.032,
    tapGap: 0.035,
  },
  hard: {
    reaction: 0.07,
    error: 0.002,
    lead: 1,
    wind: [0.34, 0.46],
    backWind: 0.05,
    foresight: 1,
    hesitation: 0.46,
    patience: 0.5,
    lapse: 0,
    guard: 0.7,
    holdBeyond: 0.022,
    tapGap: 0.025,
  },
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
  why?: 'shot' | 'clear' | 'push' | 'receive';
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
const TRIES = [0.05, 0.25, 0.4, 0.62];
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
    const err = h.away && !stuck && !trick ? 0 : target - bar.s;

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
    if (stuck && isBehind(rel) && !h.why && !h.plan) {
      const aside = (random(bot) < 0.5 ? -1 : 1) * (0.04 + 0.02 * random(bot));
      h.trick = { aside, wind: 0.06 + 0.2 * random(bot), down: false, at: 0, until: now + 3 };
      continue;
    }
    if (h.plan) {
      // One try at a time, so that no moment costs much.
      const next = h.plan.left.pop();
      if (next !== undefined) {
        const score = foresee(match, i, side, seen, next);
        if (score > h.plan.score) Object.assign(h.plan, { wind: next, score });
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
      if (h.why === 'receive') done ||= rel > 0.012;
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
    const lift = (why: 'shot' | 'clear' | 'push' | 'receive', seconds: number): void => {
      h.why = why;
      h.release = now + seconds;
      send(role, 'shoot', true);
    };
    if (h.away && !stuck) continue;
    if (inPlay && role > 1 && mateShoots && rel < -0.08 && skill.lead >= 0.6) lift('clear', 1.2);
    else if (
      inPlay &&
      role > 1 &&
      rel < -0.085 &&
      rel > -0.2 &&
      onward > 0.25 &&
      random(bot) < skill.lead * 0.2
    ) {
      // Tip up, let it through from behind and strike it as it comes out in front.
      lift('receive', 0.9);
    } else if (
      h.behind &&
      now - h.behind > 0.25 + skill.hesitation &&
      (role > 1 ||
        skill.lead < 0.5 ||
        Math.abs(ballY) > GOAL.width / 2 + 0.04 ||
        now - h.behind > 7)
    ) {
      // It cannot be struck forward from there: winding back knocks it away.
      h.behind = 0;
      if (random(bot) < skill.foresight) plan();
      else lift('push', 0.25 + 0.2 * random(bot));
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
        if (moving > 0.25) wind = Math.min(wind, 0.14 + 0.1 * skill.lead);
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
