import { LEVEL_NAMES, LEVELS } from '../bots/level';
import type { MatchState } from '../rules/match';
import type { Game, Team } from '../rules/types';
import type { RoomGame } from '../net/side';

/** Won and lost. */
export type Tally = [won: number, lost: number];

export interface WinLoss {
  frames: Tally;
  matches: Tally;
}

export interface PastMatch {
  /** ISO date and time. */
  at: string;
  game: RoomGame;
  /** Each side with its frames, winner first. */
  sides: { names: string; score: number }[];
  /** Missing when this computer played on neither side of the match, or on both. */
  won?: boolean;
}

export interface Stats {
  games: Partial<Record<RoomGame, WinLoss>>;
  opponents: Record<string, WinLoss>;
  highBreak: number;
  /** Best darts average of a match (501 and 301) and highest score finished in one visit. */
  dartsAverage: number;
  highCheckout: number;
  /** Foosball goals of our side in all matches. */
  goals: number;
  /** Regulars beaten in a match, as "game name". Never forgotten, unlike the history. */
  beaten: string[];
  history: PastMatch[];
  /** The darts and foosball matches already in the book. */
  recorded: string[];
}

const ALL_GAMES: readonly RoomGame[] = [
  '8-ball',
  '9-ball',
  'cutthroat',
  'snooker',
  'darts',
  'foosball',
];

export const trophy = (game: Game, name: string): string => `${game} ${name}`;

const KEY = 'last-frame.stats';
const PREFIX = 'last-frame.';
const HISTORY = 100;
const OPPONENTS = 200;
export const GAME_IDS = ['8-ball', '9-ball', 'cutthroat', 'snooker'] as const satisfies Game[];
const TROPHIES = GAME_IDS.flatMap((g) => LEVELS.map((l) => trophy(g, LEVEL_NAMES[l])));

export const noStats = (): Stats => ({
  games: {},
  opponents: {},
  highBreak: 0,
  dartsAverage: 0,
  highCheckout: 0,
  goals: 0,
  beaten: [],
  history: [],
  recorded: [],
});
const empty = (): WinLoss => ({ frames: [0, 0], matches: [0, 0] });

const count = (v: unknown): v is number => Number.isInteger(v) && (v as number) >= 0;
const isTally = (v: unknown): v is Tally => Array.isArray(v) && v.length === 2 && v.every(count);
const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);
const isRecord = (v: unknown): v is WinLoss =>
  isObject(v) && isTally(v.frames) && isTally(v.matches);

function isPast(v: unknown): v is PastMatch {
  return (
    isObject(v) &&
    typeof v.at === 'string' &&
    !Number.isNaN(Date.parse(v.at)) &&
    ALL_GAMES.includes(v.game as RoomGame) &&
    Array.isArray(v.sides) &&
    v.sides.every((s) => isObject(s) && typeof s.names === 'string' && count(s.score)) &&
    (v.won === undefined || typeof v.won === 'boolean')
  );
}

/** Accepts anything; keeps only what makes sense. */
export function parseStats(text: string | null): Stats {
  const s = noStats();
  let raw: unknown;
  try {
    raw = JSON.parse(text ?? 'null');
  } catch {
    return s;
  }
  if (!isObject(raw)) return s;
  if (isObject(raw.games)) {
    for (const g of ALL_GAMES) if (isRecord(raw.games[g])) s.games[g] = raw.games[g];
  }
  if (isObject(raw.opponents)) {
    s.opponents = Object.fromEntries(
      Object.entries(raw.opponents).filter((e): e is [string, WinLoss] => isRecord(e[1])),
    );
  }
  if (count(raw.highBreak) && raw.highBreak <= 155) s.highBreak = raw.highBreak;
  const { dartsAverage, highCheckout, goals } = raw;
  if (typeof dartsAverage === 'number' && dartsAverage >= 0 && dartsAverage <= 180) {
    s.dartsAverage = dartsAverage;
  }
  if (count(highCheckout) && highCheckout <= 180) s.highCheckout = highCheckout;
  if (count(goals)) s.goals = goals;
  const { beaten } = raw;
  if (Array.isArray(beaten)) s.beaten = TROPHIES.filter((t) => beaten.includes(t));
  if (Array.isArray(raw.history)) s.history = raw.history.filter(isPast).slice(0, HISTORY);
  if (Array.isArray(raw.recorded)) {
    s.recorded = raw.recorded.filter((id) => typeof id === 'string').slice(0, HISTORY);
  }
  return s;
}

/** The one side played from this computer, if there is exactly one. */
export function mySide(m: MatchState, mine: readonly number[]): Team | undefined {
  const sides = m.config.teams.flatMap((t, i) => (t.some((s) => mine.includes(s)) ? [i] : []));
  return sides.length === 1 ? sides[0] : undefined;
}

