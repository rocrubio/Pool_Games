import { createRng } from '../physics/dmath';
import type { Table } from '../physics/table';
import { makeBall, type Ball, type Shot, type SimResult } from '../physics/types';
import { callable, canClaimEight, judgeEight, legalEight } from './eightBall';
import { judgeNine, lowestBall } from './nineBall';
import { rackBalls } from './racks';
import { headString, reportShot } from './report';
import { spotBall } from './spotting';
import {
  other,
  type Call,
  type ChoiceId,
  type FrameState,
  type PoolGame,
  type Team,
  type Verdict,
} from './types';

export const BEST_OF = [1, 3, 5, 7] as const;
export type BestOf = (typeof BEST_OF)[number];

export interface MatchConfig {
  game: PoolGame;
  bestOf: BestOf;
  /** Seats of each team in shooting order. */
  teams: [number[], number[]];
}

export interface MatchState {
  config: MatchConfig;
  score: [number, number];
  frameNumber: number;
  frame: FrameState;
  balls: Ball[];
  winner?: Team;
}

/** Rack plus cue ball in hand behind the head string. */
function newRack(table: Table, game: PoolGame, seed: number): Ball[] {
  const x = headString(table) - table.spec.ballRadius;
  return rackBalls(game, seed).map((b) => (b.id === 0 ? makeBall(0, x, 0) : b));
}

function newFrame(game: PoolGame, breaker: Team): FrameState {
  return {
    game,
    breaker,
    phase: 'break',
    team: breaker,
    order: [0, 0],
    placement: 'kitchen',
    fouls: [0, 0],
    pushOutAllowed: false,
  };
}

export function startMatch(table: Table, config: MatchConfig, seed: number): MatchState {
  const breaker: Team = createRng(seed)() < 0.5 ? 0 : 1;
  return {
    config,
    score: [0, 0],
    frameNumber: 1,
    frame: newFrame(config.game, breaker),
    balls: newRack(table, config.game, seed),
  };
}

/** Seat that shoots (or decides) now. */
export function activeSeat(m: MatchState): number {
  const { frame, config } = m;
  const team = frame.choice?.team ?? frame.team;
  const seats = config.teams[team];
  return seats[frame.order[team] % seats.length]!;
}

/** The team that leaves the table moves on to its next player. */
function rotate(from: FrameState, to: FrameState): FrameState {
  const leaves = to.phase === 'play' && to.team !== from.team;
  const pending = to.phase === 'choice' && to.choice!.team !== from.team;
  if (!leaves && !pending) return to;
  const order: [number, number] = [...from.order];
  order[from.team]++;
  return { ...to, order };
}

export function legalBalls(m: MatchState, call?: Call): number[] {
  const { frame, balls } = m;
  return frame.game === '8-ball' ? legalEight(frame, balls, call) : [lowestBall(balls)];
}

export const callableBalls = (m: MatchState): number[] => callable(m.frame, m.balls);
export const eightCanBeClaimed = (m: MatchState): boolean => canClaimEight(m.frame, m.balls);

export const needsCall = (f: FrameState): boolean => f.game === '8-ball' && f.phase === 'play';

export function judge(
  table: Table,
  m: MatchState,
  shot: Shot,
  sim: SimResult,
  call: Call,
): { match: MatchState; verdict: Verdict } {
  const report = reportShot(table, m.balls, shot, sim);
  const after = sim.balls.map((b) => ({ ...b }));
  const f = m.frame.game === '8-ball' ? judgeEight : judgeNine;
  const v = f(table, m.frame, m.balls, after, report, call);
  const frame = rotate(m.frame, v.state);
  const balls = frame.placement === 'none' ? v.balls : cueInHand(table, v.balls, frame);
  const verdict = { ...v, state: frame, balls };
  return { match: score({ ...m, frame, balls }), verdict };
}

function score(m: MatchState): MatchState {
  const w = m.frame.winner;
  if (m.frame.phase !== 'over' || w === undefined) return m;
  const total: [number, number] = [...m.score];
  total[w]++;
  const done = total[w] > m.config.bestOf / 2;
  return { ...m, score: total, ...(done ? { winner: w } : {}) };
}

/** A cue ball in hand that is off the table (or not allowed where it is) gets a legal start. */
function cueInHand(table: Table, balls: Ball[], f: FrameState): Ball[] {
  const cue = balls.find((b) => b.id === 0)!;
  if (cue.state === 'on' && (f.placement === 'anywhere' || cue.x < headString(table))) return balls;
  const R = table.spec.ballRadius;
  const free = (x: number, y: number) =>
    balls.every((b) => b.id === 0 || b.state !== 'on' || Math.hypot(b.x - x, b.y - y) > 2 * R);
  for (let x = headString(table) - R; x > R - table.halfL; x -= R / 2) {
    for (let k = 0; k * R < table.halfW - R; k++) {
      for (const y of [k * R, -k * R]) {
        if (free(x, y)) return balls.map((b) => (b.id === 0 ? makeBall(0, x, y) : b));
      }
    }
  }
  return balls;
}

/** True where the player may put a cue ball in hand (overlaps are checked separately). */
export function placementAllows(table: Table, f: FrameState, x: number): boolean {
  if (f.placement === 'none' || (f.phase !== 'break' && f.phase !== 'play')) return false;
  return f.placement === 'anywhere' || x < headString(table);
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
  const play = (over: Partial<FrameState>): MatchState => {
    const next: FrameState = {
      ...withoutChoice(frame),
      phase: 'play',
      team: c.team,
      placement: 'none',
      ...over,
    };
    const balls = next.placement === 'none' ? m.balls : cueInHand(table, m.balls, next);
    return { ...m, frame: next, balls };
  };
  const rack = (breaker: Team): MatchState => ({
    ...m,
    // The break of the next frame still alternates from the original breaker.
    frame: { ...newFrame(frame.game, breaker), breaker: frame.breaker },
    balls: newRack(table, frame.game, seed),
  });
  const spotted = (n: MatchState): MatchState => ({ ...n, balls: spotBall(table, n.balls, 8) });
  switch (id) {
    case 'accept':
    case 'play':
      return play({});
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
    case 'hand-back': {
      // The same player shoots again, so that team's rotation goes one step back.
      const order: [number, number] = [...frame.order];
      order[other(c.team)]--;
      // A push-out may follow the three-ball rule, but never another push-out.
      return play({ team: other(c.team), pushOutAllowed: c.rule === 'three-ball', order });
    }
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
  return {
    ...m,
    frame: newFrame(m.frame.game, m.frame.breaker),
    balls: newRack(table, m.frame.game, seed),
  };
}

export function concede(m: MatchState, team: Team): MatchState {
  if (m.winner !== undefined) return m;
  return { ...m, frame: { ...withoutChoice(m.frame), phase: 'over' }, winner: other(team) };
}

export function nextFrame(table: Table, m: MatchState, seed: number): MatchState {
  if (m.frame.phase !== 'over' || m.winner !== undefined) return m;
  return {
    ...m,
    frameNumber: m.frameNumber + 1,
    frame: newFrame(m.frame.game, other(m.frame.breaker)),
    balls: newRack(table, m.frame.game, seed),
  };
}

/** Only between frames. */
export function swapOrder(m: MatchState, team: Team): MatchState {
  if (m.frame.phase !== 'over') return m;
  const teams: [number[], number[]] = [[...m.config.teams[0]], [...m.config.teams[1]]];
  teams[team].reverse();
  return { ...m, config: { ...m.config, teams } };
}
