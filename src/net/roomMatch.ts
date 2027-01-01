/*
 * The one thing a room knows about the match that is being played, whatever the game: cue
 * sports, darts or foosball. The same classes run a match on this computer without a room.
 */
import type { Level } from '../bots/level';
import type { Snapshot } from '../game/matchCore';
import type { SideMessage, ToClient } from './protocol';
import type { RoomGame, SideSnap } from './side';

export type MatchSnap = Snapshot | SideSnap;

/** What a match needs from whoever runs it. Seats are those of the room. */
/** A seed for a new match, or for a regular's next move. */
export const newSeed = (): number => crypto.getRandomValues(new Uint32Array(1))[0]!;

export interface MatchIo {
  /** To everyone. `droppable` news may be left out on a slow link. */
  send(m: ToClient, droppable?: boolean): void;
  /** To the one on this seat. */
  to(seat: number, m: ToClient): void;
  /** To everyone but the one on this seat. */
  others(seat: number, m: ToClient): void;
  /** Something happened that a reload must not lose. */
  save(): void;
  seed(): number;
  /** Milliseconds that only go forwards. */
  clock(): number;
  /** The regular on a seat. */
  level(seat: number): Level | undefined;
  /** Somebody who plays is missing. */
  away(): boolean;
}

export interface RoomMatch {
  readonly game: RoomGame;
  readonly players: number;
  readonly over: boolean;
  /** A watcher may now take the seat of a computer player. */
  readonly betweenRounds: boolean;
  /** The match as it is saved and kept. */
  keep(): MatchSnap;
  /** Sends everything needed to show the match. */
  greet(to: (m: ToClient) => void): void;
  /** Something that only this kind of match understands. */
  message(seat: number, m: SideMessage): void;
  /** Who is here, or who the computer plays, changed. */
  reseat(): void;
  /** Runs on; call it often. */
  tick(): void;
  stop(): void;
}
