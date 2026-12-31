export type BallState = 'on' | 'pocketed' | 'off';

export interface Ball {
  id: number;
  state: BallState;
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

export interface Shot {
  /** Aim direction, radians, counter-clockwise from +x. */
  angle: number;
  /** 0 to 1. */
  power: number;
  /** Tip offset as a fraction of ball radius: right and up are positive. */
  side: number;
  top: number;
  /** Radians. */
  elevation: number;
}

export type SimEvent = { t: number; x: number; y: number; speed: number } & (
  | { type: 'ball'; a: number; b: number }
  | { type: 'cushion'; a: number }
  | { type: 'pocket'; a: number; pocket: number }
  | { type: 'off'; a: number }
  | { type: 'slate'; a: number }
);

/** Six numbers per ball, in input order: x, y, z, wx, wy, wz. */
export interface Frame {
  t: number;
  data: Float64Array;
  /** Velocity right after this moment, three numbers per ball. */
  vel: Float64Array;
}

export interface SimResult {
  balls: Ball[];
  events: SimEvent[];
  frames: Frame[];
  duration: number;
  timedOut: boolean;
}

export function makeBall(id: number, x: number, y: number): Ball {
  return { id, state: 'on', x, y, z: 0, vx: 0, vy: 0, vz: 0, wx: 0, wy: 0, wz: 0 };
}
