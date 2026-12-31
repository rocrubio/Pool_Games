import { createRng } from '../physics/dmath';
import type { Table } from '../physics/table';
import { makeBall, type Ball, type Shot, type SimResult } from '../physics/types';
import { callable, canClaimEight, judgeEight, legalEight } from './eightBall';
import { judgeNine, lowestBall } from './nineBall';
import { ballsOf, judgeCutthroat, legalCutthroat, nextIn, survivor } from './cutthroat';
import { rackBalls, type Reds } from './racks';
import { ballsOn, canClaim, judgeSnooker, needsPenalties, newSnooker, nominable } from './snooker';
import { baulkLine, inD } from './snookerSight';
import { SNOOKER_MARKS } from '../physics/table';
import { headString, reportShot } from './report';
import { spotBall } from './spotting';
import {
  other,
  type Call,
  type ChoiceId,
  type FrameState,
  type Game,
  type SnookerState,
  type Team,
  type Verdict,
} from './types';

export const BEST_OF = [1, 3, 5, 7] as const;
export type BestOf = (typeof BEST_OF)[number];

export interface MatchConfig {
  game: Game;
  /** With three players: first to 1, 2, 3 or 4 frames, the wins a best of 1, 3, 5 or 7 needs. */
  bestOf: BestOf;
  /** Seats of each team in shooting order. Three teams of one in cutthroat. */
  teams: number[][];
  /** Snooker only. */
  reds?: Reds;
}

export interface MatchState {
  config: MatchConfig;
  score: number[];
  frameNumber: number;
  frame: FrameState;
  balls: Ball[];
  winner?: Team;
  /** Visits in a row without a pocketed ball. */
  dry?: number;
}

/** Rack plus cue ball in hand where the first shot is played from. */
function newRack(table: Table, config: MatchConfig, frame: FrameState, seed: number): Ball[] {
  const balls = rackBalls(config.game, seed, config.reds);
  if (config.game === 'snooker') return balls;
  const x = headString(table) - table.spec.ballRadius;
  const out = (frame.gone ?? []).flatMap((t) => ballsOf(frame, balls, t).map((b) => b.id));
  return balls.map((b) => {
    if (b.id === 0) return makeBall(0, x, 0);
    return out.includes(b.id) ? { ...b, state: 'pocketed' } : b;
  });
}

function newFrame(config: MatchConfig, breaker: Team, gone?: Team[]): FrameState {
  const { game } = config;
  const zeros = config.teams.map(() => 0);
  return {
    game,
    breaker,
    // Snooker has no break rules of its own: the first shot is an ordinary one.
    phase: game === 'snooker' ? 'play' : 'break',
    team: breaker,
    order: zeros,
    placement: game === 'snooker' ? 'd' : 'kitchen',
    fouls: zeros,
    pushOutAllowed: false,
    ...(game === 'snooker' ? { snooker: newSnooker() } : {}),
    ...(gone?.length ? { gone } : {}),
  };
}

function setUp(table: Table, m: MatchState, breaker: Team, seed: number): MatchState {
  const frame = newFrame(m.config, breaker, m.frame.gone);
  return { ...m, frame, balls: newRack(table, m.config, frame, seed), dry: 0 };
}

export function startMatch(table: Table, config: MatchConfig, seed: number): MatchState {
  const breaker: Team = Math.floor(createRng(seed)() * config.teams.length);
  const frame = newFrame(config, breaker);
  return {
    config,
    score: config.teams.map(() => 0),
    frameNumber: 1,
    frame,
    balls: newRack(table, config, frame, seed),
  };
}

/** Seat that shoots (or decides) now. */
export function activeSeat(m: MatchState): number {
  const { frame, config } = m;
  const team = frame.choice?.team ?? frame.team;
  const seats = config.teams[team]!;
  return seats[frame.order[team]! % seats.length]!;
}

