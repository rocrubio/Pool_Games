/* What was chosen for darts and foosball on this computer, remembered between visits. */
import { botName, LEVELS, type Level } from '../bots/level';
import {
  DEFAULT_DARTS,
  DEFAULT_FOOS,
  foosSeat,
  readDartsTerms,
  readFoosTerms,
  type DartsTerms,
  type FoosTerms,
  type SideKind,
} from '../net/side';

export interface SideChoice {
  darts: DartsTerms;
  /** Players at the board when each plays for themselves: 2, 3 or 4. */
  players: 2 | 3 | 4;
  foos: FoosTerms;
  /** Two against two at foosball, and which two bars are ours. */
  four: boolean;
  half: 'defence' | 'attack';
  /** The regulars for the seats 1 to 3. */
  bots: Level[];
}

export const DEFAULT_SIDE: SideChoice = {
  darts: DEFAULT_DARTS,
  players: 2,
  foos: DEFAULT_FOOS,
  four: false,
  half: 'attack',
  bots: ['medium', 'fair', 'strong'],
};

export const playersAt = (kind: SideKind, c: SideChoice): number =>
  kind === 'foosball' ? (c.four ? 4 : 2) : c.darts.pairs ? 4 : c.players;

/** The seat of the room that the player at this computer takes. */
export const mySeat = (kind: SideKind, c: SideChoice): number =>
  kind === 'foosball' && c.four ? foosSeat(c.half === 'attack' ? 1 : 0, 4) : 0;

/** The regular on each seat of the match; the player's own seat has none. */
export function sideBots(kind: SideKind, c: SideChoice): (Level | undefined)[] {
  const mine = mySeat(kind, c);
  let next = 0;
  return Array.from({ length: playersAt(kind, c) }, (_, i) =>
    i === mine ? undefined : c.bots[next++],
  );
}

export function sideNames(levels: readonly (Level | undefined)[]): string[] {
  const out: string[] = [];
  for (const level of levels) out.push(level ? botName(level, out) : 'You');
  return out;
}

/** Puts a regular in a place. If they already have one, the two swap. */
export function chooseBot(c: SideChoice, at: number, level: Level): SideChoice {
  const bots = [...c.bots];
  const old = bots.indexOf(level);
  if (old >= 0) bots[old] = bots[at]!;
  bots[at] = level;
  return { ...c, bots };
}

const KEY = 'last-frame.side-setup';

export function parseSide(text: string | null): SideChoice {
  const c = structuredClone(DEFAULT_SIDE);
  let r: Record<string, unknown>;
  try {
    const raw: unknown = JSON.parse(text ?? '{}');
    if (typeof raw !== 'object' || raw === null) return c;
    r = raw as Record<string, unknown>;
  } catch {
    return c;
  }
  c.darts = readDartsTerms(r.darts) ?? c.darts;
  c.foos = readFoosTerms(r.foos) ?? c.foos;
  if (r.players === 2 || r.players === 3 || r.players === 4) c.players = r.players;
  if (typeof r.four === 'boolean') c.four = r.four;
  if (r.half === 'defence' || r.half === 'attack') c.half = r.half;
  const bots = r.bots;
  if (Array.isArray(bots)) {
    c.bots = c.bots.map((d, i) => LEVELS.find((l) => l === bots[i]) ?? d);
  }
  return c;
}

export function loadSide(): SideChoice {
  try {
    return parseSide(localStorage.getItem(KEY));
  } catch {
    return parseSide(null);
  }
}

export function saveSide(c: SideChoice): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(c));
  } catch {
    // Storage can be full or blocked; only the last choices are lost.
  }
}
