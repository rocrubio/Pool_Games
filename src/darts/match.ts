import { createRng } from '../physics/dmath';
import { bedAt, bedWords, type Bed, type Multiplier, type Point } from './board';
import { checkout } from './checkout';
import { DARTS_PER_VISIT } from './config';
import { landingOf, readRelease, type Release } from './release';

export const DARTS_GAMES = ['501', '301', 'cricket', 'clock', 'practice'] as const;
export type DartsGame = (typeof DARTS_GAMES)[number];
export const LEG_CHOICES = [1, 3, 5] as const;

/** The numbers of cricket, in the order of each side's marks. 25 is the bull. */
export const CRICKET_NUMBERS = [20, 19, 18, 17, 16, 15, 25] as const;
/** Steps of round the clock: 1 to 20 and the bull. */
export const CLOCK_STEPS = 21;

export interface DartsConfig {
  readonly game: DartsGame;
  /** 501 and 301: finish on a double or the inner bull. */
  readonly doubleOut: boolean;
  /** Best of 1, 3 or 5 legs; with more than two sides the first to 1, 2 or 3. */
  readonly bestOf: (typeof LEG_CHOICES)[number];
  /** Seats of each side in throwing order: 2 to 4 sides of one or two of two; practice one. */
  readonly teams: readonly (readonly number[])[];
}

export interface Dart {
  /** Where it reached the board. */
  readonly at: Point;
  readonly bed: Bed;
  /** What it added to the average: points, marks in cricket, steps round the clock. */
  readonly gain: number;
}

export interface Visit {
  readonly seat: number;
  readonly darts: readonly Dart[];
  /** The sum of the darts' gains; 0 for a bust. */
  readonly scored: number;
  readonly bust: boolean;
}

export interface SeatStats {
  readonly darts: number;
  /** What the average is made of: points, marks in cricket, steps round the clock. */
  readonly total: number;
  /** Highest score finished in one visit (501 and 301). */
  readonly checkout: number;
}

/** What is hit in practice. Without a multiplier any ring of the number counts. */
export interface Target {
  readonly number: number;
  readonly multiplier?: Multiplier;
}

/** The whole match, plain data that can be saved and sent. */
export interface DartsState {
  readonly config: DartsConfig;
  readonly leg: number;
  /** Side that started this leg. */
  readonly starter: number;
  /** Visits finished in this leg. */
  readonly turn: number;
  readonly phase: 'play' | 'over';
  /** Legs won by each side. */
  readonly legs: readonly number[];
  /** 501 and 301: points left. Cricket and practice: points. Round the clock: steps done. */
  readonly scores: readonly number[];
  /** Cricket: marks 0 to 3 of each side on each of `CRICKET_NUMBERS`. */
  readonly marks: readonly (readonly number[])[];
  /** Darts of the visit being thrown. */
  readonly visit: readonly Dart[];
  /** The visit just finished, until the next one starts. */
  readonly last?: Visit;
  readonly stats: readonly SeatStats[];
  readonly target?: Target;
  /** Practice: darts on the target. */
  readonly hits: number;
  readonly legWinner?: number;
  readonly winner?: number;
  /** What happened, in plain words. */
  readonly message: string;
}

export const isX01 = (game: DartsGame): boolean => game === '501' || game === '301';

const startScore = (game: DartsGame): number => (isX01(game) ? Number(game) : 0);
export const legsToWin = (c: DartsConfig): number => (c.bestOf + 1) / 2;

/** Side that throws, or would throw next. */
export const activeSide = (s: DartsState): number => (s.starter + s.turn) % s.config.teams.length;

/** Seat that throws: A1, B1, A2, B2. */
export function activeSeat(s: DartsState): number {
  const team = s.config.teams[activeSide(s)]!;
  return team[Math.floor(s.turn / s.config.teams.length) % team.length]!;
}

/** A suggested way to finish with the darts left, when there is one. */
export function suggestion(s: DartsState): readonly Bed[] | undefined {
  const { game, doubleOut } = s.config;
  if (!isX01(game) || s.phase !== 'play') return undefined;
  return checkout(s.scores[activeSide(s)]!, DARTS_PER_VISIT - s.visit.length, doubleOut);
}

