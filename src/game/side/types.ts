/* What the game needs of darts and foosball while they are played, and what they need of it. */
import type { Sound } from '../../audio/sound';
import type { Level } from '../../bots/level';
import type { AvatarLook } from '../../characters/look';
import type { FoosMatch } from '../../net/foosMatch';
import type { SideMessage, ToClient } from '../../net/protocol';
import type { SideKind } from '../../net/side';
import type { Stand } from '../../render/room/plan';
import type { View } from '../../render/view';
import type { SideResult } from '../stats';

/** Where a player's messages go: to a match on this computer, or to the host of a room. */
export interface SideLink {
  /** `at` is when the key or button really moved, in milliseconds on the `performance` clock. */
  send(m: SideMessage, at?: number): void;
  /** The foosball match, when it runs on this computer. */
  readonly foos: FoosMatch | undefined;
  readonly online: boolean;
  /** Asks the host for the time of the way there and back, in milliseconds. */
  rtt(): number;
}

export interface SidePort {
  readonly view: View;
  readonly sound: Sound;
  drunkenness(): number;
  /** The table is on screen with nothing over it. */
  active(): boolean;
  /** One of our matches ended. */
  record(result: SideResult): void;
  toggleHints(): void;
  hints(): boolean;
  rematch(): void;
  /** Back to the choice of game, or to the club online. */
  again(): void;
  leave(): void;
}

/** Who is who, by seat of the room. */
export interface SideWho {
  names: string[];
  /** The seat played here, or -1 for a watcher. */
  mine: number;
  levels: (Level | undefined)[];
  looks: (AvatarLook | undefined)[];
  /** Somebody who plays is missing. */
  away: boolean;
  /** The host who only watches regulars: theirs to go on after a pause or to change the game. */
  referee?: boolean;
  /** In a room: we have asked for a rematch already. */
  agreed: boolean;
}

/** Somebody at the table or at the line: their seat, where they stand and what they hold. */
export interface SidePerson {
  seat: number;
  stand: Stand;
  left?: [number, number, number] | undefined;
  right?: [number, number, number] | undefined;
}

export interface SideGame {
  readonly kind: SideKind;
  /** Scores, hints and results over the picture. */
  readonly el: HTMLElement;
  readonly online: boolean;
  /** This computer may take a sip now. */
  readonly maySip: boolean;
  receive(m: ToClient): void;
  seat(who: SideWho): void;
  /** Where the camera belongs when we sit down. */
  enter(): void;
  /** Every picture, also while we walk about. */
  frame(now: number, dt: number): void;
  /** Everybody who is at it now. */
  people(): SidePerson[];
  /** The pause screen opened or closed: foosball stops for everyone. */
  paused(on: boolean): void;
  /** A short word over the keys, such as why a sip is not possible. */
  say(text: string): void;
  dispose(): void;
}
