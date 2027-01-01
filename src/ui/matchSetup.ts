import { botName, LEVELS, type Level } from '../bots/level';
import { BEST_OF, type BestOf, type MatchConfig } from '../rules/match';
import type { Reds } from '../rules/racks';
import type { Game } from '../rules/types';
import type { RoomGame } from '../net/side';
import type { AimHelp } from '../game/settings';
import type { Options } from './dom';

export interface SetupChoice {
  game: Game;
  bestOf: BestOf;
  reds: Reds;
  doubles: boolean;
  /** Which of the two games of the purple table was played there last. */
  purple: PurpleGame;
  /** Who sits where. Seat 0 is always the player. */
  bots: (Level | undefined)[];
}

/** The two games that share the purple table. */
export type PurpleGame = '9-ball' | 'cutthroat';
export const PURPLE: Options<PurpleGame> = [
  ['9-ball', '9-ball'],
  ['cutthroat', 'Cutthroat'],
];
export const onPurple = (game: Game): game is PurpleGame =>
  game === '9-ball' || game === 'cutthroat';

/** The same choices for another game. */
export const withGame = (c: SetupChoice, game: Game): SetupChoice => ({
  ...c,
  game,
  ...(onPurple(game) ? { purple: game } : {}),
});

export const DEFAULT_SETUP: SetupChoice = {
  game: '8-ball',
  bestOf: 1,
  reds: 15,
  doubles: false,
  purple: '9-ball',
  bots: [undefined, 'medium', 'fair', 'strong'],
};

export const GAMES: Options<Game> = [
  ['8-ball', '8-ball'],
  ['9-ball', '9-ball'],
  ['snooker', 'Snooker'],
  ['cutthroat', 'Cutthroat'],
];
/** Everything that can be played in a room. */
export const ROOM_GAMES: Options<RoomGame> = [
  ...GAMES,
  ['darts', 'Darts'],
  ['foosball', 'Foosball'],
];
export const gameName = (game: RoomGame): string => ROOM_GAMES.find(([g]) => g === game)![1];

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

/** The regular on each seat that is played; the player's own seat has none. */
export function botsIn(c: SetupChoice): (Level | undefined)[] {
  return Array.from({ length: playersIn(c) }, (_, i) =>
    i ? (c.bots[i] ?? DEFAULT_SETUP.bots[i]) : undefined,
  );
}

/** What everyone at the table is called. */
export function seatNames(c: SetupChoice): string[] {
  const out: string[] = [];
  for (const level of botsIn(c)) out.push(level ? botName(level, out) : 'You');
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
export function seatBot(c: SetupChoice, seat: number, level: Level): SetupChoice {
  const bots = [...c.bots];
  const at = bots.slice(0, playersIn(c)).indexOf(level);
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
  const purple = PURPLE.find(([g]) => g === (onPurple(c.game) ? c.game : r.purple));
  if (purple) c.purple = purple[0];
  if (BEST_OF.includes(r.bestOf as BestOf)) c.bestOf = r.bestOf as BestOf;
  if (REDS.some(([n]) => n === r.reds)) c.reds = r.reds as Reds;
  if (typeof r.doubles === 'boolean') c.doubles = r.doubles;
  const { bots } = r;
  if (Array.isArray(bots)) {
    c.bots = c.bots.map((d, i) => (i ? (LEVELS.find((l) => l === bots[i]) ?? d) : undefined));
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
