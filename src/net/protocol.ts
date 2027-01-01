import { parseLook, type AvatarLook } from '../characters/look';
import { isDrink, MOST_STANDING, SIPS, type Held, type Standing } from '../game/drinks';
import type { Action, Play, ShotRequest, Snapshot } from '../game/matchCore';
import { CLOTHS, type AimHelp, type Cloth } from '../game/settings';
import { LEVELS, type Level } from '../bots/level';
import { CUE } from '../physics/config';
import type { Shot } from '../physics/types';
import { onSurface, ROOM } from '../render/room/plan';
import { BEST_OF, type BestOf } from '../rules/match';
import type { Reds } from '../rules/racks';
import type { Call } from '../rules/types';
import type { Release } from '../darts/release';
import { readRelease } from '../darts/release';
import type { DartsState, Target, Throw } from '../darts/match';
import type { FoosEvent, FoosInput, FoosState } from '../foosball/match';
import {
  readDartsTerms,
  readFoosTerms,
  type DartsTerms,
  type FoosTerms,
  type RoomGame,
} from './side';

/** Raise when messages change in a way older pages cannot read. */
export const PROTOCOL = 7;
export const MAX_PEOPLE = 4;
export const SEATS = 4;
export const NAME_LENGTH = 16;
export const CHAT_LENGTH = 200;
/** Games that were left and can be gone on with. */
export const MAX_KEPT = 6;
export const REACTIONS = ['👏', '🔥', '😮', '😂', '😬', '🎱', '👍', '💀'] as const;

export interface RoomSetup {
  game: RoomGame;
  darts: DartsTerms;
  foos: FoosTerms;
  bestOf: BestOf;
  reds: Reds;
  aimHelp: AimHelp;
  cloth: Cloth;
}

export interface Person {
  id: string;
  name: string;
  connected: boolean;
  host: boolean;
  /** Set for a computer player. */
  bot?: Level;
  look: AvatarLook;
  /** What they hold in their hand. */
  glass?: Held | undefined;
  /** Their glasses that stand about the room. */
  standing?: Standing[] | undefined;
}

/** Where somebody stands, in the coordinates of `render/room/plan.ts`. */
export interface Place {
  x: number;
  z: number;
  /** 0 looks south (+z), a quarter turn looks east. */
  turn: number;
  /** 0 stands, 1 walks at full pace. */
  gait: number;
}

/** A game that was left before its end. */
export interface KeptView {
  id: string;
  game: RoomGame;
  /** One name per seat, and whose seat it was. */
  players: string[];
  ids: string[];
  /** Seats of each team, and the frames each team has won. */
  teams: number[][];
  score: number[];
  /** Snooker: points in the frame that was left. */
  points?: number[];
  /** When it was left, in milliseconds since 1970. */
  when: number;
}

/** The last thing somebody changed about what is played, or who plays. */
export type Change = { by: string } & (
  | { k: 'terms'; terms: Partial<RoomSetup> }
  | { k: 'seats' }
  | { k: 'joined' }
  | { k: 'gone' }
  | { k: 'resume'; game: RoomGame }
  | { k: 'left'; game: RoomGame; kept: boolean }
);

export interface RoomView {
  code: string;
  setup: RoomSetup;
  people: Person[];
  /** Lobby seats: person ids. Seats 1 and 3 play against 2 and 4. */
  seats: (string | null)[];
  /** During a match: who holds each seat of the match. */
  players?: (string | null)[];
  /** Seated people who agree to start. Computer players always do. */
  ready: string[];
  /** Goes up whenever the ticks are cleared, so that nobody agrees to what they have not seen. */
  rev: number;
  change?: Change;
  kept: KeptView[];
  /** The kept game that is proposed, if it is not a new one. */
  resuming?: string;
}

export interface AimPose {
  shot: Shot;
  cue: { x: number; y: number };
}

/** What is said to a running match; each kind of match takes what it understands. */
export type SideMessage =
  | { t: 'shot'; r: ShotRequest }
  | { t: 'act'; a: Action }
  | { t: 'aim'; pose: AimPose }
  | { t: 'dartThrow'; release: Release }
  /** Where the hand points and how wide the ring is, for those who watch. */
  | { t: 'dartAim'; x: number; y: number; ring: number }
  | { t: 'dartNext' }
  | { t: 'dartTarget'; target?: Target }
  | { t: 'dartReset' }
  /** A key at foosball, numbered so that the sender knows what the host has seen. */
  | { t: 'fin'; n?: number; input: FoosInput }
  | { t: 'fpause'; yes: boolean }
  | { t: 'fswap' }
  /** Practice: a new ball. */
  | { t: 'fback' };

