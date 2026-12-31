import { aimRay } from '../physics/predict';
import type { Table } from '../physics/table';
import type { Ball } from '../physics/types';

/** The ball the aim points at, and the pocket its path fits best. */
export function obviousCall(
  table: Table,
  balls: readonly Ball[],
  angle: number,
  allowed: readonly number[],
): { ball: number; pocket: number } | undefined {
  const ray = aimRay(table, balls, angle);
  if (ray?.target === undefined || !ray.objectDir || !allowed.includes(ray.target))
    return undefined;
  const ball = balls.find((b) => b.id === ray.target)!;
  return { ball: ball.id, pocket: bestPocket(table, ball, ray.objectDir) };
}

export function bestPocket(
  table: Table,
  ball: { x: number; y: number },
  dir: { x: number; y: number },
): number {
  let best = 0;
  let top = -Infinity;
  for (const p of table.pockets) {
    const [dx, dy] = [p.x - ball.x, p.y - ball.y];
    const fit = (dx * dir.x + dy * dir.y) / Math.hypot(dx, dy);
    if (fit > top) [best, top] = [p.id, fit];
  }
  return best;
}
