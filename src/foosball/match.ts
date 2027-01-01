import { createRng } from '../physics/dmath';
import {
  BALL,
  barIndex,
  BARS,
  DT,
  forwardOf,
  GOAL,
  MIDFIELD,
  RULES,
  TABLE,
  type Role,
  type Side,
} from './config';
import { LIFTED, releaseAll } from './control';
import { createSim, queueInput, simTime, stepSim } from './sim';
import type { Ball, BarKey, SimEvent, SimEventType, SimState } from './types';

export type Mode = '1v1' | '2v2' | 'practice';
/** The bars a player holds: all four, keeper and defence, or midfield and attack. */
export type Half = 'all' | 'defence' | 'attack';

export interface FoosConfig {
  mode: Mode;
  goals: (typeof RULES.goals)[number];
  games: (typeof RULES.games)[number];
  /** Per seat: a computer partner always agrees to swap. */
  computer: boolean[];
  /** The practising player's side. */
  side?: Side;
}

export interface Seat {
  side: Side;
  half: Half;
}

/** 'kickoff': the ball waits, or rolls, behind a midfield. 'between': a game has just ended. */
export type Phase = 'rollin' | 'play' | 'kickoff' | 'between' | 'over';

/** Everything about a match. Plain data. */
export interface FoosState {
  config: FoosConfig;
  sim: SimState;
  phase: Phase;
  /** Seconds left before the ball rolls in or the next game starts. */
  timer: number;
  goals: [number, number];
  games: [number, number];
  seats: Seat[];
  winner?: Side;
  /** The side that kicks off, and whether its ball is on the way. */
  kickoff: Side;
  rolling: boolean;
  /** Seats that asked to swap, and sides whose swap waits for a stop of play. */
  asks: boolean[];
  swaps: [boolean, boolean];
  /** Seat that paused, or -1; with a countdown running the game is about to go on. */
  pausedBy: number;
  countdown: number;
  /** Dead-ball and goal clocks. */
  inBox: number;
  still: number;
  holder: number;
  heldFor: number;
  seed: number;
  draws: number;
  /** Time not yet made into a whole step. */
  rest: number;
}

export type FoosEventType =
  | SimEventType
  | 'goal'
  | 'rollin'
  | 'kickoff'
  | 'roll'
  | 'dead'
  | 'game'
  | 'match'
  | 'swap'
  | 'pause'
  | 'resume';

export interface FoosEvent extends Omit<SimEvent, 'type'> {
  type: FoosEventType;
  /** The side that scored, kicks off, won, or swapped. */
  side?: Side;
  seat?: number;
  reason?: 'still' | 'held' | 'off';
}

/** One key change from a seat. `t` is match time; left out, it counts now. */
export interface FoosInput {
  /** Only 'tilt' and 'fine' may leave it out, to mean every bar of the seat. */
  role?: Role;
  key: BarKey;
  down: boolean;
  fine?: boolean;
  t?: number;
}

/** A match that was left: the score stays, the ball is put in afresh. */
export interface KeptFoosball {
  config: FoosConfig;
  goals: [number, number];
  games: [number, number];
  seats: Seat[];
  /** A finished match: it stays finished, with its score and the seed that tells it apart. */
  winner?: Side;
  seed?: number;
}

export const HALF_ROLES: Record<Half, readonly Role[]> = {
  all: [0, 1, 2, 3],
  defence: [0, 1],
  attack: [2, 3],
};

function seatsFor(config: FoosConfig): Seat[] {
  if (config.mode === 'practice') return [{ side: config.side ?? 0, half: 'all' }];
  if (config.mode === '1v1') return [0, 1].map((side) => ({ side: side as Side, half: 'all' }));
  return ([0, 1] as const).flatMap((side) => [
    { side, half: 'defence' as const },
    { side, half: 'attack' as const },
  ]);
}

