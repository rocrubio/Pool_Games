import { SNOOKER_MARKS, type Pt, type Table } from '../physics/table';
import type { Ball } from '../physics/types';

const EPS = 1e-6;

const dist = (a: Pt, b: Pt): number => Math.hypot(a.x - b.x, a.y - b.y);

export const baulkLine = (t: Table): number => -t.halfL + SNOOKER_MARKS.baulkFromCushion;

/** On or inside the D. */
export function inD(t: Table, x: number, y: number): boolean {
  const dx = x - baulkLine(t);
  return dx <= EPS && Math.hypot(dx, y) <= SNOOKER_MARKS.dRadius + EPS;
}

function distToSegment(p: Pt, a: Pt, b: Pt): number {
  const [dx, dy] = [b.x - a.x, b.y - a.y];
  const len2 = dx * dx + dy * dy;
  const k = len2 ? Math.min(1, Math.max(0, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2)) : 0;
  return Math.hypot(p.x - a.x - dx * k, p.y - a.y - dy * k);
}

/** Balls that block a straight path of the cue ball from `a` to `b`. */
const blockers = (a: Pt, b: Pt, others: readonly Ball[], R: number): Ball[] =>
  others.filter((o) => distToSegment(o, a, b) < 2 * R - EPS);

/** Balls not on that stop the cue ball at `c` from reaching either edge of `target`. */
function edgeBlockers(c: Pt, target: Ball, others: readonly Ball[], R: number): Ball[] {
  const d = dist(c, target);
  const base = Math.atan2(target.y - c.y, target.x - c.x);
  const spread = Math.asin(Math.min(1, (2 * R) / d));
  const reach = Math.sqrt(Math.max(0, d * d - 4 * R * R));
  return [spread, -spread].flatMap((s) => {
    const a = base + s;
    const graze = { x: c.x + Math.cos(a) * reach, y: c.y + Math.sin(a) * reach };
    return blockers(c, graze, others, R);
  });
}

function split(balls: readonly Ball[], on: readonly number[]): [Ball[], Ball[]] {
  const live = balls.filter((b) => b.state === 'on' && b.id !== 0);
  return [live.filter((b) => on.includes(b.id)), live.filter((b) => !on.includes(b.id))];
}

function snookeredFrom(c: Pt, targets: Ball[], others: Ball[], R: number): boolean {
  return targets.every((t) => edgeBlockers(c, t, others, R).length > 0);
}

/** No ball on can be hit at both extreme edges. In hand: from nowhere in the D. */
export function isSnookered(
  table: Table,
  balls: readonly Ball[],
  on: readonly number[],
  inHand: boolean,
): boolean {
  const R = table.spec.ballRadius;
  const [targets, others] = split(balls, on);
  if (!targets.length) return false;
  if (!inHand) {
    const cue = balls.find((b) => b.id === 0)!;
    return snookeredFrom(cue, targets, others, R);
  }
  const line = baulkLine(table);
  const r = SNOOKER_MARKS.dRadius;
  const steps = 24;
  const live = [...targets, ...others];
  for (let i = 0; i <= steps; i++) {
    for (let k = -steps; k <= steps; k++) {
      const p = { x: line - (r * i) / steps, y: (r * k) / steps };
      if (!inD(table, p.x, p.y) || live.some((b) => dist(b, p) < 2 * R)) continue;
      if (!snookeredFrom(p, targets, others, R)) return false;
    }
  }
  return true;
}

/** Whether `by` is the ball that effectively snookers the cue ball on every ball on. */
export function isSnookeredBy(
  table: Table,
  balls: readonly Ball[],
  on: readonly number[],
  by: number,
): boolean {
  const R = table.spec.ballRadius;
  const cue = balls.find((b) => b.id === 0)!;
  const [targets, others] = split(balls, on);
  if (!targets.length) return false;
  return targets.every((t) => {
    const all = edgeBlockers(cue, t, others, R);
    const nearest = Math.min(...all.map((b) => dist(cue, b)));
    return all.some((b) => b.id === by && dist(cue, b) <= nearest + EPS);
  });
}

/** A straight, clear path to full-ball contact on a ball on. */
export function hasFullPath(table: Table, balls: readonly Ball[], on: readonly number[]): boolean {
  const cue = balls.find((b) => b.id === 0)!;
  const [targets, others] = split(balls, on);
  return targets.some((t) => blockers(cue, t, others, table.spec.ballRadius).length === 0);
}

/**
 * Whether a ball on can be hit first at all: traces straight lines in every direction
 * with up to four cushions, ignoring spin.
 */
export function canReach(table: Table, balls: readonly Ball[], on: readonly number[]): boolean {
  const R = table.spec.ballRadius;
  const cue = balls.find((b) => b.id === 0)!;
  const live = balls.filter((b) => b.state === 'on' && b.id !== 0);
  const [X, Y] = [table.halfL - R, table.halfW - R];
  const rays = 1440;
  for (let i = 0; i < rays; i++) {
    let { x, y } = cue;
    let dx = Math.cos((2 * Math.PI * i) / rays);
    let dy = Math.sin((2 * Math.PI * i) / rays);
    for (let bounce = 0; bounce <= 4; bounce++) {
      const tx = Math.abs(dx) < EPS ? Infinity : (Math.sign(dx) * X - x) / dx;
      const ty = Math.abs(dy) < EPS ? Infinity : (Math.sign(dy) * Y - y) / dy;
      const wall = Math.max(0, Math.min(tx, ty));
      let hit: Ball | undefined;
      let best = wall;
      for (const b of live) {
        const [px, py] = [b.x - x, b.y - y];
        const along = px * dx + py * dy;
        const off2 = px * px + py * py - along * along;
        if (along <= 0 || off2 >= 4 * R * R) continue;
        const t = along - Math.sqrt(4 * R * R - off2);
        if (t < best) [best, hit] = [t, b];
      }
      if (hit) {
        if (on.includes(hit.id)) return true;
        break;
      }
      x += dx * wall;
      y += dy * wall;
      if (tx < ty) dx = -dx;
      else dy = -dy;
    }
  }
  return false;
}
