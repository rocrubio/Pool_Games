/*
 * What darts and foosball add to a room: their terms, the match as it is saved, and the checks
 * for what comes from another computer. No DOM and no network here.
 */
import { LEG_CHOICES, readDarts, type DartsConfig, type DartsState } from '../darts/match';
import { RULES } from '../foosball/config';
import { readKeptFoosball, type KeptFoosball } from '../foosball/match';
import type { Game } from '../rules/types';

export type SideKind = 'darts' | 'foosball';
export type RoomGame = Game | SideKind;

export const isSide = (game: unknown): game is SideKind => game === 'darts' || game === 'foosball';
export const isCue = (game: RoomGame): game is Game => !isSide(game);

export type DartsRoomGame = '501' | '301' | 'cricket' | 'clock';
export const DARTS_ROOM_GAMES = ['501', '301', 'cricket', 'clock'] as const;

export interface DartsTerms {
  game: DartsRoomGame;
  doubleOut: boolean;
  legs: DartsConfig['bestOf'];
  /** Four players play two against two. */
  pairs: boolean;
}
export interface FoosTerms {
  goals: (typeof RULES.goals)[number];
  games: (typeof RULES.games)[number];
}
export const DEFAULT_DARTS: DartsTerms = { game: '501', doubleOut: true, legs: 1, pairs: false };
export const DEFAULT_FOOS: FoosTerms = { goals: 5, games: 1 };

type Obj = Record<string, unknown>;
export const isObj = (v: unknown): v is Obj =>
  typeof v === 'object' && v !== null && !Array.isArray(v);
export const oneOf = <T>(v: unknown, list: readonly T[]): v is T => list.includes(v as T);

export function readDartsTerms(v: unknown): DartsTerms | undefined {
  if (!isObj(v)) return undefined;
  const { game, doubleOut, legs, pairs } = v;
  if (!oneOf(game, DARTS_ROOM_GAMES) || !oneOf(legs, LEG_CHOICES)) return undefined;
  if (typeof doubleOut !== 'boolean' || typeof pairs !== 'boolean') return undefined;
  return { game, doubleOut, legs, pairs };
}

export function readFoosTerms(v: unknown): FoosTerms | undefined {
  if (!isObj(v)) return undefined;
  const { goals, games } = v;
  return oneOf(goals, RULES.goals) && oneOf(games, RULES.games) ? { goals, games } : undefined;
}

/** Seats of each side: two against two in the order A1, B1, A2, B2, otherwise each alone. */
export const sidesFor = (players: number, pairs: boolean): number[][] =>
  pairs && players === 4
    ? [
        [0, 2],
        [1, 3],
      ]
    : Array.from({ length: players }, (_, i) => [i]);

/**
 * Seats of a room alternate between the teams; at foosball the table counts side by side. The
 * same list goes both ways.
 */
export const foosSeat = (seat: number, players: number): number =>
  players === 4 ? [0, 2, 1, 3][seat]! : seat;

export interface DartsSnap {
  kind: 'darts';
  darts: DartsState;
}
export interface FoosSnap {
  kind: 'foosball';
  foos: KeptFoosball;
}
export type SideSnap = DartsSnap | FoosSnap;

/** Checks a saved darts or foosball match. Undefined if it could not go on. */
export function readSideSnap(v: unknown): SideSnap | undefined {
  if (!isObj(v)) return undefined;
  if (v.kind === 'darts') {
    const darts = readDarts(v.darts);
    return darts && { kind: 'darts', darts };
  }
  if (v.kind !== 'foosball') return undefined;
  const foos = readKeptFoosball(v.foos);
  return foos && { kind: 'foosball', foos };
}