/** Checks a kept match from storage. Undefined if it could not go on. */
export function readKeptFoosball(v: unknown): KeptFoosball | undefined {
  const k = v as KeptFoosball | null | undefined;
  try {
    if (!k) return undefined;
    const { config, goals, games, seats, winner, seed } = k;
    const score = (list: unknown, below: number): boolean =>
      Array.isArray(list) &&
      list.length === 2 &&
      list.every((n) => Number.isInteger(n) && n >= 0 && n < below);
    const wanted = seatsFor(config);
    const over = winner !== undefined;
    const needed = Math.ceil(config.games / 2);
    const sane =
      ['1v1', '2v2', 'practice'].includes(config.mode) &&
      (config.side === undefined || config.side === 0 || config.side === 1) &&
      RULES.goals.includes(config.goals) &&
      RULES.games.includes(config.games) &&
      Array.isArray(config.computer) &&
      score(goals, config.mode === 'practice' ? 1e6 : config.goals + (over ? 1 : 0)) &&
      score(games, needed + (over ? 1 : 0)) &&
      (!over || ((winner === 0 || winner === 1) && games[winner] === needed)) &&
      (seed === undefined || Number.isInteger(seed)) &&
      seats.length === wanted.length &&
      seats.every((s, i) => s.side === wanted[i]!.side && Object.hasOwn(HALF_ROLES, s.half)) &&
      (config.mode !== '2v2' ||
        (seats[0]!.half !== seats[1]!.half && seats[2]!.half !== seats[3]!.half));
    return sane ? k : undefined;
  } catch {
    return undefined;
  }
}

/** How far ahead of the match a key change may be stamped, in seconds. */
const MAX_AHEAD = 0.1;

const isNumbers = (v: object, keys: readonly string[]): boolean =>
  keys.every((k) => Number.isFinite((v as Record<string, unknown>)[k]));

const BALL_FIELDS = ['x', 'y', 'z', 'vx', 'vy', 'vz', 'wx', 'wy', 'wz'] as const;
const BAR_FIELDS = ['s', 'v', 'a', 'w', 'held', 'target', 'mode', 'timer', 'power'] as const;

function isFoosState(v: unknown): v is FoosState {
  try {
    const s = v as FoosState;
    const { sim } = s;
    const seats = seatsFor(s.config).length;
    const pair = (list: unknown): boolean => Array.isArray(list) && list.length === 2;
    return (
      !!readKeptFoosball({ config: s.config, goals: [0, 0], games: [0, 0], seats: s.seats }) &&
      ['rollin', 'play', 'kickoff', 'between', 'over'].includes(s.phase) &&
      pair(s.goals) &&
      pair(s.games) &&
      [...s.goals, ...s.games].every((n) => Number.isInteger(n) && n >= 0) &&
      (s.kickoff === 0 || s.kickoff === 1) &&
      Array.isArray(s.asks) &&
      s.asks.length === seats &&
      pair(s.swaps) &&
      Number.isInteger(s.pausedBy) &&
      s.pausedBy >= -1 &&
      s.pausedBy < seats &&
      isNumbers(s, [
        'timer',
        'countdown',
        'inBox',
        'still',
        'holder',
        'heldFor',
        'seed',
        'draws',
        'rest',
      ]) &&
      Number.isInteger(sim.tick) &&
      sim.tick >= 0 &&
      isNumbers(sim.ball, BALL_FIELDS) &&
      [-1, 0, 1].includes(sim.protect) &&
      isNumbers(sim, ['ghost']) &&
      sim.bars.length === BARS.length &&
      sim.bars.every((b) => isNumbers(b, BAR_FIELDS)) &&
      Array.isArray(sim.queue) &&
      sim.queue.every(
        (i) => Number.isInteger(i.bar) && i.bar >= 0 && i.bar < BARS.length && isNumbers(i, ['t']),
      )
    );
  } catch {
    return false;
  }
}

/** The authority over a foosball match: takes key changes, runs the table and keeps the rules. */
export class FoosballMatch {
  private pending: FoosEvent[] = [];

  private constructor(readonly state: FoosState) {}

  static start(config: FoosConfig, seed: number): FoosballMatch {
    const seats = seatsFor(config);
    const sim = createSim();
    if (config.mode === 'practice') {
      // Nobody plays the other bars: they are held up, out of the way.
      BARS.forEach((bar, i) => {
        if (bar.side !== seats[0]!.side) Object.assign(sim.bars[i]!, { mode: 6, a: LIFTED });
      });
    }
    return new FoosballMatch({
      config: { ...config, computer: seats.map((_, i) => !!config.computer[i]) },
      sim,
      phase: 'rollin',
      timer: RULES.rollInDelay,
      goals: [0, 0],
      games: [0, 0],
      seats,
      kickoff: 0,
      rolling: false,
      asks: seats.map(() => false),
      swaps: [false, false],
      pausedBy: -1,
      countdown: 0,
      inBox: 0,
      still: 0,
      holder: -1,
      heldFor: 0,
      seed,
      draws: 0,
      rest: 0,
    });
  }

