import { SOLVER } from './config';
import type { Table } from './table';
import type { Ball } from './types';

/** Distance between two ball surfaces; 0 when frozen. */
export function ballGap(table: Table, a: Ball, b: Ball): number {
  return Math.sqrt((a.x - b.x) ** 2 + (a.y - b.y) ** 2) - 2 * table.spec.ballRadius;
}

/** Distance from the ball surface to the nearest cushion. */
export function cushionGap(table: Table, b: { x: number; y: number }): number {
  let best = Infinity;
  for (const s of table.segments) {
    const px = b.x - s.ax;
    const py = b.y - s.ay;
    const along = Math.min(s.len, Math.max(0, px * s.dx + py * s.dy));
    const d = Math.sqrt((px - along * s.dx) ** 2 + (py - along * s.dy) ** 2);
    best = Math.min(best, d);
  }
  for (const a of table.arcs) {
    best = Math.min(best, Math.sqrt((b.x - a.x) ** 2 + (b.y - a.y) ** 2) - a.r);
  }
  return best - table.spec.ballRadius;
}

export const isFrozen = (gap: number): boolean => Math.abs(gap) <= SOLVER.frozenEps;

/** True if a ball can be put here: on the bed and not overlapping another ball. */
export function canPlace(
  table: Table,
  balls: readonly Ball[],
  id: number,
  x: number,
  y: number,
): boolean {
  const R = table.spec.ballRadius;
  if (Math.abs(x) > table.halfL - R || Math.abs(y) > table.halfW - R) return false;
  const D2 = (2 * R) ** 2;
  return balls.every(
    (b) => b.id === id || b.state !== 'on' || (b.x - x) ** 2 + (b.y - y) ** 2 >= D2 - 1e-12,
  );
}

/** Closest legal point to the requested one, or undefined if none is near. */
export function nearestPlace(
  table: Table,
  balls: readonly Ball[],
  id: number,
  x: number,
  y: number,
): { x: number; y: number } | undefined {
  const R = table.spec.ballRadius;
  const cx = Math.min(table.halfL - R, Math.max(R - table.halfL, x));
  const cy = Math.min(table.halfW - R, Math.max(R - table.halfW, y));
  if (canPlace(table, balls, id, cx, cy)) return { x: cx, y: cy };
  for (let r = R / 8; r < R * 12; r += R / 8) {
    for (let k = 0; k < 48; k++) {
      const a = (k * Math.PI) / 24;
      const px = cx + r * Math.cos(a);
      const py = cy + r * Math.sin(a);
      if (canPlace(table, balls, id, px, py)) return { x: px, y: py };
    }
  }
  return undefined;
}
