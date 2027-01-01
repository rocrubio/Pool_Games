import { LEVELS, type Level } from '../bots/level';
import { readSnapshot, type Snapshot } from '../game/matchCore';
import { activeSeat, type MatchConfig } from '../rules/match';
import type { Game } from '../rules/types';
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
  snap: Snapshot;
}

/** How many filled seats a game can start with. */
export const fits = (game: Game, players: number): boolean =>
  game === 'cutthroat' ? players === 3 : players === 2 || players === 4;

export function configFor(s: Pick<RoomSetup, 'game' | 'bestOf' | 'reds'>, n: number): MatchConfig {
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

/** What everyone may know about a kept game. `nameOf` gives the name of people who are here. */
export function keptView(k: Kept, nameOf: (id: string) => string | undefined): KeptView {
  const { config, score, frame } = k.snap.match;
  return {
    id: k.id,
    game: config.game,
    players: k.seats.map((s) => nameOf(s.id) ?? s.name),
    ids: k.seats.map((s) => s.id),
    teams: config.teams,
    score,
    ...(frame.snooker ? { points: frame.snooker.points } : {}),
    when: k.when,
  };
}

/** Checks a game from storage; undefined if it makes no sense any more. */
export function readKept(v: unknown): Kept | undefined {
  const k = v as Kept | null;
  try {
    const snap = readSnapshot(k?.snap);
    const setup = fullSetup(k?.setup);
    if (!k || !snap || !setup || typeof k.id !== 'string' || !Number.isFinite(k.when)) {
      return undefined;
    }
    if (!Array.isArray(k.seats) || k.seats.length !== snap.match.config.teams.flat().length) {
      return undefined;
    }
    const sane = k.seats.every(
      (s) =>
        typeof s.id === 'string' &&
        typeof s.name === 'string' &&
        (s.bot === undefined || LEVELS.includes(s.bot)),
    );
    return sane && setup.game === snap.match.config.game && activeSeat(snap.match) >= 0
      ? { id: k.id, when: k.when, setup, seats: k.seats, snap }
      : undefined;
  } catch {
    return undefined;
  }
}

/** The settings of a room, if none is missing or wrong. */
export function fullSetup(v: unknown): RoomSetup | undefined {
  const s = readSetup(v);
  return s?.game && s.bestOf && s.reds && s.aimHelp && s.cloth ? (s as RoomSetup) : undefined;
}
