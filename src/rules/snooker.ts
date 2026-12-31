import type { Table } from '../physics/table';
import { makeBall, type Ball, type Shot } from '../physics/types';
import { COLOUR_NAMES, snookerSpots } from './racks';
import type { ShotReport } from './report';
import { canReach, hasFullPath, inD, isSnookered, isSnookeredBy } from './snookerSight';
import { spotColours } from './spotting';
import {
  other,
  type Call,
  type ChoiceId,
  type Foul,
  type FrameState,
  type On,
  type SnookerState,
  type Team,
  type Verdict,
} from './types';

const BLACK = 21;
const isRed = (id: number): boolean => id <= 15;
export const valueOf = (id: number): number => (isRed(id) ? 1 : id - 14);
export const colourName = (id: number): string => (isRed(id) ? 'red' : COLOUR_NAMES[id - 16]!);

const live = (balls: readonly Ball[]): number[] =>
  balls.filter((b) => b.id > 0 && b.state === 'on').map((b) => b.id);
const redsOf = (balls: readonly Ball[]): number[] => live(balls).filter(isRed);
const lowestColour = (balls: readonly Ball[]): number =>
  Math.min(...live(balls).filter((id) => !isRed(id)));

/** The ball on for a new visit. */
export const freshOn = (balls: readonly Ball[]): On =>
  redsOf(balls).length ? 'red' : lowestColour(balls);

export const newSnooker = (): SnookerState => ({
  points: [0, 0],
  visit: 0,
  on: 'red',
  freeBall: false,
  decider: false,
  misses: 0,
  missRun: 0,
});

/** Balls on without counting a free ball. */
export function ballsOn(on: On, balls: readonly Ball[]): number[] {
  if (on === 'red') return redsOf(balls);
  if (on === 'colour') return live(balls).filter((id) => !isRed(id));
  return [on];
}

/** Balls the striker may nominate: any colour, or any ball not on as a free ball. */
export function nominable(s: FrameState, balls: readonly Ball[]): number[] {
  const k = s.snooker!;
  if (k.on === 'colour') return ballsOn('colour', balls);
  if (!k.freeBall) return [];
  const on = ballsOn(k.on, balls);
  return live(balls).filter((id) => !on.includes(id));
}

/** Points still on the table for a side that clears it. */
export function pointsLeft(on: On, balls: readonly Ball[]): number {
  const colours = live(balls)
    .filter((id) => !isRed(id))
    .reduce((sum, id) => sum + valueOf(id), 0);
  return redsOf(balls).length * 8 + (on === 'colour' ? 7 : 0) + colours;
}

/** Whether a side can no longer win without penalty points. */
export function needsPenalties(k: SnookerState, balls: readonly Ball[], side: Team): boolean {
  return k.points[1 - side]! - k.points[side]! > pointsLeft(k.on, balls);
}
const anyNeeds = (k: SnookerState, balls: readonly Ball[]): boolean =>
  needsPenalties(k, balls, 0) || needsPenalties(k, balls, 1);

/** With only the black left and a lead of more than 7, the striker may claim the frame. */
export function canClaim(s: FrameState, balls: readonly Ball[]): boolean {
  const k = s.snooker;
  if (!k || s.phase !== 'play') return false;
  const left = live(balls);
  return left.length === 1 && left[0] === BLACK && k.points[s.team]! - k.points[1 - s.team]! > 7;
}

/** The aim line does not touch the nominated colour at all, so the red was the target. */
function playedAtRed(table: Table, before: readonly Ball[], shot: Shot, colour?: number): boolean {
  if (colour === undefined) return true;
  const cue = before.find((b) => b.id === 0)!;
  const c = before.find((b) => b.id === colour)!;
  const [px, py] = [c.x - cue.x, c.y - cue.y];
  const [dx, dy] = [Math.cos(shot.angle), Math.sin(shot.angle)];
  const touches = px * dx + py * dy > 0 && Math.abs(px * dy - py * dx) < 2 * table.spec.ballRadius;
  return !touches;
}

export interface SnookerShot {
  table: Table;
  before: readonly Ball[];
  after: Ball[];
  report: ShotReport;
  call: Call;
  shot: Shot;
  sixReds: boolean;
  /** Decides who plays the re-spotted black. */
  coin: Team;
}