function average(stats: readonly SeatStats[]): number {
  const darts = stats.reduce((n, s) => n + s.darts, 0);
  return darts ? (stats.reduce((n, s) => n + s.total, 0) / darts) * DARTS_PER_VISIT : 0;
}
/** Average for three darts over the whole match. */
export const seatAverage = (s: DartsState, seat: number): number => average([s.stats[seat]!]);
export const sideAverage = (s: DartsState, side: number): number =>
  average(s.config.teams[side]!.map((seat) => s.stats[seat]!));

const NO_STATS: SeatStats = { darts: 0, total: 0, checkout: 0 };

function goodConfig(c: DartsConfig): boolean {
  if (!DARTS_GAMES.includes(c.game) || !LEG_CHOICES.includes(c.bestOf)) return false;
  if (typeof c.doubleOut !== 'boolean' || !Array.isArray(c.teams)) return false;
  if (!c.teams.every(Array.isArray)) return false;
  const seats = c.teams.flat();
  if (![...seats].sort().every((seat, i) => seat === i)) return false;
  const sizes = c.teams.map((t) => t.length);
  if (c.game === 'practice') return sizes.length === 1 && sizes[0] === 1;
  const singles = sizes.length >= 2 && sizes.length <= 4 && sizes.every((n) => n === 1);
  return singles || (sizes.length === 2 && sizes.every((n) => n === 2));
}

function newLeg(config: DartsConfig, starter: number) {
  return {
    starter,
    turn: 0,
    phase: 'play' as const,
    scores: config.teams.map(() => startScore(config.game)),
    marks: config.teams.map(() => CRICKET_NUMBERS.map(() => 0)),
    visit: [],
  };
}

function onTarget(b: Bed, t: Target): boolean {
  return b.number === t.number && (t.multiplier === undefined || b.multiplier === t.multiplier);
}

function goodTarget(t: Target): boolean {
  const { number, multiplier } = t;
  const max = number === 25 ? 2 : 3;
  return (
    Number.isInteger(number) &&
    ((number >= 1 && number <= 20) || number === 25) &&
    (multiplier === undefined || (Number.isInteger(multiplier) && multiplier >= 1)) &&
    (multiplier ?? 1) <= max
  );
}

/** What one dart changes. */
interface Step {
  score: number;
  marks?: number[];
  /** What it adds to the average. */
  gain: number;
  bust?: string;
  won?: boolean;
  text: string;
}

function stepX01(s: DartsState, side: number, b: Bed): Step {
  const { doubleOut } = s.config;
  const score = s.scores[side]! - b.value;
  const bust =
    score < 0
      ? 'Bust: more than you had left.'
      : doubleOut && score === 1
        ? 'Bust: 1 left cannot be finished on a double.'
        : doubleOut && score === 0 && b.multiplier !== 2
          ? 'Bust: only a double or the bull can finish.'
          : undefined;
  return {
    score,
    gain: b.value,
    ...(bust ? { bust } : {}),
    won: score === 0 && !bust,
    text: `${bedWords(b)}, ${score} left.`,
  };
}

function stepCricket(s: DartsState, side: number, b: Bed): Step {
  const marks = [...s.marks[side]!];
  let score = s.scores[side]!;
  const i = CRICKET_NUMBERS.indexOf(b.number as (typeof CRICKET_NUMBERS)[number]);
  let gain = 0;
  let text = `${bedWords(b)}, nothing for cricket.`;
  if (i >= 0) {
    const name = b.number === 25 ? 'the bull' : `the ${b.number}`;
    const closing = Math.min(b.multiplier, 3 - marks[i]!);
    marks[i]! += closing;
    const open = s.marks.some((m, other) => other !== side && m[i]! < 3);
    const extra = open ? b.multiplier - closing : 0;
    score += extra * b.number;
    gain = closing + extra;
    const words = [
      closing && marks[i] === 3 ? `Closed ${name}` : '',
      closing && marks[i]! < 3 ? `${marks[i]} of 3 on ${name}` : '',
      extra ? `${extra * b.number} points on ${name}` : '',
    ].filter(Boolean);
    text = words.length ? `${words.join(', ')}.` : `${bedWords(b)}, ${name} is done with.`;
  }
  const closedAll = marks.every((m) => m === 3);
  const won = closedAll && s.scores.every((p, other) => other === side || p <= score);
  return { score, marks, gain, won, text };
}