export type ToHost =
  | SideMessage
  | { t: 'hello'; v: number; name: string; look: AvatarLook; token?: string }
  | { t: 'name'; name: string }
  | { t: 'seat'; seat: number | null; person?: string }
  | { t: 'look'; look: AvatarLook }
  | { t: 'walk'; place: Place }
  /** All their glasses at once, so that nothing can get out of step. */
  | { t: 'glasses'; hand: Held | null; standing: Standing[] }
  | { t: 'setup'; setup: Partial<RoomSetup> }
  /** Agrees to start, or takes that back. After a match it asks for a rematch. */
  | { t: 'ready'; yes: boolean; rev: number }
  /** Leaves the table for everyone; an unfinished match is kept. */
  | { t: 'aside' }
  /** Proposes a kept game, or a new one again. */
  | { t: 'resume'; id: string | null }
  | { t: 'drop'; id: string }
  | { t: 'free'; seat: number }
  | { t: 'bot'; seat: number; level: Level }
  | { t: 'chat'; text: string }
  | { t: 'react'; n: number }
  /** `n` comes back with the answer, to time the way there and back. */
  | { t: 'ping'; n?: number }
  | { t: 'bye' };

export type ToClient =
  | { t: 'welcome'; v: number; you: string; token: string }
  | { t: 'refused'; why: 'full' | 'version' | 'replaced' }
  | { t: 'room'; room: RoomView }
  | { t: 'snap'; snap: Snapshot }
  | { t: 'play'; play: Play }
  | { t: 'aim'; seat: number; pose: AimPose }
  | { t: 'dsnap'; state: DartsState }
  | { t: 'darts'; throws: Throw[] }
  | { t: 'dartAim'; seat: number; x: number; y: number; ring: number }
  /** The table of the foosball match: everything but the simulation, and that as bytes. */
  | { t: 'fsnap'; state: Omit<FoosState, 'sim'>; sim: string; ack: number[] }
  | { t: 'fev'; events: FoosEvent[] }
  | { t: 'walk'; id: string; place: Place }
  | { t: 'chat'; from: string; name: string; text: string }
  | { t: 'react'; from: string; name: string; n: number }
  | { t: 'pong'; n?: number }
  | { t: 'closed' };

// --- reading messages from other people -----------------------------------------------------

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const num = (v: unknown, lo: number, hi: number): v is number =>
  typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi;
const int = (v: unknown, lo: number, hi: number): v is number =>
  num(v, lo, hi) && Number.isInteger(v);
const oneOf = <T>(v: unknown, list: readonly T[]): v is T => list.includes(v as T);

