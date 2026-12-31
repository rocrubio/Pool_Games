import type { Pocket, Pt, Table } from '../physics/table';
import type { Ball } from '../physics/types';

/** One way to pocket a ball, by straight lines only. */
export interface Pot {
  /** Ball the cue ball hits. */
  first: Ball;
  /** Ball that drops; different from `first` in a combination. */
  ball: Ball;
  pocket: number;
  /** Direction `first` has to leave in. */
  dir: Pt;
  /** Cue-ball centre at contact. */
  ghost: Pt;
  /** Aim error, in radians, that still pockets the ball. */
  margin: number;
  /** Cosine of the cut angle: 1 is straight. */
  cut: number;
  toBall: number;
  toPocket: number;
  bank: boolean;
}

const dist = (a: Pt, b: Pt): number => Math.hypot(a.x - b.x, a.y - b.y);

export function clear(a: Pt, b: Pt, balls: readonly Ball[], skip: number[], R: number): boolean {
  const [dx, dy] = [b.x - a.x, b.y - a.y];
  const len2 = dx * dx + dy * dy || 1e-12;
  const reach = (2 * R - 1e-4) ** 2;
  for (const o of balls) {
    if (o.state !== 'on' || skip.includes(o.id)) continue;
    const k = Math.min(1, Math.max(0, ((o.x - a.x) * dx + (o.y - a.y) * dy) / len2));
    if ((o.x - a.x - dx * k) ** 2 + (o.y - a.y - dy * k) ** 2 < reach) return false;
  }
  return true;
}

/** Where to send a ball so that it drops: a little inside the mouth. */
const mouth = (p: Pocket): Pt => ({ x: p.x - p.ox * p.r * 0.7, y: p.y - p.oy * p.r * 0.7 });

/** Angle a ball may be off by and still fall, or 0 when it cannot enter. */
function pocketMargin(t: Table, from: Pt, p: Pocket): number {
  const m = mouth(p);
  const d = dist(from, m);
  const face = ((m.x - from.x) * p.ox + (m.y - from.y) * p.oy) / (d || 1);
  if (face < (p.side ? 0.5 : 0.3)) return 0;
  const spec = p.side ? t.spec.side : t.spec.corner;
  const half = (spec.mouth / 2) * face - t.spec.ballRadius * 0.8;
  return half <= 0 ? 0 : Math.atan2(half, Math.max(d, 0.05));
}

function line(
  t: Table,
  cue: Pt,
  balls: readonly Ball[],
  first: Ball,
  goal: Pt,
  objectMargin: number,
): Omit<Pot, 'ball' | 'pocket' | 'bank' | 'toPocket'> | undefined {
  const R = t.spec.ballRadius;
  const d = dist(first, goal);
  const dir = { x: (goal.x - first.x) / d, y: (goal.y - first.y) / d };
  const ghost = { x: first.x - dir.x * 2 * R, y: first.y - dir.y * 2 * R };
  if (Math.abs(ghost.x) > t.halfL - R * 0.98 || Math.abs(ghost.y) > t.halfW - R * 0.98) {
    return undefined;
  }
  const toBall = dist(cue, ghost);
  const cut = toBall < 1e-6 ? 1 : ((ghost.x - cue.x) * dir.x + (ghost.y - cue.y) * dir.y) / toBall;
  if (cut < 0.2 || !clear(cue, ghost, balls, [0, first.id], R)) return undefined;
  const margin = (objectMargin * 2 * R * cut) / Math.max(toBall, 2 * R);
  return { first, dir, ghost, margin, cut, toBall };
}

/** Direct pots of the target balls. */
export function directPots(
  t: Table,
  balls: readonly Ball[],
  cue: Pt,
  targets: readonly number[],
): Pot[] {
  const out: Pot[] = [];
  for (const b of balls) {
    if (b.state !== 'on' || !targets.includes(b.id)) continue;
    for (const p of t.pockets) {
      const m = pocketMargin(t, b, p);
      if (!m) continue;
      const goal = mouth(p);
      if (!clear(b, goal, balls, [0, b.id], t.spec.ballRadius)) continue;
      const l = line(t, cue, balls, b, goal, m);
      if (l) out.push({ ...l, ball: b, pocket: p.id, toPocket: dist(b, goal), bank: false });
    }
  }
  return out;
}