/** The team that leaves the table moves on to its next player. */
function rotate(from: FrameState, to: FrameState): FrameState {
  const leaves = to.phase === 'play' && to.team !== from.team;
  const pending = to.phase === 'choice' && to.choice!.team !== from.team;
  if (!leaves && !pending) return to;
  const order = [...from.order];
  order[from.team]!++;
  return { ...to, order };
}

export function legalBalls(m: MatchState, call?: Call): number[] {
  const { frame, balls } = m;
  switch (frame.game) {
    case '8-ball':
      return legalEight(frame, balls, call);
    case '9-ball':
      return [lowestBall(balls)];
    case 'cutthroat':
      return legalCutthroat(frame, balls);
    case 'snooker':
      return ballsOn(frame.snooker!.on, balls);
  }
}

/** Balls the player may call (8-ball) or nominate (snooker). */
export function callableBalls(m: MatchState): number[] {
  if (m.frame.phase !== 'play') return [];
  if (m.frame.game === '8-ball') return callable(m.frame, m.balls);
  return m.frame.game === 'snooker' ? nominable(m.frame, m.balls) : [];
}
export const eightCanBeClaimed = (m: MatchState): boolean => canClaimEight(m.frame, m.balls);

/** 8-ball: every shot after the break needs a ball and a pocket. */
export const needsCall = (f: FrameState): boolean => f.game === '8-ball' && f.phase === 'play';
/** Snooker: a colour after a red has to be named. A free ball may be. */
export const needsColour = (f: FrameState): boolean =>
  f.phase === 'play' && f.snooker?.on === 'colour';

export function judge(
  table: Table,
  m: MatchState,
  shot: Shot,
  sim: SimResult,
  call: Call,
  seed = 0,
): { match: MatchState; verdict: Verdict } {
  const report = reportShot(table, m.balls, shot, sim);
  const after = sim.balls.map((b) => ({ ...b }));
  const { frame: f, balls: before } = m;
  const decide = (): Verdict => {
    switch (f.game) {
      case '8-ball':
        return judgeEight(table, f, before, after, report, call);
      case '9-ball':
        return judgeNine(table, f, before, after, report, call);
      case 'cutthroat':
        return judgeCutthroat(table, f, before, after, report);
      case 'snooker':
        return judgeSnooker(f, {
          table,
          before,
          after,
          report,
          call,
          shot,
          sixReds: m.config.reds === 6,
          coin: createRng(seed)() < 0.5 ? 0 : 1,
        });
    }
  };
  const v = decide();
  const frame = rotate(f, v.state);
  const balls = frame.placement === 'none' ? v.balls : cueInHand(table, v.balls, frame);
  const verdict = { ...v, state: frame, balls };
  const dry = report.pocketed.length ? 0 : (m.dry ?? 0) + 1;
  return { match: score({ ...m, frame, balls, dry }), verdict };
}

function score(m: MatchState): MatchState {
  const w = m.frame.winner;
  if (m.frame.phase !== 'over' || w === undefined) return m;
  const total = [...m.score];
  total[w]!++;
  const done = total[w]! > m.config.bestOf / 2;
  return { ...m, score: total, ...(done ? { winner: w } : {}) };
}

const mayStand = (table: Table, f: FrameState, x: number, y: number): boolean =>
  f.placement === 'anywhere' || (f.placement === 'd' ? inD(table, x, y) : x < headString(table));

/** A cue ball in hand that is off the table (or not allowed where it is) gets a legal start. */
function cueInHand(table: Table, balls: Ball[], f: FrameState): Ball[] {
  const cue = balls.find((b) => b.id === 0)!;
  const R = table.spec.ballRadius;
  const free = (x: number, y: number) =>
    balls.every((b) => b.id === 0 || b.state !== 'on' || Math.hypot(b.x - x, b.y - y) > 2 * R);
  if (cue.state === 'on' && mayStand(table, f, cue.x, cue.y) && free(cue.x, cue.y)) return balls;
  const d = f.placement === 'd';
  const wide = d ? SNOOKER_MARKS.dRadius : table.halfW - R;
  for (let x = d ? baulkLine(table) - R : headString(table) - R; x > R - table.halfL; x -= R / 2) {
    for (let k = 0; k * R < wide; k++) {
      for (const y of [k * R, -k * R]) {
        if (free(x, y) && mayStand(table, f, x, y)) {
          return balls.map((b) => (b.id === 0 ? makeBall(0, x, y) : b));
        }
      }
    }
  }
  return balls;
}