/** Control characters and direction marks out, spaces collapsed, length limited. */
export function cleanText(v: unknown, max: number): string {
  if (typeof v !== 'string') return '';
  const text = v
    .slice(0, max * 4)
    .replace(/[\p{Cc}\p{Zl}\p{Zp}\u202a-\u202e\u2066-\u2069]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return [...text].slice(0, max).join('');
}

function readShot(v: unknown): Shot | undefined {
  if (!isObj(v)) return undefined;
  const { angle, power, side, top, elevation } = v;
  if (!num(angle, -1e4, 1e4) || !num(power, 0, 1)) return undefined;
  if (!num(side, -1, 1) || !num(top, -1, 1) || !num(elevation, 0, CUE.maxElevation)) {
    return undefined;
  }
  if (Math.hypot(side, top) > CUE.maxOffset + 1e-9) return undefined;
  return { angle, power, side, top, elevation };
}

function readPoint(v: unknown): { x: number; y: number } | undefined {
  return isObj(v) && num(v.x, -5, 5) && num(v.y, -5, 5) ? { x: v.x, y: v.y } : undefined;
}

function readCall(v: unknown): Call | undefined {
  if (!isObj(v)) return undefined;
  const c: Call = {};
  if (v.ball !== undefined) {
    if (!int(v.ball, 1, 21)) return undefined;
    c.ball = v.ball;
  }
  if (v.pocket !== undefined) {
    if (!int(v.pocket, 0, 5)) return undefined;
    c.pocket = v.pocket;
  }
  if (v.safety === true) c.safety = true;
  if (v.pushOut === true) c.pushOut = true;
  return c;
}

function readPlace(v: unknown): Place | undefined {
  if (!isObj(v)) return undefined;
  const { x, z, turn, gait } = v;
  if (!num(x, ROOM.west, ROOM.east) || !num(z, ROOM.north, ROOM.south)) return undefined;
  return num(turn, -100, 100) && num(gait, 0, 1) ? { x, z, turn, gait } : undefined;
}

function readHeld(v: unknown): Held | undefined {
  return isObj(v) && isDrink(v.id) && int(v.sips, 0, SIPS) ? { id: v.id, sips: v.sips } : undefined;
}

/** A glass stands on a top of the room and nowhere else. */
function readStanding(v: unknown): Standing | undefined {
  const held = readHeld(v);
  if (!held) return undefined;
  const { x, y, z } = v as Record<string, unknown>;
  if (typeof x !== 'number' || typeof y !== 'number' || typeof z !== 'number') return undefined;
  return onSurface({ x, y, z }) ? { ...held, x, y, z } : undefined;
}

function readGlasses(v: Record<string, unknown>): ToHost | undefined {
  const hand = v.hand === null ? null : readHeld(v.hand);
  if (hand === undefined || !Array.isArray(v.standing)) return undefined;
  if (v.standing.length > MOST_STANDING) return undefined;
  const standing = v.standing.map(readStanding);
  return standing.every((g) => g !== undefined)
    ? { t: 'glasses', hand, standing: standing as Standing[] }
    : undefined;
}

const isId = (v: unknown): v is string => typeof v === 'string' && v.length > 0 && v.length <= 64;

const CHOICES = [
  'accept',
  'break-self',
  'break-again',
  'spot-continue',
  'spot-kitchen',
  'kitchen',
  'play',
  'hand-back',
  'play-again',
  'replace',
  'cue-anywhere',
] as const;

function readAction(v: unknown): Action | undefined {
  if (!isObj(v)) return undefined;
  switch (v.k) {
    case 'chalk':
    case 'spot':
    case 'claim':
    case 'next':
    case 'swap':
      return { k: v.k };
    case 'choose':
      return oneOf(v.id, CHOICES) ? { k: 'choose', id: v.id } : undefined;
    case 'ask':
      return oneOf(v.what, ['rerack', 'concede', 'concede-frame'] as const)
        ? { k: 'ask', what: v.what }
        : undefined;
    case 'answer':
      return typeof v.yes === 'boolean' ? { k: 'answer', yes: v.yes } : undefined;
    default:
      return undefined;
  }
}

export function readSetup(v: unknown): Partial<RoomSetup> | undefined {
  if (!isObj(v)) return undefined;
  const s: Partial<RoomSetup> = {};
  const games = ['8-ball', '9-ball', 'cutthroat', 'snooker', 'darts', 'foosball'] as const;
  if (oneOf(v.game, games)) s.game = v.game;
  const darts = readDartsTerms(v.darts);
  if (darts) s.darts = darts;
  const foos = readFoosTerms(v.foos);
  if (foos) s.foos = foos;
  if (oneOf(v.bestOf, BEST_OF)) s.bestOf = v.bestOf;
  if (oneOf(v.reds, [15, 10, 6] as const)) s.reds = v.reds;
  if (oneOf(v.aimHelp, [1, 2, 3, 4, 5] as const)) s.aimHelp = v.aimHelp;
  if (typeof v.cloth === 'string' && Object.hasOwn(CLOTHS, v.cloth)) s.cloth = v.cloth as Cloth;
  return s;
}

function readFoosInput(v: unknown): FoosInput | undefined {
  if (!isObj(v) || typeof v.down !== 'boolean') return undefined;
  const key = v.key;
  if (!oneOf(key, ['up', 'down', 'shoot', 'fine', 'tilt'] as const)) return undefined;
  const input: FoosInput = { key, down: v.down };
  if (v.role !== undefined) {
    if (!int(v.role, 0, 3)) return undefined;
    input.role = v.role as NonNullable<FoosInput['role']>;
  } else if (key !== 'fine' && key !== 'tilt') return undefined;
  if (v.fine !== undefined) {
    if (typeof v.fine !== 'boolean') return undefined;
    input.fine = v.fine;
  }
  if (v.t !== undefined) {
    if (!num(v.t, 0, 1e7)) return undefined;
    input.t = v.t;
  }
  return input;
}

function readTarget(v: unknown): Target | undefined {
  if (!isObj(v) || !(int(v.number, 1, 20) || v.number === 25)) return undefined;
  if (v.multiplier === undefined) return { number: v.number };
  return int(v.multiplier, 1, v.number === 25 ? 2 : 3)
    ? { number: v.number, multiplier: v.multiplier as NonNullable<Target['multiplier']> }
    : undefined;
}

/** What is said to a darts or foosball match. */
function readSideMessage(v: Obj): ToHost | undefined {
  switch (v.t) {
    case 'dartThrow': {
      const release = readRelease(v.release);
      return release && { t: 'dartThrow', release };
    }
    case 'dartAim':
      return num(v.x, -1, 1) && num(v.y, -1, 1) && num(v.ring, 0, 1)
        ? { t: 'dartAim', x: v.x, y: v.y, ring: v.ring }
        : undefined;
    case 'dartNext':
    case 'dartReset':
    case 'fswap':
    case 'fback':
      return { t: v.t };
    case 'dartTarget': {
      if (v.target === undefined) return { t: 'dartTarget' };
      const target = readTarget(v.target);
      return target && { t: 'dartTarget', target };
    }
    case 'fin': {
      const input = readFoosInput(v.input);
      if (!input) return undefined;
      if (v.n === undefined) return { t: 'fin', input };
      return int(v.n, 0, Number.MAX_SAFE_INTEGER) ? { t: 'fin', n: v.n, input } : undefined;
    }
    case 'fpause':
      return typeof v.yes === 'boolean' ? { t: 'fpause', yes: v.yes } : undefined;
    default:
      return undefined;
  }
}

/** Longest message a guest may send. */
const MAX_MESSAGE = 4000;

/** Turns raw text from a guest into a message, or undefined if anything is wrong with it. */
export function readToHost(raw: unknown): ToHost | undefined {
  if (typeof raw !== 'string' || raw.length > MAX_MESSAGE) return undefined;
  let v: unknown;
  try {
    v = JSON.parse(raw);
  } catch {
    return undefined;
  }
  if (!isObj(v)) return undefined;
  switch (v.t) {
    case 'hello': {
      if (!int(v.v, 0, 1e6)) return undefined;
      const token = typeof v.token === 'string' && v.token.length <= 64 ? v.token : undefined;
      const name = cleanText(v.name, NAME_LENGTH);
      return { t: 'hello', v: v.v, name, look: parseLook(v.look), ...(token ? { token } : {}) };
    }
    case 'name':
      return { t: 'name', name: cleanText(v.name, NAME_LENGTH) };
    case 'seat': {
      if (v.seat !== null && !int(v.seat, 0, SEATS - 1)) return undefined;
      const person = typeof v.person === 'string' ? { person: v.person } : {};
      return { t: 'seat', seat: v.seat, ...person };
    }
    case 'setup': {
      const setup = readSetup(v.setup);
      return setup && { t: 'setup', setup };
    }
    case 'look':
      return isObj(v.look) ? { t: 'look', look: parseLook(v.look) } : undefined;
    case 'walk': {
      const place = readPlace(v.place);
      return place && { t: 'walk', place };
    }
    case 'glasses':
      return readGlasses(v);
    case 'ready':
      return typeof v.yes === 'boolean' && int(v.rev, 0, Number.MAX_SAFE_INTEGER)
        ? { t: 'ready', yes: v.yes, rev: v.rev }
        : undefined;
    case 'resume':
      return v.id === null || isId(v.id) ? { t: 'resume', id: v.id } : undefined;
    case 'drop':
      return isId(v.id) ? { t: 'drop', id: v.id } : undefined;
    case 'free':
      return int(v.seat, 0, SEATS - 1) ? { t: 'free', seat: v.seat } : undefined;
    case 'bot':
      return int(v.seat, 0, SEATS - 1) && oneOf(v.level, LEVELS)
        ? { t: 'bot', seat: v.seat, level: v.level }
        : undefined;
    case 'aside':
    case 'bye':
      return { t: v.t };
    case 'ping':
      return int(v.n, 0, Number.MAX_SAFE_INTEGER) ? { t: 'ping', n: v.n } : { t: 'ping' };
    case 'shot': {
      if (!isObj(v.r)) return undefined;
      const [shot, call, cue] = [readShot(v.r.shot), readCall(v.r.call), readPoint(v.r.cue)];
      return shot && call && cue ? { t: 'shot', r: { shot, call, cue } } : undefined;
    }
    case 'act': {
      const a = readAction(v.a);
      return a && { t: 'act', a };
    }
    case 'aim': {
      if (!isObj(v.pose)) return undefined;
      const [shot, cue] = [readShot(v.pose.shot), readPoint(v.pose.cue)];
      return shot && cue ? { t: 'aim', pose: { shot, cue } } : undefined;
    }
    case 'chat': {
      const text = cleanText(v.text, CHAT_LENGTH);
      return text ? { t: 'chat', text } : undefined;
    }
    case 'react':
      return int(v.n, 0, REACTIONS.length - 1) ? { t: 'react', n: v.n } : undefined;
    default:
      return readSideMessage(v);
  }
}

const FROM_HOST = [
  'welcome',
  'refused',
  'room',
  'snap',
  'play',
  'aim',
  'dsnap',
  'darts',
  'dartAim',
  'fsnap',
  'fev',
  'walk',
  'chat',
  'react',
  'pong',
  'closed',
];

/** Messages from the host are trusted once they have the right shape at the top. */
export function readToClient(raw: unknown): ToClient | undefined {
  if (typeof raw !== 'string') return undefined;
  try {
    const v: unknown = JSON.parse(raw);
    return isObj(v) && FROM_HOST.includes(v.t as string) ? (v as unknown as ToClient) : undefined;
  } catch {
    return undefined;
  }
}