  static resume(kept: KeptFoosball, seed: number): FoosballMatch {
    const match = FoosballMatch.start(kept.config, seed);
    match.state.goals = [...kept.goals];
    match.state.games = [...kept.games];
    match.state.seats = kept.seats.map((s) => ({ ...s }));
    if (kept.winner !== undefined) {
      Object.assign(match.state, { phase: 'over', winner: kept.winner, seed: kept.seed ?? seed });
    }
    return match;
  }

  /** Goes on from a state another end sent, or a copy. Undefined if it could not go on. */
  static from(state: unknown): FoosballMatch | undefined {
    return isFoosState(state) ? new FoosballMatch(state) : undefined;
  }

  get time(): number {
    return simTime(this.state.sim);
  }

  keep(): KeptFoosball {
    const s = this.state;
    const over = s.phase === 'over' && s.winner !== undefined;
    return {
      ...(over ? { winner: s.winner!, seed: s.seed } : {}),
      config: s.config,
      goals: s.phase === 'between' ? [0, 0] : [...s.goals],
      games: [...s.games],
      seats: s.seats.map((seat) => ({ ...seat })),
    };
  }

  /** The bars a seat holds now, by index. */
  barsOf(seat: number): number[] {
    const s = this.state.seats[seat];
    return s ? HALF_ROLES[s.half].map((role) => barIndex(s.side, role)) : [];
  }

  /** True while the ball is out of play in a way that allows a swap. */
  get stopped(): boolean {
    const s = this.state;
    return (
      s.pausedBy >= 0 || s.phase === 'rollin' || s.phase === 'between' || s.phase === 'kickoff'
    );
  }

  /** A key change. False if this seat does not hold that bar, or play is paused. */
  input(seat: number, input: FoosInput): boolean {
    const s = this.state;
    const at = s.seats[seat];
    if (!input || !at || s.pausedBy >= 0) return false;
    const held = HALF_ROLES[at.half];
    if (input.role !== undefined && !held.includes(input.role)) return false;
    if (!['up', 'down', 'shoot', 'fine', 'tilt'].includes(input.key)) return false;
    const modifier = input.key === 'tilt' || input.key === 'fine';
    const roles = input.role !== undefined ? [input.role] : modifier ? held : [];
    if (!roles.length) return false;
    // Whatever time the sender gives, it counts now or very soon.
    const now = this.time;
    const t = Number.isFinite(input.t) ? Math.min(Math.max(input.t!, now), now + MAX_AHEAD) : now;
    const kicks =
      s.phase === 'kickoff' &&
      !s.rolling &&
      at.side === s.kickoff &&
      input.role === MIDFIELD &&
      input.key === 'shoot' &&
      input.down;
    if (kicks) {
      // This press only sends the ball on its way; it does not wind the bar up.
      s.rolling = true;
      this.emit({ type: 'roll', side: s.kickoff });
      return true;
    }
    for (const role of roles) {
      queueInput(s.sim, {
        t,
        bar: barIndex(at.side, role),
        key: input.key,
        down: !!input.down,
        fine: !!input.fine,
      });
    }
    return true;
  }

  pause(seat: number): boolean {
    const s = this.state;
    if (!s.seats[seat] || s.phase === 'over') return false;
    s.pausedBy = seat;
    s.countdown = 0;
    s.rest = 0;
    s.sim.queue = [];
    s.sim.bars.forEach(releaseAll);
    this.emit({ type: 'pause', seat });
    this.applySwaps();
    return true;
  }

  /** Any player can go on; play starts after a countdown. */
  unpause(seat: number): boolean {
    const s = this.state;
    if (!s.seats[seat] || s.pausedBy < 0 || s.countdown > 0) return false;
    s.countdown = RULES.countdown;
    return true;
  }

