import { botName, LEVELS, type Level } from '../bots/level';
import { BEST_OF, type BestOf, type MatchConfig } from '../rules/match';
import type { Reds } from '../rules/racks';
import type { Game } from '../rules/types';
import type { AimHelp } from '../game/settings';
import type { Options } from './dom';

export interface SetupChoice {
  game: Game;
  bestOf: BestOf;
  reds: Reds;
  doubles: boolean;
  /** Everyone plays on this computer, without the regulars. */
  same: boolean;
  names: string[];
  /** Who sits where when the regulars play. Seat 0 is always a person. */
  bots: (Level | undefined)[];
}

export const DEFAULT_SETUP: SetupChoice = {
  game: '8-ball',
  bestOf: 1,
  reds: 15,
  doubles: false,
  same: false,
  names: ['Player 1', 'Player 2', 'Player 3', 'Player 4'],
  bots: [undefined, 'medium', 'fair', 'strong'],
};

export const GAMES: Options<Game> = [
  ['8-ball', '8-ball'],
  ['9-ball', '9-ball'],
  ['snooker', 'Snooker'],
  ['cutthroat', 'Cutthroat'],
];
export const gameName = (game: Game): string => GAMES.find(([g]) => g === game)![1];

export const REDS: Options<Reds> = [
  [15, '15'],
  [10, '10'],
  [6, '6'],
];
/** Frames a side needs to win. */
export const RACES: Options<BestOf> = BEST_OF.map((n) => [n, String((n + 1) / 2)] as const);

export const AIM_LEVELS: Options<AimHelp> = [
  [1, 'None'],
  [2, 'Line'],
  [3, 'Directions'],
  [4, 'Near'],
  [5, 'Full'],
];

export const playersIn = (c: Pick<SetupChoice, 'game' | 'doubles'>): number =>
  c.game === 'cutthroat' ? 3 : c.doubles ? 4 : 2;

/** The regular on each seat that is played. With two at the table there is always one to play. */
export function botsIn(c: SetupChoice): (Level | undefined)[] {
  const n = playersIn(c);
  const on = (seat: number): Level | undefined =>
    c.bots[seat] ?? (n === 2 && seat === 1 ? 'medium' : undefined);
  return Array.from({ length: n }, (_, i) => (c.same ? undefined : on(i)));
}

/** What everyone at the table is called. Someone who plays alone is simply "You". */
export function seatNames(c: SetupChoice): string[] {
  const out: string[] = [];
  const bots = botsIn(c);
  const alone = bots.filter((b) => !b).length === 1;
  bots.forEach((level, i) =>
    out.push(
      level
        ? botName(level, out)
        : alone && c.names[i] === DEFAULT_SETUP.names[i]
          ? 'You'
          : c.names[i]!,
    ),
  );
  return out;
}

/** Seats alternate between the teams: 1 and 3 against 2 and 4. */
export function toConfig(c: SetupChoice): MatchConfig {
  const n = playersIn(c);
  const teams =
    n === 4
      ? [
          [0, 2],
          [1, 3],
        ]
      : Array.from({ length: n }, (_, i) => [i]);
  return {
    game: c.game,
    bestOf: c.bestOf,
    teams,
    ...(c.game === 'snooker' ? { reds: c.reds } : {}),
  };
}

/** Puts a regular on a seat. If they already sit elsewhere, the two seats swap. */
export function seatBot(c: SetupChoice, seat: number, level: Level | undefined): SetupChoice {
  const bots = [...c.bots];
  const at = level ? bots.slice(0, playersIn(c)).indexOf(level) : -1;
  if (at > 0) bots[at] = bots[seat];
  bots[seat] = level;
  return { ...c, bots };
}

// --- remembered between visits ----------------------------------------------------------------

const KEY = 'last-frame.setup';

/** Accepts anything; keeps only what makes sense. */
export function parseSetup(text: string | null): SetupChoice {
  const c = structuredClone(DEFAULT_SETUP);
  let raw: unknown;
  try {
    raw = JSON.parse(text ?? '{}');
  } catch {
    return c;
  }
  if (typeof raw !== 'object' || raw === null) return c;
  const r = raw as Record<string, unknown>;
  const game = GAMES.find(([g]) => g === r.game);
  if (game) c.game = game[0];
  if (BEST_OF.includes(r.bestOf as BestOf)) c.bestOf = r.bestOf as BestOf;
  if (REDS.some(([n]) => n === r.reds)) c.reds = r.reds as Reds;
  if (typeof r.doubles === 'boolean') c.doubles = r.doubles;
  if (typeof r.same === 'boolean') c.same = r.same;
  const { names, bots } = r;
  if (Array.isArray(names)) {
    c.names = c.names.map((d, i) => {
      const n: unknown = names[i];
      return typeof n === 'string' && n.trim() ? n.trim().slice(0, 16) : d;
    });
  }
  if (Array.isArray(bots)) {
    c.bots = c.bots.map((_, i) => (i ? LEVELS.find((l) => l === bots[i]) : undefined));
  }
  return c;
}

export function loadSetup(): SetupChoice {
  try {
    return parseSetup(localStorage.getItem(KEY));
  } catch {
    return parseSetup(null);
  }
}

export function saveSetup(c: SetupChoice): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(c));
  } catch {
    // Storage can be full or blocked; only the last choices are lost.
  }
}