function stepClock(s: DartsState, side: number, b: Bed): Step {
  const done = s.scores[side]!;
  const wanted = done < 20 ? done + 1 : 25;
  const hit = b.number === wanted;
  const score = done + (hit ? 1 : 0);
  const next = score < 20 ? `${score + 1}` : 'the bull';
  return {
    score,
    gain: hit ? 1 : 0,
    won: score === CLOCK_STEPS,
    text: `${bedWords(b)}. ${score === CLOCK_STEPS ? 'Round!' : `Next: ${next}.`}`,
  };
}

function step(s: DartsState, side: number, b: Bed): Step {
  switch (s.config.game) {
    case '501':
    case '301':
      return stepX01(s, side, b);
    case 'cricket':
      return stepCricket(s, side, b);
    case 'clock':
      return stepClock(s, side, b);
    case 'practice':
      return { score: s.scores[side]! + b.value, gain: b.value, text: `${bedWords(b)}.` };
  }
}

/** Adds one dart that reached the board at `at`. The rules in full; `DartsCore` checks the turn. */
function addDart(s: DartsState, at: Point): DartsState {
  const side = activeSide(s);
  const seat = activeSeat(s);
  const hit = bedAt(at.x, at.y);
  const r = step(s, side, hit);
  const visit = [...s.visit, { at, bed: hit, gain: r.gain }];
  const over = !!r.bust || !!r.won || visit.length === DARTS_PER_VISIT;

  // What the visit had brought before this dart, which a bust takes back.
  const x01 = isX01(s.config.game);
  const earlier = s.visit.reduce((n, d) => n + d.bed.value, 0);
  const before = x01 ? s.scores[side]! + earlier : s.scores[side]!;

  const old = s.stats[seat]!;
  const stats = [...s.stats];
  stats[seat] = {
    // A bust counts as a full visit, as it is usually reckoned.
    darts: old.darts + (r.bust ? DARTS_PER_VISIT - s.visit.length : 1),
    total: old.total + (r.bust ? -s.visit.reduce((n, d) => n + d.gain, 0) : r.gain),
    checkout: x01 && r.won ? Math.max(old.checkout, before) : old.checkout,
  };
  const scores = [...s.scores];
  scores[side] = r.bust ? before : r.score;
  const marks = r.marks ? s.marks.map((m, i) => (i === side ? r.marks! : m)) : s.marks;

  const legs = [...s.legs];
  if (r.won) legs[side]!++;
  const won = r.won && legs[side]! >= legsToWin(s.config);

  const scored = r.bust ? 0 : visit.reduce((n, d) => n + d.gain, 0);

  let message = r.bust ?? r.text;
  if (r.won) {
    const how = x01 ? ` with ${before}` : '';
    message = `${bedWords(hit)}. ${won ? 'Match' : 'Leg'} won${how}!`;
  } else if (over && !r.bust && x01) {
    message = `${bedWords(hit)}. ${scored} scored, ${r.score} left.`;
  }

  return {
    ...s,
    turn: over && !r.won ? s.turn + 1 : s.turn,
    phase: r.won ? 'over' : 'play',
    legs,
    scores,
    marks,
    visit: over ? [] : visit,
    last: over ? { seat, darts: visit, scored, bust: !!r.bust } : undefined,
    stats,
    hits: s.hits + (s.target && onTarget(hit, s.target) ? 1 : 0),
    message,
    ...(r.won ? { legWinner: side } : {}),
    ...(won ? { winner: side } : {}),
  };
}

const whole = (n: unknown, max = Number.MAX_SAFE_INTEGER): boolean =>
  Number.isInteger(n) && (n as number) >= 0 && (n as number) <= max;