  /** In 2v2: asks the partner to swap, or agrees. */
  askSwap(seat: number): boolean {
    const s = this.state;
    const at = s.seats[seat];
    if (s.config.mode !== '2v2' || !at || s.swaps[at.side] || s.phase === 'over') return false;
    const partner = s.seats.findIndex((o, i) => i !== seat && o.side === at.side);
    s.asks[seat] = true;
    if (s.asks[partner] || s.config.computer[partner]) {
      s.asks[seat] = s.asks[partner] = false;
      s.swaps[at.side] = true;
      if (this.stopped) this.applySwaps();
    }
    return true;
  }

  /** A computer takes a seat over, or hands it back. */
  setComputer(seat: number, computer: boolean): void {
    if (this.state.seats[seat]) this.state.config.computer[seat] = computer;
  }

  /** Practice only: a new ball through the side hole. */
  putBack(): boolean {
    const s = this.state;
    if (s.config.mode !== 'practice' || s.pausedBy >= 0) return false;
    this.takeOut(0);
    return true;
  }

  /** Runs on by `seconds` of real time and tells what happened. */
  advance(seconds: number): FoosEvent[] {
    const s = this.state;
    let left = s.rest + Math.min(0.5, Math.max(0, seconds));
    while (left >= DT - 1e-9) {
      left -= DT;
      if (s.pausedBy < 0) this.step();
      else if (s.countdown > 0) {
        s.countdown -= DT;
        if (s.countdown < DT / 2) {
          this.emit({ type: 'resume', seat: s.pausedBy });
          s.countdown = 0;
          s.pausedBy = -1;
        }
      }
    }
    s.rest = s.pausedBy < 0 || s.countdown > 0 ? left : 0;
    return this.pending.splice(0);
  }

  private emit(e: { type: FoosEventType; strength?: number } & Partial<FoosEvent>): void {
    this.pending.push({ strength: 0, t: this.time, ...e });
  }

  private random(): number {
    const s = this.state;
    return createRng((s.seed + Math.imul(s.draws++, 0x2545f491)) >>> 0)();
  }

  private applySwaps(): void {
    const s = this.state;
    for (const side of [0, 1] as const) {
      if (!s.swaps[side]) continue;
      s.swaps[side] = false;
      const pair = s.seats.filter((seat) => seat.side === side);
      [pair[0]!.half, pair[1]!.half] = [pair[1]!.half, pair[0]!.half];
      BARS.forEach((bar, i) => {
        if (bar.side === side) releaseAll(s.sim.bars[i]!);
      });
      this.emit({ type: 'swap', side });
    }
  }

  private step(): void {
    const s = this.state;
    const { sim } = s;
    const events: SimEvent[] = [];
    stepSim(sim, events);
    for (const e of events) this.pending.push(e);

    if (s.phase === 'play') this.judge();
    else if (s.phase === 'kickoff') {
      if (s.rolling) this.roll();
    } else if (s.phase === 'rollin') {
      s.timer -= DT;
      if (s.timer <= 0) this.rollIn();
    } else if (s.phase === 'between') {
      s.timer -= DT;
      if (s.timer <= 0) {
        s.goals = [0, 0];
        this.takeOut(RULES.rollInDelay);
      }
    }
  }

  /** Takes the ball out of play; another rolls in after `delay`. */
  private takeOut(delay: number): void {
    const s = this.state;
    s.phase = 'rollin';
    s.timer = delay;
    s.rolling = false;
    s.sim.live = false;
    s.sim.protect = -1;
    s.sim.ghost = 0;
    this.applySwaps();
  }

  private place(x: number, y: number): Ball {
    const ball: Ball = { x, y, z: BALL.radius, vx: 0, vy: 0, vz: 0, wx: 0, wy: 0, wz: 0 };
    this.state.sim.ball = ball;
    return ball;
  }

  private startPlay(): void {
    const s = this.state;
    s.phase = 'play';
    s.sim.live = true;
    s.inBox = s.still = s.heldFor = 0;
    s.holder = -1;
  }

  /** Through the hole in the side wall at the middle line, with a small random push. */
  private rollIn(): void {
    const ball = this.place(0, -TABLE.width / 2 + BALL.radius);
    ball.vy = 0.55 + 0.3 * this.random();
    ball.vx = (this.random() < 0.5 ? -1 : 1) * (0.1 + 0.25 * this.random());
    ball.wx = -ball.vy / BALL.radius;
    ball.wy = ball.vx / BALL.radius;
    this.startPlay();
    this.emit({ type: 'rollin', strength: ball.vy });
  }

