/* Where somebody stands who plays darts or foosball, and what their hands hold there. */
import type { Grips } from '../../characters/reach';
import type { V3 } from '../../characters/maths';
import { FLOOR_Y, type Stand } from './plan';

export interface Holder {
  stand: Stand;
  /** Points for the hands, in room coordinates. */
  left?: V3 | undefined;
  right?: V3 | undefined;
  /** What they watch, in the world. */
  watch?: { x: number; y: number; z: number } | undefined;
}

/** The points in the space of somebody of this size who stands there. */
export function gripsFor({ stand, left, right }: Holder, size: number): Grips | undefined {
  if (!left && !right) return undefined;
  const [sin, cos] = [Math.sin(stand.turn), Math.cos(stand.turn)];
  const own = (p: V3 | undefined): V3 | undefined => {
    if (!p) return undefined;
    const [x, z] = [p[0] - stand.x, p[2] - stand.z];
    return [(x * cos - z * sin) / size, (p[1] - FLOOR_Y) / size, (x * sin + z * cos) / size];
  };
  return { left: own(left), right: own(right) };
}