/** True where the player may put a cue ball in hand (overlaps are checked separately). */
export function placementAllows(table: Table, f: FrameState, x: number, y = 0): boolean {
  if (f.placement === 'none' || (f.phase !== 'break' && f.phase !== 'play')) return false;
  return mayStand(table, f, x, y);
}

function withoutChoice(f: FrameState): FrameState {
  const next = { ...f };
  delete next.choice;
  return next;
}

export function choose(table: Table, m: MatchState, id: ChoiceId, seed: number): MatchState {
  const { frame } = m;
  const c = frame.choice;
  if (!c || !c.options.includes(id)) return m;
  const play = (over: Partial<FrameState>, from = m.balls): MatchState => {
    const next: FrameState = {
      ...withoutChoice(frame),
      phase: 'play',
      team: c.team,
      placement: c.inHand ?? 'none',
      ...over,
    };
    const balls = next.placement === 'none' ? from : cueInHand(table, from, next);
    return { ...m, frame: next, balls };
  };
  const rack = (breaker: Team): MatchState => {
    const n = setUp(table, m, breaker, seed);
    // The break of the next frame still alternates from the original breaker.
    return { ...n, frame: { ...n.frame, breaker: frame.breaker } };
  };
  const spotted = (n: MatchState): MatchState => ({ ...n, balls: spotBall(table, n.balls, 8) });
  /** The same player shoots again, so that team's rotation goes one step back. */
  const sameAgain = (t: Team): Partial<FrameState> => {
    const order = [...frame.order];
    order[t]!--;
    return { team: t, order };
  };
  /** Ends a foul-and-a-miss sequence. */
  const settled = (over: Partial<SnookerState> = {}): Partial<FrameState> => {
    if (!frame.snooker) return {};
    const snooker = { ...frame.snooker, misses: 0, missRun: 0, ...over };
    delete snooker.replay;
    return { snooker };
  };
  switch (id) {
    case 'accept':
    case 'play':
      return play(settled());
    case 'play-again':
      return play({ ...sameAgain(frame.team), ...settled({ freeBall: false }) });
    case 'cue-anywhere':
      return play({ placement: 'anywhere', ...settled({ freeBall: false }) });
    case 'replace': {
      const k = frame.snooker!;
      const old = k.replay!;
      const snooker = { ...k, on: old.on, freeBall: false };
      delete snooker.replay;
      return play({ ...sameAgain(frame.team), placement: old.placement, snooker }, old.balls);
    }
    case 'kitchen':
      return play({ placement: 'kitchen' });
    case 'spot-continue':
      return spotted(play({}));
    case 'spot-kitchen':
      return spotted(play({ placement: 'kitchen' }));
    case 'break-self':
      return rack(c.team);
    case 'break-again':
      return rack(frame.team);
    case 'hand-back':
      // A push-out may follow the three-ball rule, but never another push-out.
      return play({ ...sameAgain(other(c.team)), pushOutAllowed: c.rule === 'three-ball' });
  }
}

/** Legal balls that are all behind the head string allow one to be spotted on request. */
export function spotRequest(table: Table, m: MatchState): number | undefined {
  const { frame, balls } = m;
  if (frame.phase !== 'play' || frame.placement !== 'kitchen') return undefined;
  const legal = legalBalls(m).map((id) => balls.find((b) => b.id === id)!);
  if (legal.some((b) => b.x >= headString(table))) return undefined;
  return legal.sort((a, b) => b.x - a.x)[0]?.id;
}