/** One ball knocks another one in. */
export function combinations(
  t: Table,
  balls: readonly Ball[],
  cue: Pt,
  first: readonly number[],
  second: readonly number[],
): Pot[] {
  const R = t.spec.ballRadius;
  const out: Pot[] = [];
  for (const b of balls) {
    if (b.state !== 'on' || !second.includes(b.id)) continue;
    for (const p of t.pockets) {
      const m = pocketMargin(t, b, p);
      const goal = mouth(p);
      if (!m || !clear(b, goal, balls, [0, b.id], R)) continue;
      const d = dist(b, goal);
      const spot = { x: b.x - ((goal.x - b.x) / d) * 2 * R, y: b.y - ((goal.y - b.y) / d) * 2 * R };
      for (const a of balls) {
        if (a.state !== 'on' || a.id === b.id || !first.includes(a.id)) continue;
        const gap = dist(a, spot);
        if (gap > 0.7 || gap < 1e-3 || !clear(a, spot, balls, [0, a.id, b.id], R)) continue;
        const cut = ((spot.x - a.x) * (goal.x - b.x) + (spot.y - a.y) * (goal.y - b.y)) / (gap * d);
        if (cut < 0.5) continue;
        const l = line(t, cue, balls, a, spot, (m * 2 * R * cut) / Math.max(gap, 2 * R));
        if (l) out.push({ ...l, ball: b, pocket: p.id, toPocket: gap + d, bank: false });
      }
    }
  }
  return out;
}

/** The ball reaches the pocket off one cushion. */
export function banks(
  t: Table,
  balls: readonly Ball[],
  cue: Pt,
  targets: readonly number[],
): Pot[] {
  const R = t.spec.ballRadius;
  const [X, Y] = [t.halfL - R, t.halfW - R];
  const out: Pot[] = [];
  for (const b of balls) {
    if (b.state !== 'on' || !targets.includes(b.id)) continue;
    for (const p of t.pockets) {
      const goal = mouth(p);
      for (const [axis, wall] of [
        ['x', X],
        ['x', -X],
        ['y', Y],
        ['y', -Y],
      ] as const) {
        const image = { ...goal, [axis]: 2 * wall - goal[axis] };
        const other = axis === 'x' ? 'y' : 'x';
        const k = (wall - b[axis]) / (image[axis] - b[axis]);
        if (!(k > 0.05 && k < 0.95)) continue;
        const at = { x: 0, y: 0, [axis]: wall, [other]: b[other] + (image[other] - b[other]) * k };
        if (Math.abs(at.x) > X || Math.abs(at.y) > Y) continue;
        if (axis === 'y' && Math.abs(at.x) < 0.09) continue;
        const m = pocketMargin(t, at, p);
        if (!m || !clear(b, at, balls, [0, b.id], R) || !clear(at, goal, balls, [0, b.id], R)) {
          continue;
        }
        const long = dist(b, at) + dist(at, goal);
        const l = line(t, cue, balls, b, at, (m * dist(at, goal)) / long / 2);
        if (l) out.push({ ...l, ball: b, pocket: p.id, toPocket: long, bank: true });
      }
    }
  }
  return out;
}

/** Aim directions that reach a target first after one to three cushions, shortest first. */
export function kicks(
  t: Table,
  balls: readonly Ball[],
  cue: Pt,
  targets: readonly number[],
  rays = 720,
): number[] {
  const R = t.spec.ballRadius;
  const live = balls.filter((b) => b.state === 'on' && b.id !== 0);
  const [X, Y] = [t.halfL - R, t.halfW - R];
  const found: { angle: number; length: number }[] = [];
  for (let i = 0; i < rays; i++) {
    const angle = (2 * Math.PI * i) / rays;
    let { x, y } = cue;
    let [dx, dy] = [Math.cos(angle), Math.sin(angle)];
    let length = 0;
    for (let bounce = 0; bounce <= 3; bounce++) {
      const tx = Math.abs(dx) < 1e-9 ? Infinity : (Math.sign(dx) * X - x) / dx;
      const ty = Math.abs(dy) < 1e-9 ? Infinity : (Math.sign(dy) * Y - y) / dy;
      const wall = Math.max(0, Math.min(tx, ty));
      let best = wall;
      let hit: Ball | undefined;
      for (const b of live) {
        const [px, py] = [b.x - x, b.y - y];
        const along = px * dx + py * dy;
        const off2 = px * px + py * py - along * along;
        if (along <= 0 || off2 >= 4 * R * R) continue;
        const d = along - Math.sqrt(4 * R * R - off2);
        if (d < best) [best, hit] = [d, b];
      }
      length += best;
      if (hit) {
        if (targets.includes(hit.id)) found.push({ angle, length: length * (1 + bounce) });
        break;
      }
      x += dx * wall;
      y += dy * wall;
      if (tx < ty) dx = -dx;
      else dy = -dy;
    }
  }
  return found.sort((a, b) => a.length - b.length).map((f) => f.angle);
}

/** Chance that a normally distributed aim error stays inside the margin. */
export function chance(margin: number, sigma: number): number {
  const x = margin / (sigma * Math.SQRT2);
  // Abramowitz and Stegun 7.1.27.
  const d = 1 + x * (0.278393 + x * (0.230389 + x * (0.000972 + x * 0.078108)));
  return 1 - 1 / d ** 4;
}
