import { SOLVER } from './config';
import { dcos, dsin } from './dmath';
import { strike } from './strike';
import { simulate } from './sim';
import type { Pt, Table } from './table';
import type { Ball, Shot } from './types';

export interface AimRay {
  from: Pt;
  /** Cue-ball centre at first contact. */
  ghost: Pt;
  target?: number;
  objectDir?: Pt;
  cueDir?: Pt;
}

/** Straight line to the first ball or cushion (help levels 2 and 3). */
export function aimRay(table: Table, balls: readonly Ball[], angle: number): AimRay | undefined {
  const cue = balls.find((b) => b.id === 0 && b.state === 'on');
  if (!cue) return undefined;
  const R = table.spec.ballRadius;
  const dx = dcos(angle);
  const dy = dsin(angle);
  let best = table.spec.length * 2;
  let target: Ball | undefined;

  const circle = (x: number, y: number, r: number): number => {
    const px = x - cue.x;
    const py = y - cue.y;
    const along = px * dx + py * dy;
    if (along <= 0) return Infinity;
    const off2 = px * px + py * py - along * along;
    return off2 >= r * r ? Infinity : Math.max(0, along - Math.sqrt(r * r - off2));
  };

  for (const b of balls) {
    if (b === cue || b.state !== 'on') continue;
    const t = circle(b.x, b.y, 2 * R);
    if (t < best) {
      best = t;
      target = b;
    }
  }
  for (const s of table.segments) {
    const vn = dx * s.nx + dy * s.ny;
    if (vn >= 0) continue;
    const t = ((cue.x - s.ax) * s.nx + (cue.y - s.ay) * s.ny - R) / -vn;
    const along = (cue.x + dx * t - s.ax) * s.dx + (cue.y + dy * t - s.ay) * s.dy;
    if (t > -SOLVER.contactEps && t < best && along >= 0 && along <= s.len) {
      best = Math.max(0, t);
      target = undefined;
    }
  }
  for (const a of table.arcs) {
    const t = circle(a.x, a.y, a.r + R);
    if (t < best) {
      best = t;
      target = undefined;
    }
  }
  for (const p of table.pockets) {
    const t = circle(p.x, p.y, p.r);
    if (t < best) {
      best = t;
      target = undefined;
    }
  }

  const ghost = { x: cue.x + dx * best, y: cue.y + dy * best };
  const ray: AimRay = { from: { x: cue.x, y: cue.y }, ghost };
  if (!target) return ray;
  const nx = (target.x - ghost.x) / (2 * R);
  const ny = (target.y - ghost.y) / (2 * R);
  const vn = dx * nx + dy * ny;
  const tx = dx - vn * nx;
  const ty = dy - vn * ny;
  const tl = Math.sqrt(tx * tx + ty * ty);
  ray.target = target.id;
  ray.objectDir = { x: nx, y: ny };
  if (tl > 0.02) ray.cueDir = { x: tx / tl, y: ty / tl };
  return ray;
}

export interface PredictedPath {
  ball: number;
  /** Flat x, y list. */
  points: number[];
  pocket?: number;
}

/** Help levels 4 (`near`) and 5 (`full`): the real shot, without miscue. */
export function predictPaths(
  table: Table,
  balls: readonly Ball[],
  shot: Shot,
  mode: 'near' | 'full',
): PredictedPath[] {
  const next = balls.map((b) => ({ ...b }));
  const cue = next.find((b) => b.id === 0 && b.state === 'on');
  if (!cue || shot.power <= 0) return [];
  strike(cue, shot, table.spec);
  const sim = simulate(table, next);

  let shown: number[] | undefined;
  if (mode === 'near') {
    const first = sim.events.find((e) => e.type === 'ball' && (e.a === 0 || e.b === 0));
    shown = [0];
    if (first?.type === 'ball') shown.push(first.a === 0 ? first.b : first.a);
  }

  const paths: PredictedPath[] = [];
  next.forEach((b, i) => {
    if (b.state !== 'on' || (shown && !shown.includes(b.id))) return;
    let end = Infinity;
    const path: PredictedPath = { ball: b.id, points: [] };
    for (const e of sim.events) {
      if (e.type === 'ball' || e.a !== b.id) continue;
      if (e.type === 'cushion' && mode === 'near') {
        end = e.t;
        break;
      }
      if (e.type === 'pocket') path.pocket = e.pocket;
      if (e.type === 'pocket' || e.type === 'off') end = e.t;
    }
    let lx = NaN;
    let ly = NaN;
    for (const f of sim.frames) {
      if (f.t > end) break;
      const x = f.data[i * 6]!;
      const y = f.data[i * 6 + 1]!;
      if (Math.abs(x - lx) + Math.abs(y - ly) < 1e-4) continue;
      path.points.push(x, y);
      lx = x;
      ly = y;
    }
    if (path.points.length >= 4) paths.push(path);
  });
  return paths;
}