export function spotNearest(table: Table, m: MatchState): MatchState {
  const id = spotRequest(table, m);
  return id === undefined ? m : { ...m, balls: spotBall(table, m.balls, id) };
}

/** Everyone agreed there is no progress: same rack again, same player breaks. */
export function rerack(table: Table, m: MatchState, seed: number): MatchState {
  if (m.frame.phase === 'over') return m;
  if (!m.frame.snooker?.decider) return setUp(table, m, m.frame.breaker, seed);
  // On a re-spotted black only the black goes back to its spot.
  const [black] = rackBalls('snooker', 0).filter((b) => b.id === 21);
  const frame: FrameState = { ...withoutChoice(m.frame), phase: 'play', placement: 'd' };
  const balls = m.balls.map((b) =>
    b.id === 21 ? black! : b.id === 0 ? { ...b, state: 'off' as const } : b,
  );
  return { ...m, frame, balls: cueInHand(table, balls, frame) };
}

/** Gives up the match. With three players the other two play on. */
export function concede(table: Table, m: MatchState, team: Team, seed: number): MatchState {
  if (m.winner !== undefined || m.frame.gone?.includes(team)) return m;
  const frame = withoutChoice(m.frame);
  if (m.config.teams.length === 2) {
    return { ...m, frame: { ...frame, phase: 'over' }, winner: other(team) };
  }
  const gone = [...(frame.gone ?? []), team];
  const left = m.config.teams.map((_, t) => t).filter((t) => !gone.includes(t));
  if (left.length === 1)
    return { ...m, frame: { ...frame, phase: 'over', gone }, winner: left[0]! };
  const next = { ...m, frame: { ...frame, gone } };
  if (frame.phase === 'over') return next;
  if (m.frame.phase !== 'play')
    return setUp(table, next, left.find((t) => t > team) ?? left[0]!, seed);
  const mine = ballsOf(frame, m.balls, team).map((b) => b.id);
  const balls = m.balls.map((b) =>
    mine.includes(b.id) ? { ...b, state: 'pocketed' as const } : b,
  );
  const winner = survivor(frame, balls);
  if (winner !== undefined) {
    return score({ ...next, balls, frame: { ...next.frame, phase: 'over', winner } });
  }
  if (frame.team !== team) return { ...next, balls };
  return { ...next, balls, frame: { ...next.frame, team: nextIn(frame, balls, team) } };
}

/** A single snooker frame can be given up only by a side that needs penalty points. */
export function canConcedeFrame(m: MatchState, team: Team): boolean {
  const k = m.frame.snooker;
  return !!k && m.frame.phase !== 'over' && !k.decider && needsPenalties(k, m.balls, team);
}

export function concedeFrame(m: MatchState, team: Team): MatchState {
  if (!canConcedeFrame(m, team)) return m;
  return score({ ...m, frame: { ...withoutChoice(m.frame), phase: 'over', winner: other(team) } });
}

export const canClaimFrame = (m: MatchState): boolean => canClaim(m.frame, m.balls);

export function claimFrame(m: MatchState): MatchState {
  if (!canClaimFrame(m)) return m;
  return score({ ...m, frame: { ...m.frame, phase: 'over', winner: m.frame.team } });
}

export function nextFrame(table: Table, m: MatchState, seed: number): MatchState {
  if (m.frame.phase !== 'over' || m.winner !== undefined) return m;
  const n = m.config.teams.length;
  let breaker = (m.frame.breaker + 1) % n;
  while (m.frame.gone?.includes(breaker)) breaker = (breaker + 1) % n;
  return { ...setUp(table, m, breaker, seed), frameNumber: m.frameNumber + 1 };
}

/** Only between frames. */
export function swapOrder(m: MatchState, team: Team): MatchState {
  if (m.frame.phase !== 'over') return m;
  const teams = m.config.teams.map((t, i) => (i === team ? [...t].reverse() : t));
  return { ...m, config: { ...m.config, teams } };
}
