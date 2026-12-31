import { Path } from 'three';
import type { Pocket, Table } from '../../physics/table';

export const TAU = 2 * Math.PI;
export const turn = (a: number): number => ((a % TAU) + TAU) % TAU;

export interface Cut {
  p: Pocket;
  /** Angles where the hole crosses the bed edge, entering and leaving. */
  a0: number;
  a1: number;
  /** Angle that points away from the table. */
  out: number;
}

/** Where each hole meets the edge of the bed, clockwise from the top-left pocket. */
export function cuts(t: Table): Cut[] {
  const X = t.halfL + t.spec.cushionDepth;
  const Y = t.halfW + t.spec.cushionDepth;
  return t.pockets.map((p) => {
    const sx = Math.sign(p.ox);
    const sy = Math.sign(p.oy);
    const onY = { x: Math.sqrt(p.r ** 2 - (Y - Math.abs(p.y)) ** 2), y: sy * Y - p.y };
    const onX = { y: Math.sqrt(p.r ** 2 - (X - Math.abs(p.x)) ** 2), x: sx * X - p.x };
    const out = Math.atan2(p.oy, p.ox);
    if (p.side) {
      const first = Math.atan2(onY.y, -sy * onY.x);
      return { p, a0: first, a1: Math.atan2(onY.y, sy * onY.x), out };
    }
    const alongY = Math.atan2(onY.y, -sx * onY.x);
    const alongX = Math.atan2(-sy * onX.y, onX.x);
    // Going clockwise, the top-left and bottom-right corners are met on the short rail first.
    return sx * sy < 0 ? { p, a0: alongX, a1: alongY, out } : { p, a0: alongY, a1: alongX, out };
  });
}

/** Edge of the cloth: straight along the rails, cut out at each hole. */
export function bedOutline<T extends Path>(path: T, t: Table): T {
  for (const { p, a0, a1 } of cuts(t)) path.absarc(p.x, p.y, p.r, a0, a1, false);
  path.closePath();
  return path;
}

/** Points on a circle, clockwise from one angle to another. */
export function arc(
  c: { x: number; y: number; r: number },
  from: number,
  to: number,
  steps: number,
): [number, number][] {
  const sweep = turn(from - to);
  return Array.from({ length: steps + 1 }, (_, i) => {
    const a = from - (sweep * i) / steps;
    return [c.x + Math.cos(a) * c.r, c.y + Math.sin(a) * c.r];
  });
}
