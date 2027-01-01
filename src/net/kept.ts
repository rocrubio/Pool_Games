import { LEVELS, type Level } from '../bots/level';
import { readSnapshot } from '../game/matchCore';
import { activeSeat, type MatchConfig } from '../rules/match';
import type { Game } from '../rules/types';
import type { MatchSnap } from './roomMatch';
import { DEFAULT_DARTS, DEFAULT_FOOS, readSideSnap, sidesFor, type RoomGame } from './side';
import { readSetup, type KeptView, type RoomSetup } from './protocol';

/** Somebody who sat at a game that was left. */
export interface KeptSeat {
  id: string;
  name: string;
  /** Lets a person who left the room be recognised when they come back. Never sent. */
  token?: string;
  bot?: Level;
}

/** A game that was left, complete enough to go on exactly as it was. */
export interface Kept {
  id: string;
  when: number;
  setup: RoomSetup;
  seats: KeptSeat[];
  snap: MatchSnap;
}

/** How many filled seats a game can start with. */
export const fits = (game: RoomGame, players: number): boolean =>
  game === 'cutthroat'
    ? players === 3
    : game === 'darts'
      ? players >= 2 && players <= 4
      : players === 2 || players === 4;

export function configFor(
  s: Pick<RoomSetup, 'bestOf' | 'reds'> & { game: Game },
  n: number,
): MatchConfig {
  const teams =
    n === 4
      ? [
          [0, 2],
          [1, 3],
        ]
      : Array.from({ length: n }, (_, i) => [i]);
  return {
    game: s.game,
    bestOf: s.bestOf,
    teams,
    ...(s.game === 'snooker' ? { reds: s.reds } : {}),
  };
}

/** How a kept game stands: one score for each side. */
function standing(snap: MatchSnap): Pick<KeptView, 'teams' | 'score' | 'points'> {
  if ('match' in snap) {
    const { config, score, frame } = snap.match;
    return {
      teams: config.teams,
      score,
      ...(frame.snooker ? { points: frame.snooker.points } : {}),
    };
  }
  if (snap.kind === 'darts') {
    const { config, legs, scores } = snap.darts;
    return { teams: config.teams.map((t) => [...t]), score: [...legs], points: [...scores] };
  }
  const { seats, goals, games } = snap.foos;
  return { teams: sidesFor(seats.length, true), score: [...games], points: [...goals] };
}

const gameOf = (snap: MatchSnap): RoomGame =>
  'match' in snap ? snap.match.config.game : snap.kind;

const seatsOf = (snap: MatchSnap): number =>
  'match' in snap
    ? snap.match.config.teams.flat().length
    : snap.kind === 'darts'
      ? snap.darts.config.teams.flat().length
      : snap.foos.seats.length;

/** What everyone may know about a kept game. `nameOf` gives the name of people who are here. */
export function keptView(k: Kept, nameOf: (id: string) => string | undefined): KeptView {
  return {
    id: k.id,
    game: gameOf(k.snap),
    players: k.seats.map((s) => nameOf(s.id) ?? s.name),
    ids: k.seats.map((s) => s.id),
    ...standing(k.snap),
    when: k.when,
  };
}

/** Checks a saved match of any kind. */
export const readMatchSnap = (v: unknown): MatchSnap | undefined =>
  readSnapshot(v) ?? readSideSnap(v);

/** Checks a game from storage; undefined if it makes no sense any more. */
export function readKept(v: unknown): Kept | undefined {
  const k = v as Kept | null;
  try {
    const snap = readMatchSnap(k?.snap);
    const setup = fullSetup(k?.setup);
    if (!k || !snap || !setup || typeof k.id !== 'string' || !Number.isFinite(k.when)) {
      return undefined;
    }
    if (!Array.isArray(k.seats) || k.seats.length !== seatsOf(snap)) return undefined;
    const sane = k.seats.every(
      (s) =>
        typeof s.id === 'string' &&
        typeof s.name === 'string' &&
        (s.bot === undefined || LEVELS.includes(s.bot)),
    );
    const turn = !('match' in snap) || activeSeat(snap.match) >= 0;
    return sane && setup.game === gameOf(snap) && turn
      ? { id: k.id, when: k.when, setup, seats: k.seats, snap }
      : undefined;
  } catch {
    return undefined;
  }
}

/** The settings of a room, if none is missing or wrong. */
export function fullSetup(v: unknown): RoomSetup | undefined {
  const s = readSetup(v);
  if (!s?.game || !s.bestOf || !s.reds || !s.aimHelp || !s.cloth) return undefined;
  // Rooms saved before darts and foosball have no terms for them.
  return { darts: DEFAULT_DARTS, foos: DEFAULT_FOOS, ...s } as RoomSetup;
}
