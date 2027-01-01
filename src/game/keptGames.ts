import { LEVELS, type Level } from '../bots/level';
import { parseSetup, seatNames, toConfig, type SetupChoice } from '../ui/matchSetup';
import type { Game } from '../rules/types';
import { readSnapshot, type Snapshot } from './matchCore';

/** A game on this computer that was left before its end. */
export interface KeptGame {
  id: string;
  /** What was chosen in the picker: the players and the terms follow from it. */
  setup: SetupChoice;
  snap: Snapshot;
  /** Milliseconds since 1970. */
  when: number;
}

/** What the picker shows about a kept game: one name and one score per side. */
export interface KeptSummary {
  names: string[];
  /** Frames won. */
  score: number[];
  /** Snooker: points in the frame that was left. */
  points?: number[];
  when: number;
}

const KEY = 'last-frame.kept';
type Shelf = Partial<Record<Game, KeptGame>>;

/**
 * Older versions let several people share a screen. Such a game cannot go on: it either says so,
 * or a seat other than the first has nobody from the club on it (with two there always was one).
 */
function sharedScreen(setup: unknown): boolean {
  if (typeof setup !== 'object' || setup === null) return false;
  const { same, doubles, game, bots } = setup as Record<string, unknown>;
  if (same === true) return true;
  const seats = game === 'cutthroat' ? 3 : doubles === true ? 4 : 2;
  if (seats === 2 || !Array.isArray(bots)) return false;
  return Array.from({ length: seats - 1 }, (_, i) => bots[i + 1] as unknown).some(
    (b) => !LEVELS.includes(b as Level),
  );
}

/** Accepts anything; keeps only games that can really go on. */
export function parseKept(text: string | null): Shelf {
  const out: Shelf = {};
  let raw: unknown;
  try {
    raw = JSON.parse(text ?? '{}');
  } catch {
    return out;
  }
  if (typeof raw !== 'object' || raw === null) return out;
  for (const v of Object.values(raw as Record<string, KeptGame | null>)) {
    const snap = readSnapshot(v?.snap);
    if (!v || !snap || typeof v.id !== 'string' || !Number.isFinite(v.when)) continue;
    if (sharedScreen(v.setup)) continue;
    const setup = parseSetup(JSON.stringify(v.setup ?? null));
    const { game, bestOf, teams } = snap.match.config;
    const wanted = toConfig(setup);
    if (wanted.game !== game || wanted.bestOf !== bestOf) continue;
    if (JSON.stringify(wanted.teams) !== JSON.stringify(teams)) continue;
    if (snap.match.winner === undefined) out[game] = { id: v.id, setup, snap, when: v.when };
  }
  return out;
}

function load(): Shelf {
  try {
    return parseKept(localStorage.getItem(KEY));
  } catch {
    return {};
  }
}

function save(shelf: Shelf): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(shelf));
  } catch {
    // Storage can be full or blocked; only the kept games are lost.
  }
}

/** The whole kept game, to go on with it. */
export const takeKept = (game: Game): KeptGame | undefined => load()[game];

/** Who plays the kept game of this kind and how it stands; undefined if there is none. */
export function keptGame(game: Game): KeptSummary | undefined {
  const k = takeKept(game);
  if (!k) return undefined;
  const names = seatNames(k.setup);
  const { config, score, frame } = k.snap.match;
  return {
    names: config.teams.map((t) => t.map((seat) => names[seat]).join(' & ')),
    score,
    ...(frame.snooker ? { points: frame.snooker.points } : {}),
    when: k.when,
  };
}

/** Throws the kept game of this kind away. */
export function dropGame(game: Game): void {
  save({ ...load(), [game]: undefined });
}

const untouched = ({ match }: Snapshot): boolean =>
  match.frameNumber === 1 && match.balls.every((b) => b.state === 'on') && !match.dry
    ? match.frame.phase === 'break' ||
      (match.frame.game === 'snooker' && match.frame.placement === 'd')
    : false;

/**
 * Called whenever a game on this computer is left. An unfinished one is kept, one per kind; a
 * finished one is taken off the shelf. A rack nobody has touched does not push out a real game.
 */
export function leaveGame(k: KeptGame): void {
  const shelf = load();
  const { game } = k.snap.match.config;
  const old = shelf[game];
  if (k.snap.match.winner !== undefined) {
    if (old?.id === k.id) dropGame(game);
    return;
  }
  if (old && old.id !== k.id && untouched(k.snap)) return;
  const snap = { ...k.snap };
  delete snap.vote;
  save({ ...shelf, [game]: { ...k, snap } });
}
