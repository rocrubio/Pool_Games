/*
 * Darts and foosball matches on this computer that were left before their end, one of each.
 * They have a shelf of their own, so that older saved games stay exactly as they were.
 */
import { readSideSnap, sidesFor, type SideKind, type SideSnap } from '../../net/side';
import { parseSide, sideBots, sideNames, type SideChoice } from '../../ui/sideSetup';
import type { KeptSummary } from '../keptGames';

export interface KeptSide {
  id: string;
  setup: SideChoice;
  snap: SideSnap;
  /** Milliseconds since 1970. */
  when: number;
}

const KEY = 'last-frame.kept-side';
type Shelf = Partial<Record<SideKind, KeptSide>>;

const playersOf = (snap: SideSnap): number =>
  snap.kind === 'darts' ? snap.darts.config.teams.flat().length : snap.foos.seats.length;

/** Accepts anything; keeps only matches that can really go on. */
export function parseKeptSide(text: string | null): Shelf {
  const out: Shelf = {};
  let raw: unknown;
  try {
    raw = JSON.parse(text ?? '{}');
  } catch {
    return out;
  }
  if (typeof raw !== 'object' || raw === null) return out;
  for (const v of Object.values(raw as Record<string, KeptSide | null>)) {
    const snap = readSideSnap(v?.snap);
    if (!v || !snap || typeof v.id !== 'string' || !Number.isFinite(v.when)) continue;
    const setup = parseSide(JSON.stringify(v.setup ?? null));
    if (sideBots(snap.kind, setup).length !== playersOf(snap)) continue;
    if (snap.kind === 'darts' && snap.darts.winner !== undefined) continue;
    out[snap.kind] = { id: v.id, setup, snap, when: v.when };
  }
  return out;
}

function load(): Shelf {
  try {
    return parseKeptSide(localStorage.getItem(KEY));
  } catch {
    return {};
  }
}

function save(shelf: Shelf): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(shelf));
  } catch {
    // Storage can be full or blocked; only the kept matches are lost.
  }
}

export const takeKeptSide = (kind: SideKind): KeptSide | undefined => load()[kind];

export function dropSide(kind: SideKind): void {
  save({ ...load(), [kind]: undefined });
}

export function keepSide(k: KeptSide): void {
  save({ ...load(), [k.snap.kind]: k });
}

/** Whether anything has happened that would be missed. */
export function worthKeeping(snap: SideSnap): boolean {
  if (snap.kind === 'darts') {
    const d = snap.darts;
    if (d.config.game === 'practice' || d.winner !== undefined) return false;
    return d.stats.some((s) => s.darts > 0);
  }
  const { goals, games, config } = snap.foos;
  return config.mode !== 'practice' && [...goals, ...games].some((n) => n > 0);
}

export function keptSideSummary(kind: SideKind): KeptSummary | undefined {
  const k = takeKeptSide(kind);
  if (!k) return undefined;
  const names = sideNames(sideBots(kind, k.setup));
  const { snap, when } = k;
  if (snap.kind === 'darts') {
    const { config, legs, scores } = snap.darts;
    return {
      names: config.teams.map((t) => t.map((seat) => names[seat]).join(' & ')),
      score: [...legs],
      points: [...scores],
      when,
    };
  }
  const { goals, games, seats } = snap.foos;
  return {
    names: sidesFor(seats.length, true).map((t) => t.map((seat) => names[seat]).join(' & ')),
    score: [...games],
    points: [...goals],
    when,
  };
}
