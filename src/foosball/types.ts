import type { Side } from './config';

export interface Ball {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  wx: number;
  wy: number;
  wz: number;
}

/**
 * 0 hanging, 1 winding up, 2 swinging through, 3 at the end of the swing, 4 tipped, 5 coming back from it,
 * 6 held up level, out of the way.
 */
export type SwingMode = 0 | 1 | 2 | 3 | 4 | 5 | 6;

/** One bar: where it is, and what the hand on it is doing. */
export interface Bar {
  /** Slide along y and its speed. */
  s: number;
  v: number;
  /** Swing angle and its speed; positive is feet towards the other side's goal. */
  a: number;
  w: number;
  /** Keys held, in the player's own terms: "up" is away from them. */
  up: boolean;
  down: boolean;
  shoot: boolean;
  fine: boolean;
  /** Space is held: a shoot key that goes down now tips the players instead of winding them up. */
  tilt: boolean;
  /** How long the slide has been held one way. */
  held: number;
  /** Where the hand wants the bar. */
  target: number;
  mode: SwingMode;
  timer: number;
  /** Strength of the swing, 0 to 1. */
  power: number;
}

export type BarKey = 'up' | 'down' | 'shoot' | 'fine' | 'tilt';

/** One change of one key. `t` is simulation time in seconds; `fine` is Shift at that moment. */
export interface SimInput {
  t: number;
  bar: number;
  key: BarKey;
  down: boolean;
  fine: boolean;
}

export interface SimState {
  tick: number;
  ball: Ball;
  /** False while there is no ball in play; it then stays where it is and nothing touches it. */
  live: boolean;
  /** After a goal: the only side that may touch the ball, or -1. */
  protect: -1 | Side;
  /** Bars (bit per bar) that pass through the ball for now. */
  ghost: number;
  bars: Bar[];
  /** Key changes that still lie in the future, by time. */
  queue: SimInput[];
}

export type SimEventType = 'kick' | 'foot' | 'wall' | 'floor' | 'stop' | 'swing';

export interface SimEvent {
  type: SimEventType;
  /** Impact speed in m/s; for a swing its power from 0 to 1. */
  strength: number;
  t: number;
  bar?: number;
}