export function judgeSnooker(s: FrameState, x: SnookerShot): Verdict {
  const { table, before, after, report: r, shot } = x;
  const k = s.snooker!;
  const allowed = nominable(s, before);
  const nominated =
    x.call.ball !== undefined && allowed.includes(x.call.ball) ? x.call.ball : undefined;
  const free = k.on !== 'colour' && k.freeBall ? nominated : undefined;
  const realOn =
    k.on === 'colour' ? (nominated === undefined ? [] : [nominated]) : ballsOn(k.on, before);
  /** What may be hit first. */
  const target = free === undefined ? realOn : [free];
  const mayPot = free === undefined ? realOn : [free, ...realOn];
  const onValue =
    k.on === 'red'
      ? 1
      : k.on === 'colour'
        ? nominated === undefined
          ? 7
          : valueOf(nominated)
        : valueOf(k.on);
  const worth = (...ids: number[]): number =>
    Math.max(4, onValue, ...ids.map((id) => (id === free ? onValue : valueOf(id))));
  const onName =
    free !== undefined
      ? `the ${colourName(free)}, your free ball`
      : k.on === 'red'
        ? 'a red'
        : `the ${k.on === 'colour' ? (nominated === undefined ? 'colour' : colourName(nominated)) : colourName(k.on)}`;

  // --- fouls ------------------------------------------------------------------------------
  const fouls: Foul[] = [];
  const foul = (rule: Foul['rule'], text: string, points: number) =>
    fouls.push({ rule, text, points });
  const cue = before.find((b) => b.id === 0)!;
  const [first] = r.first;
  // A touching ball that is on counts as hit when the cue ball is played away from it.
  const touchingOn = r.touching.some((id) => mayPot.includes(id));
  const pushed = r.first.filter((id) => r.touching.includes(id));

  let failed = false;
  if (first === undefined) {
    // Playing away from a touching ball that is on needs no other contact.
    if (!touchingOn) {
      failed = true;
      foul('cue-ball', 'The cue ball hit nothing.', worth());
    }
  } else if (pushed.length) {
    foul('push', 'Push: the touching ball moved. Play away from it.', worth(...pushed));
  } else if (touchingOn) {
    // Nothing more to check about the first contact.
  } else if (r.first.length > 1) {
    const reds = k.on === 'red' && r.first.every(isRed);
    const withFree = free !== undefined && r.first.every((id) => mayPot.includes(id));
    if (!reds && !withFree)
      foul('two-balls', 'Two balls were hit at the same moment.', worth(...r.first));
  } else if (!target.includes(first)) {
    failed = true;
    if (k.on === 'colour' && isRed(first) && playedAtRed(table, before, shot, nominated)) {
      foul('seven', 'A red was played twice in a row.', 7);
    } else {
      foul(
        'not-on',
        `The ${colourName(first)} was hit first; it had to be ${onName}.`,
        worth(first),
      );
    }
  }
  for (const { ball } of r.pocketed) {
    if (!mayPot.includes(ball))
      foul('not-on', `The ${colourName(ball)} was potted but was not on.`, worth(ball));
  }
  for (const id of r.off) foul('off-table', `The ${colourName(id)} left the table.`, worth(id));
  if (r.cuePocketed) foul('cue-ball', 'The cue ball was potted.', worth());
  if (r.cueOff) foul('cue-ball', 'The cue ball left the table.', worth());
  if (r.doubleHitOn !== undefined) {
    foul(
      'double-hit',
      'Double hit: the cue ball was too close to play straight into that ball.',
      worth(r.doubleHitOn),
    );
  }
  if (r.jumped) foul('jump', 'Jump shot: the cue ball went over a ball.', worth());
  if (s.placement === 'd' && !inD(table, cue.x, cue.y)) {
    foul('from-d', 'The cue ball was not played from the D.', worth());
  }
  if (k.on === 'colour' && nominated === undefined && fouls.length) {
    foul('seven', 'Foul before a colour was nominated.', 7);
  }

  const cueGone = r.cuePocketed || r.cueOff;
  const scored = fouls.length
    ? []
    : r.pocketed.map((p) => p.ball).filter((id) => mayPot.includes(id));
  // Snookering the opponent behind the free ball, or behind the nominated colour in 6 reds.
  const screen = free ?? (x.sixReds && k.on === 'colour' ? nominated : undefined);
  if (!fouls.length && !scored.length && screen !== undefined) {
    const onlyTwo = live(after).length === 2;
    if (
      !(free !== undefined && onlyTwo) &&
      isSnookeredBy(table, after, ballsOn(freshOn(after), after), screen)
    ) {
      const rule = free === undefined ? 'six-reds' : 'free-ball';
      const which = free === undefined ? 'nominated colour' : 'free ball';
      foul(rule, `The opponent was left snookered behind the ${which}.`, worth());
    }
  }

  // --- table after the shot -----------------------------------------------------------------
  const down = [...r.pocketed.map((p) => p.ball), ...r.off].filter((id) => !isRed(id));
  const staysDown = (id: number) => !fouls.length && id === k.on;
  const balls = spotColours(
    table,
    after,
    down.filter((id) => !staysDown(id)),
  );
  const opponent = other(s.team);
  const points: [number, number] = [...k.points];
  const clean: SnookerState = {
    ...k,
    points,
    freeBall: false,
    misses: 0,
    missRun: 0,
  };
  delete clean.replay;
  const wasBlackOnly = live(before).length === 1;

  const finish = (message: string): Verdict => {
    const [a, b] = points;
    if (a !== b) {
      return {
        state: { ...s, phase: 'over', placement: 'none', winner: a > b ? 0 : 1, snooker: clean },
        balls,
        fouls,
        message: `${message} Frame over, ${Math.max(a, b)}–${Math.min(a, b)}.`,
        rule: fouls[0]?.rule ?? 'black-end',
      };
    }
    const black = snookerSpots().black;
    return {
      state: {
        ...s,
        phase: 'play',
        team: x.coin,
        placement: 'd',
        snooker: { ...clean, visit: 0, on: BLACK, decider: true },
      },
      balls: balls.map((q) => (q.id === BLACK ? makeBall(BLACK, black.x, black.y) : q)),
      fouls,
      message: `${message} Scores are level: the black is re-spotted and the first pot or foul decides.`,
      rule: 'black-end',
    };
  };

  if (!fouls.length) {
    const gained = scoreFor(k.on, scored, onValue);
    points[s.team]! += gained;
    if (live(balls).length === 0 || (wasBlackOnly && gained > 0))
      return finish('The black is potted.');
    if (!gained) {
      return {
        state: {
          ...s,
          phase: 'play',
          team: opponent,
          placement: 'none',
          snooker: { ...clean, visit: 0, on: freshOn(balls) },
        },
        balls,
        fouls,
        message: k.visit
          ? `Break of ${k.visit}. The turn passes.`
          : 'No ball potted. The turn passes.',
        rule: k.on === 'red' || k.on === 'colour' ? 'red-then-colour' : 'clearance',
      };
    }
    const next: On = k.on === 'red' ? 'colour' : freshOn(balls);
    return {
      state: {
        ...s,
        phase: 'play',
        placement: 'none',
        snooker: { ...clean, visit: k.visit + gained, on: next },
      },
      balls,
      fouls,
      message: `${gained} ${gained === 1 ? 'point' : 'points'}. Break ${k.visit + gained}.`,
      rule: k.on === 'red' || k.on === 'colour' ? 'red-then-colour' : 'clearance',
    };
  }

  // --- foul -----------------------------------------------------------------------------------
  const worst = fouls.reduce((a, b) => (b.points! > a.points! ? b : a));
  points[opponent]! += worst.points!;
  const text = `Foul, ${worst.points} points. ${fouls.map((f) => f.text).join(' ')}`;
  if (wasBlackOnly) return finish(text);

  const on = freshOn(balls);
  const next: SnookerState = { ...clean, visit: 0, on };
  let message = text;
  let rule = worst.rule;
  const options: ChoiceId[] = ['play', 'play-again'];
  if (failed) {
    const aimable = free === undefined && k.on === 'colour' ? ballsOn('colour', before) : target;
    const full =
      r.touching.some((id) => aimable.includes(id)) || hasFullPath(table, before, aimable);
    const repeat = full && k.misses > 0;
    const needed = anyNeeds(k, before) || anyNeeds(next, balls);
    if (repeat || (!needed && canReach(table, before, aimable))) {
      rule = 'miss';
      const misses = full ? k.misses + 1 : 0;
      const missRun = k.missRun + 1;
      if (misses >= 3) {
        return {
          state: { ...s, phase: 'over', placement: 'none', winner: opponent, snooker: next },
          balls,
          fouls,
          message: `${text} Third miss with a clear path. Frame lost.`,
          rule: 'miss-frame',
        };
      }
      message = `${text} Foul and a miss.`;
      if (x.sixReds && missRun >= 5) {
        if (!needed) options.push('cue-anywhere');
        rule = 'six-reds';
      } else {
        options.push('replace');
        next.replay = { balls: before.map((b) => ({ ...b })), on: k.on, placement: s.placement };
        next.misses = misses;
        next.missRun = missRun;
        if (misses === 2) message += ' Warning: a third miss from there loses the frame.';
        if (x.sixReds && missRun === 4) message += ' Warning: one more miss gives extra options.';
      }
    }
  }
  if (isSnookered(table, balls, ballsOn(on, balls), cueGone)) {
    next.freeBall = true;
    message += ' Free ball.';
  }
  return {
    state: {
      ...s,
      phase: 'choice',
      placement: 'none',
      choice: {
        team: opponent,
        rule: 'after-foul',
        options,
        ...(cueGone ? { inHand: 'd' as const } : {}),
      },
      snooker: next,
    },
    balls,
    fouls,
    message,
    rule,
  };
}

function scoreFor(on: On, scored: number[], onValue: number): number {
  if (on === 'red') return scored.length;
  // A free ball and the ball on together score only once.
  return scored.length ? onValue : 0;
}
