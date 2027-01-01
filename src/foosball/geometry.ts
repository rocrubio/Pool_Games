import { BALL, BARS, forwardOf, ROLES, SWING, TABLE } from './config';
import type { Bar, Ball } from './types';

/**
 * A part of a player: a capsule from one point to another. `f` is towards the other goal, `y`
 * across, `d` down from the bar's axis, all for a player hanging straight.
 */
export interface Part {
  name: 'boot' | 'leg' | 'hips' | 'torso' | 'head';
  f0: number;
  y0: number;
  d0: number;
  f1: number;
  y1: number;
  d1: number;
  radius: number;
}

const part = (
  name: Part['name'],
  [f0, y0, d0]: readonly [number, number, number],
  [f1, y1, d1]: readonly [number, number, number],
  radius: number,
): Part => ({ name, f0, y0, d0, f1, y1, d1, radius });

/** Two booted feet and legs apart, and the body above. */
export const PLAYER: readonly Part[] = [
  part('boot', [-0.004, -0.015, 0.067], [0.008, -0.015, 0.067], 0.0075),
  part('boot', [-0.004, 0.015, 0.067], [0.008, 0.015, 0.067], 0.0075),
  part('leg', [0, -0.012, 0.038], [0, -0.015, 0.064], 0.0068),
  part('leg', [0, 0.012, 0.038], [0, 0.015, 0.064], 0.0068),
  part('hips', [0, -0.012, 0.031], [0, 0.012, 0.031], 0.0115),
  part('torso', [0, 0, 0], [0, 0, 0.025], 0.018),
  part('head', [0, 0, -0.034], [0, 0, -0.034], 0.014),
];

/** No part of a player is further from the axis than this, nor further to the side. */
export const PLAYER_LENGTH = 0.075;
export const PLAYER_HALF_WIDTH = 0.0235;

/** Across the table, where each player of a bar stands when the bar is centred. */
export const OFFSETS: readonly (readonly number[])[] = ROLES.map((r) =>
  Array.from({ length: r.players }, (_, i) => (i - (r.players - 1) / 2) * r.spacing),
);

/** Height of the playing floor: flat, rising into the corners, crowned between the bars. */
export function floorHeight(x: number, y: number): number {
  let h = 0;
  // The bars are evenly spaced about the middle, so the crowns lie at whole multiples of that.
  const gap = BARS[1]!.x - BARS[0]!.x;
  const from = Math.abs(x - Math.round(x / gap) * gap) / TABLE.crownHalfWidth;
  if (from < 1 && Math.abs(x) < BARS[BARS.length - 1]!.x) {
    h = TABLE.crownRise * (1 - from * from) ** 2;
  }
  const d = Math.hypot(TABLE.length / 2 - Math.abs(x), TABLE.width / 2 - Math.abs(y));
  if (d >= TABLE.cornerRadius) return h;
  const u = 1 - d / TABLE.cornerRadius;
  return h + TABLE.cornerRise * u * u;
}

export interface Closest {
  /** Distance from the ball's centre to the capsule's axis. */
  d: number;
  /** Nearest point of the axis. */
  x: number;
  y: number;
  z: number;
  radius: number;
}

/**
 * The part of bar `i` that is nearest the ball's surface, among all its players, or the nearest of
 * each part if `all` is given.
 */
export function nearestPart(i: number, bar: Bar, ball: Ball, all?: (c: Closest) => void): Closest {
  const { side, role, x } = BARS[i]!;
  const dir = forwardOf(side);
  const sin = Math.sin(bar.a);
  const cos = Math.cos(bar.a);
  const best: Closest = { d: Infinity, x: 0, y: 0, z: 0, radius: 0 };
  for (const offset of OFFSETS[role]!) {
    const centre = bar.s + offset;
    if (Math.abs(ball.y - centre) > PLAYER_HALF_WIDTH + BALL.radius + 0.03) continue;
    for (const p of PLAYER) {
      const ax = x + dir * (p.f0 * cos + p.d0 * sin);
      const az = SWING.axisHeight - (p.d0 * cos - p.f0 * sin);
      const ay = centre + p.y0;
      const ex = x + dir * (p.f1 * cos + p.d1 * sin) - ax;
      const ez = SWING.axisHeight - (p.d1 * cos - p.f1 * sin) - az;
      const ey = centre + p.y1 - ay;
      const len = ex * ex + ey * ey + ez * ez;
      let u = len ? ((ball.x - ax) * ex + (ball.y - ay) * ey + (ball.z - az) * ez) / len : 0;
      u = u < 0 ? 0 : u > 1 ? 1 : u;
      const cx = ax + ex * u;
      const cy = ay + ey * u;
      const cz = az + ez * u;
      const dx = ball.x - cx;
      const dy = ball.y - cy;
      const dz = ball.z - cz;
      const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
      // Called very often: nothing is made for a part that cannot matter.
      if (all && d < p.radius + BALL.radius + 0.005)
        all({ d, x: cx, y: cy, z: cz, radius: p.radius });
      if (d - p.radius < best.d - best.radius) {
        best.d = d;
        best.x = cx;
        best.y = cy;
        best.z = cz;
        best.radius = p.radius;
      }
    }
  }
  return best;
}

/** Free space between the ball and bar `i`; negative if they overlap. */
export function gapTo(i: number, bar: Bar, ball: Ball): number {
  const c = nearestPart(i, bar, ball);
  return c.d - c.radius - BALL.radius;
}