/** Adds what changed between two states of a match. Returns the same object if nothing did. */
export function record(
  s: Stats,
  before: MatchState,
  after: MatchState,
  mine: readonly number[],
  names: readonly string[],
  now: string,
): Stats {
  const frame = after.score.findIndex((n, t) => n > before.score[t]!);
  const ended = after.winner !== undefined && before.winner === undefined;
  if (frame < 0 && !ended) return s;
  const me = mySide(after, mine);
  const { game, teams } = after.config;
  const out: Stats = { ...s, games: { ...s.games }, opponents: { ...s.opponents } };
  const name = (t: Team): string => teams[t]!.map((seat) => names[seat]).join(' & ');

  if (me !== undefined) {
    const add = (r: WinLoss | undefined): WinLoss => {
      const next = r ? { frames: [...r.frames], matches: [...r.matches] } : empty();
      if (frame >= 0) next.frames[frame === me ? 0 : 1]!++;
      if (ended) next.matches[after.winner === me ? 0 : 1]!++;
      return next as WinLoss;
    };
    out.games[game] = add(out.games[game]);
    for (const t of teams.keys()) {
      if (t === me) continue;
      for (const seat of teams[t]!) {
        const rival = names[seat] ?? '';
        const known = Object.hasOwn(out.opponents, rival);
        if (known || Object.keys(out.opponents).length < OPPONENTS) {
          out.opponents[rival] = add(known ? out.opponents[rival] : undefined);
        }
      }
    }
  }
  if (ended && me !== undefined && after.winner === me) {
    const rivals = teams.flatMap((t, i) => (i === me ? [] : t.map((seat) => names[seat]!)));
    const won = rivals.map((n) => trophy(game, n));
    out.beaten = TROPHIES.filter((t) => s.beaten.includes(t) || won.includes(t));
  }
  if (ended) {
    const order = [...teams.keys()].sort(
      (a, b) => Number(b === after.winner) - Number(a === after.winner),
    );
    const past: PastMatch = {
      at: now,
      game,
      sides: order.map((t) => ({ names: name(t), score: after.score[t]! })),
      ...(me === undefined ? {} : { won: after.winner === me }),
    };
    out.history = [past, ...s.history].slice(0, HISTORY);
  }
  return out;
}

/** How a darts or foosball match ended, seen from this computer. */
export interface SideResult {
  game: 'darts' | 'foosball';
  sides: { names: string; score: number }[];
  mine: number;
  winner: number;
  /** Names of those we played against. */
  rivals: string[];
  average?: number;
  checkout?: number;
  goals?: number;
  /** Tells the match apart, so that it goes in the book once however often its end is seen. */
  id: string;
}

export function recordSide(s: Stats, r: SideResult, now: string): Stats {
  if (s.recorded.includes(r.id)) return s;
  const won = r.winner === r.mine;
  const add = (old: WinLoss | undefined): WinLoss => {
    const next = old ? { frames: old.frames, matches: [...old.matches] as Tally } : empty();
    next.matches[won ? 0 : 1]++;
    return next;
  };
  const opponents = { ...s.opponents };
  for (const rival of r.rivals) {
    const known = Object.hasOwn(opponents, rival);
    if (known || Object.keys(opponents).length < OPPONENTS) {
      opponents[rival] = add(known ? opponents[rival] : undefined);
    }
  }
  const sides = r.sides
    .map((_, i) => i)
    .sort((a, b) => Number(b === r.winner) - Number(a === r.winner));
  const past: PastMatch = { at: now, game: r.game, sides: sides.map((i) => r.sides[i]!), won };
  return {
    ...s,
    games: { ...s.games, [r.game]: add(s.games[r.game]) },
    opponents,
    dartsAverage: Math.max(s.dartsAverage, Math.round((r.average ?? 0) * 10) / 10),
    highCheckout: Math.max(s.highCheckout, r.checkout ?? 0),
    goals: s.goals + (r.goals ?? 0),
    history: [past, ...s.history].slice(0, HISTORY),
    recorded: [r.id, ...s.recorded].slice(0, HISTORY),
  };
}

/** The break after a shot, counting the points of the visit it belongs to. */
export function breakAfter(before: MatchState, after: MatchState): number {
  const [a, b] = [before.frame.snooker, after.frame.snooker];
  if (!a || !b) return 0;
  const { team } = before.frame;
  const gained = b.points[team]! - a.points[team]!;
  return gained > 0 ? a.visit + gained : 0;
}

export function loadStats(): Stats {
  try {
    return parseStats(localStorage.getItem(KEY));
  } catch {
    return noStats();
  }
}

export function saveStats(s: Stats): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    // Storage can be full or blocked; the game works without it.
  }
}

/** Removes everything the game ever stored in this browser. */
export function clearAll(): void {
  try {
    for (const k of Object.keys(localStorage)) if (k.startsWith(PREFIX)) localStorage.removeItem(k);
  } catch {
    // Nothing is stored when storage is blocked.
  }
}