/** Checks a state from storage or another computer. Undefined if a match could not go on from it. */
export function readDarts(v: unknown): DartsState | undefined {
  const s = v as DartsState | null | undefined;
  try {
    if (!s || !goodConfig(s.config)) return undefined;
    const { config } = s;
    const sides = config.teams.length;
    const seats = config.teams.flat().length;
    const list = (a: unknown, n: number, max?: number): boolean =>
      Array.isArray(a) && a.length === n && a.every((x) => whole(x, max));
    const dart = (d: Dart): boolean =>
      Number.isFinite(d.at.x) &&
      Number.isFinite(d.at.y) &&
      bedAt(d.at.x, d.at.y).name === d.bed.name &&
      whole(d.gain, 60);
    const top = { '501': 501, '301': 301, cricket: 1e6, clock: CLOCK_STEPS, practice: 1e9 };
    const need = legsToWin(config);
    const sane =
      whole(s.leg) &&
      s.leg >= 1 &&
      whole(s.starter, sides - 1) &&
      whole(s.turn) &&
      (s.phase === 'play' || s.phase === 'over') &&
      list(s.legs, sides, need) &&
      list(s.scores, sides, top[config.game]) &&
      s.marks.length === sides &&
      s.marks.every((m) => list(m, CRICKET_NUMBERS.length, 3)) &&
      Array.isArray(s.visit) &&
      s.visit.length < DARTS_PER_VISIT &&
      s.visit.every(dart) &&
      (!s.last ||
        (whole(s.last.seat, seats - 1) &&
          s.last.darts.length <= DARTS_PER_VISIT &&
          s.last.darts.every(dart) &&
          whole(s.last.scored, 180) &&
          typeof s.last.bust === 'boolean')) &&
      s.stats.length === seats &&
      s.stats.every((p) => whole(p.darts) && whole(p.total) && whole(p.checkout, 180)) &&
      (!s.target || goodTarget(s.target)) &&
      whole(s.hits) &&
      (s.winner === undefined || (s.phase === 'over' && whole(s.winner, sides - 1))) &&
      (s.legWinner === undefined || whole(s.legWinner, sides - 1)) &&
      typeof s.message === 'string';
    return sane ? s : undefined;
  } catch {
    return undefined;
  }
}

/** One throw, complete enough for every screen to show the same thing. */
export interface Throw {
  readonly seat: number;
  readonly release: Release;
  readonly dart: Dart;
  readonly after: DartsState;
}

/** The authority over a darts match: checks every request against the rules and applies it. */
export class DartsCore {
  private now: DartsState;

  private constructor(state: DartsState) {
    this.now = state;
  }

  /** A new match; the seed decides who starts. Throws on a setup that is not allowed. */
  static start(config: DartsConfig, seed: number): DartsCore {
    if (!goodConfig(config)) throw new Error('Not a darts match');
    const starter = Math.floor(createRng(seed)() * config.teams.length);
    return new DartsCore({
      config,
      leg: 1,
      ...newLeg(config, starter),
      legs: config.teams.map(() => 0),
      stats: config.teams.flat().map(() => NO_STATS),
      hits: 0,
      message: 'Game on.',
    });
  }

  /** Goes on from a saved state, which should have passed `readDarts`. */
  static resume(state: DartsState): DartsCore {
    return new DartsCore(state);
  }

  get state(): DartsState {
    return this.now;
  }

  /** Takes a throw, or returns undefined if this seat may not throw it or the data is bad. */
  throwDart(seat: number, data: unknown): Throw | undefined {
    const release = readRelease(data);
    if (!release || this.now.phase !== 'play' || seat !== activeSeat(this.now)) return undefined;
    this.now = addDart(this.now, landingOf(release));
    const { visit, last } = this.now;
    const dart = (visit.length ? visit : last!.darts).at(-1)!;
    return { seat, release, dart, after: this.now };
  }

  /** Starts the next leg; the other side starts. */
  nextLeg(): boolean {
    const s = this.now;
    if (s.phase !== 'over' || s.winner !== undefined) return false;
    this.now = {
      ...s,
      leg: s.leg + 1,
      ...newLeg(s.config, (s.starter + 1) % s.config.teams.length),
      last: undefined,
      legWinner: undefined,
      message: `Leg ${s.leg + 1}.`,
    };
    return true;
  }

  /** Practice: chooses what to aim at, or nothing, and counts hits afresh. */
  setTarget(target: Target | undefined): boolean {
    if (this.now.config.game !== 'practice' || (target && !goodTarget(target))) return false;
    this.now = { ...this.now, target, hits: 0 };
    return true;
  }

  /** Practice: clears the darts, the average and the hits. */
  reset(): boolean {
    const s = this.now;
    if (s.config.game !== 'practice') return false;
    this.now = {
      ...s,
      ...newLeg(s.config, 0),
      last: undefined,
      stats: [NO_STATS],
      hits: 0,
      message: 'Reset.',
    };
    return true;
  }
}