  /** The kick-off ball rolls gently from behind to the feet of the middle midfielder. */
  private roll(): void {
    const s = this.state;
    const bar = barIndex(s.kickoff, MIDFIELD);
    const dir = forwardOf(s.kickoff);
    const { ball } = s.sim;
    const stop = BARS[bar]!.x + dir * RULES.kickoffAhead;
    const dx = stop - ball.x;
    const time = Math.max(DT, (dx * dir) / RULES.kickoffSpeed);
    ball.vx = dir * RULES.kickoffSpeed;
    ball.vy = (s.sim.bars[bar]!.s - ball.y) / Math.max(time, 0.05);
    ball.x += ball.vx * DT;
    ball.y += ball.vy * DT;
    ball.wx = -ball.vy / BALL.radius;
    ball.wy = ball.vx / BALL.radius;
    if (dx * dir > 0) return;
    this.place(stop, ball.y);
    s.rolling = false;
    s.sim.protect = s.kickoff;
    // The others stay unable to touch it until this side has.
    s.sim.ghost = BARS.reduce((m, b, i) => (b.side === s.kickoff ? m : m | (1 << i)), 0);
    this.startPlay();
  }

  /** After a step of play: goals and dead balls. */
  private judge(): void {
    const s = this.state;
    const { ball } = s.sim;
    const ax = Math.abs(ball.x);
    const inGoal = ax > TABLE.length / 2 && Math.abs(ball.y) < GOAL.width / 2;
    const off =
      !Number.isFinite(ball.x + ball.y + ball.z) ||
      Math.abs(ball.y) > TABLE.width / 2 + BALL.radius ||
      (ax > TABLE.length / 2 + BALL.radius && !(inGoal && ball.z < GOAL.height)) ||
      ball.z > 0.8;
    if (off) return this.dead('off');

    s.inBox = inGoal && ball.z < GOAL.scoredBelow ? s.inBox + DT : 0;
    if (s.inBox > 0) {
      if (s.inBox >= RULES.goalSettle) {
        // Nothing counts before the kick-off side has touched the ball.
        if (s.sim.protect >= 0) this.dead('off');
        else this.goal(ball.x > 0 ? 0 : 1);
      }
      return;
    }

    const speed = Math.hypot(ball.vx, ball.vy, ball.vz);
    s.still = speed < RULES.stillSpeed ? s.still + DT : 0;
    // A bar held up, in practice, has nobody within reach of anything.
    const down = (i: number): boolean => s.sim.bars[i]!.mode !== 6;
    const reachable =
      ball.z < 0.06 && BARS.some((b, i) => down(i) && Math.abs(ball.x - b.x) <= RULES.reach);
    if (s.still >= RULES.deadStill && !reachable) return this.dead('still');

    const zone =
      ball.z < 0.1 ? BARS.findIndex((b, i) => down(i) && Math.abs(ball.x - b.x) < 0.075) : -1;
    if (zone >= 0 && zone !== s.holder) {
      s.holder = zone;
      s.heldFor = 0;
    } else s.heldFor += DT;
    if (s.heldFor >= RULES.deadOneBar) this.dead('held');
  }

  private dead(reason: 'still' | 'held' | 'off'): void {
    this.emit({ type: 'dead', reason });
    this.takeOut(RULES.rollInDelay);
  }

  private goal(side: Side): void {
    const s = this.state;
    s.goals[side]++;
    this.emit({ type: 'goal', side });
    if (s.config.mode === 'practice') return this.takeOut(RULES.rollInDelay);
    s.sim.live = false;
    if (s.goals[side] >= s.config.goals) {
      s.games[side]++;
      this.emit({ type: 'game', side });
      if (s.games[side] > s.config.games / 2) {
        s.winner = side;
        s.phase = 'over';
        this.emit({ type: 'match', side });
      } else {
        s.phase = 'between';
        s.timer = RULES.gameBreak;
        this.applySwaps();
      }
      return;
    }
    const other = (1 - side) as Side;
    s.kickoff = other;
    s.rolling = false;
    s.phase = 'kickoff';
    s.sim.ghost = 0;
    const behind = BARS[barIndex(other, MIDFIELD)]!.x - forwardOf(other) * RULES.kickoffBehind;
    this.place(behind, 0);
    this.emit({ type: 'kickoff', side: other });
    this.applySwaps();
  }
}
