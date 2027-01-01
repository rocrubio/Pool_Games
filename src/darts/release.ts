import type { Point } from './board';
import { AIM_LIMIT, ERROR_LIMIT } from './config';

/** All that one throw is: where the hand pointed and how far off the release sent it. */
export interface Release {
  readonly aim: Point;
  readonly error: Point;
}

/** Where the dart reaches the plane of the board. */
export const landingOf = (r: Release): Point => ({
  x: r.aim.x + r.error.x,
  y: r.aim.y + r.error.y,
});

function point(v: unknown, limit: number): Point | undefined {
  const p = v as Partial<Point> | null | undefined;
  const ok = (n: unknown): n is number =>
    typeof n === 'number' && Number.isFinite(n) && Math.abs(n) <= limit;
  return p && ok(p.x) && ok(p.y) ? { x: p.x, y: p.y } : undefined;
}

/** Checks release data from another computer. Returns a clean copy, or undefined. */
export function readRelease(v: unknown): Release | undefined {
  const r = v as Partial<Release> | null | undefined;
  const aim = point(r?.aim, AIM_LIMIT);
  const error = point(r?.error, ERROR_LIMIT);
  return aim && error ? { aim, error } : undefined;
}
