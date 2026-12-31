import { ballGap, cushionGap, isFrozen, pieceAt, pieceGap } from '../physics/geometry';
import type { Table } from '../physics/table';
import type { Ball, Shot, SimResult } from '../physics/types';
import type { Foul } from './types';

/** The facts of a shot that the referees judge. */
export interface ShotReport {
  /** Object balls the cue ball touched at its first contact (more than one only in a tie). */
  first: number[];
  pocketed: { ball: number; pocket: number }[];
  off: number[];
  cuePocketed: boolean;
  cueOff: boolean;
  /** Object balls driven to a rail. */
  railed: number[];
  /** Any ball reached a rail after the first contact. */
  railAfterContact: boolean;
  /** The cue ball reached the head string before its first contact. */
  crossedHeadString: boolean;
  doubleHit: boolean;
  /** The ball a double hit is played into. */
  doubleHitOn?: number;
  /** Balls the cue ball touched before the shot. */
  touching: number[];
  jumped: boolean;
}

export const headString = (t: Table): number => -t.halfL / 2;

const DOUBLE_HIT_GAP = 0.005;

/** Close to a ball, playing into it fuller than half-ball, with a flat cue. */
export const isDoubleHit = (table: Table, balls: readonly Ball[], shot: Shot): boolean =>
  doubleHitBall(table, balls, shot) !== undefined;

function doubleHitBall(table: Table, balls: readonly Ball[], shot: Shot): number | undefined {
  const cue = balls.find((b) => b.id === 0 && b.state === 'on');
  if (!cue || shot.elevation >= Math.PI / 4) return undefined;
  const R = table.spec.ballRadius;
  const [dx, dy] = [Math.cos(shot.angle), Math.sin(shot.angle)];
  return balls.find((b) => {
    if (b === cue || b.state !== 'on') return false;
    const [px, py] = [b.x - cue.x, b.y - cue.y];
    const gap = Math.hypot(px, py) - 2 * R;
    if (isFrozen(gap) || gap >= DOUBLE_HIT_GAP) return false;
    return px * dx + py * dy > 0 && Math.abs(px * dy - py * dx) < R;
  })?.id;
}

export function touchingBalls(table: Table, balls: readonly Ball[]): number[] {
  const cue = balls.find((b) => b.id === 0 && b.state === 'on');
  if (!cue) return [];
  return balls
    .filter((b) => b.id > 0 && b.state === 'on' && isFrozen(ballGap(table, cue, b)))
    .map((b) => b.id);
}

/** Whether the cue ball passed over an object ball in a way that counts as a jump shot. */
function isJumpShot(
  table: Table,
  before: readonly Ball[],
  sim: SimResult,
  touching: number[],
): boolean {
  const reach = 2 * table.spec.ballRadius - 2e-4;
  const c = before.findIndex((b) => b.id === 0);
  const cueEvents = sim.events.filter(
    (e) => (e.type === 'ball' && (e.a === 0 || e.b === 0)) || (e.type === 'cushion' && e.a === 0),
  );
  const hit = cueEvents.find((e) => e.type === 'ball');
  const t0 = hit?.t ?? Infinity;
  const first = hit?.type === 'ball' ? hit.a || hit.b : undefined;
  const over = (data: Float64Array, i: number): boolean =>
    data[c * 6 + 2]! > 1e-3 &&
    Math.hypot(data[c * 6]! - data[i * 6]!, data[c * 6 + 1]! - data[i * 6 + 1]!) < reach;

  // Over a ball before the first contact, other than coming down onto the ball it hits.
  const early = sim.frames.some(
    (f) =>
      f.t < t0 &&
      before.some((b, i) => b.id > 0 && b.id !== first && b.state === 'on' && over(f.data, i)),
  );
  if (early) return true;
  if (first === undefined) return false;

  // Hitting a ball and landing on its far side, before touching anything else.
  const i = before.findIndex((b) => b.id === first);
  const start = before[c]!;
  const next = cueEvents.find(
    (e) => e.t > t0 && (e.type === 'cushion' || (e.type === 'ball' && (e.a || e.b) !== first)),
  );
  const approach = { x: hit!.x - start.x, y: hit!.y - start.y };
  const until = touching.includes(first) ? Infinity : (next?.t ?? Infinity);
  let passed = false;
  for (const f of sim.frames) {
    if (f.t < t0 - 0.02 || f.t > until) continue;
    if (over(f.data, i)) passed = true;
    if (passed && f.t >= t0 && f.data[c * 6 + 2]! <= 1e-3) {
      const dx = f.data[c * 6]! - f.data[i * 6]!;
      const dy = f.data[c * 6 + 1]! - f.data[i * 6 + 1]!;
      return dx * approach.x + dy * approach.y > 0;
    }
  }
  return false;
}

export function reportShot(
  table: Table,
  before: readonly Ball[],
  shot: Shot,
  sim: SimResult,
): ShotReport {
  const hits = sim.events.filter((e) => e.type === 'ball' && (e.a === 0 || e.b === 0));
  const t0 = hits[0]?.t ?? Infinity;
  const first = new Set<number>();
  for (const e of hits) if (e.type === 'ball' && e.t - t0 < 1e-9) first.add(e.a || e.b);

  // A ball that starts frozen to a rail must leave that rail before it counts as driven to it.
  const frozen = new Map<number, Set<number>>();
  before.forEach((b, i) => {
    if (b.state !== 'on' || !isFrozen(cushionGap(table, b))) return;
    const pieces = table.pieces.map((_, k) => k).filter((k) => isFrozen(pieceGap(table, b, k)));
    frozen.set(i, new Set(pieces));
  });
  const leftAt = (i: number, piece: number): number => {
    const f = sim.frames.find(
      ({ data }) => pieceGap(table, { x: data[i * 6]!, y: data[i * 6 + 1]! }, piece) > 5e-4,
    );
    return f?.t ?? Infinity;
  };

  const railed = new Set<number>();
  let railAfterContact = false;
  for (const e of sim.events) {
    if (e.type !== 'cushion') continue;
    const i = before.findIndex((b) => b.id === e.a);
    const piece = pieceAt(table, e);
    if (frozen.get(i)?.has(piece) && e.t < leftAt(i, piece)) continue;
    if (e.a !== 0) railed.add(e.a);
    if (e.t >= t0) railAfterContact = true;
  }

  const c = before.findIndex((b) => b.id === 0);
  const cue = sim.balls[c]!;
  const hitTwice = doubleHitBall(table, before, shot);
  const touching = touchingBalls(table, before);
  return {
    first: [...first],
    pocketed: sim.events.flatMap((e) =>
      e.type === 'pocket' && e.a !== 0 ? [{ ball: e.a, pocket: e.pocket }] : [],
    ),
    off: sim.events.flatMap((e) => (e.type === 'off' && e.a !== 0 ? [e.a] : [])),
    cuePocketed: cue.state === 'pocketed',
    cueOff: cue.state === 'off',
    railed: [...railed],
    railAfterContact,
    crossedHeadString: sim.frames.some(
      (f) => f.t <= t0 && f.data[c * 6]! >= headString(table) - 1e-9,
    ),
    doubleHit: hitTwice !== undefined,
    ...(hitTwice === undefined ? {} : { doubleHitOn: hitTwice }),
    touching,
    jumped: isJumpShot(table, before, sim, touching),
  };
}

const list = (ids: number[]): string =>
  ids.length < 2 ? `${ids[0]}` : `${ids.slice(0, -1).join(', ')} and ${ids[ids.length - 1]}`;

/** Fouls that are the same in every pool game. */
export function commonFouls(r: ShotReport): Foul[] {
  const out: Foul[] = [];
  if (r.cuePocketed) out.push({ rule: 'scratch', text: 'The cue ball was pocketed.' });
  if (r.cueOff) out.push({ rule: 'scratch', text: 'The cue ball left the table.' });
  if (r.off.length) {
    const s = r.off.length > 1 ? 's' : '';
    out.push({ rule: 'off-table', text: `Ball${s} ${list(r.off)} left the table.` });
  }
  if (r.doubleHit) {
    out.push({
      rule: 'double-hit',
      text: 'Double hit: the cue ball was too close to play straight into that ball.',
    });
  }
  return out;
}

/** Contact and rail requirements. `legal` lists the balls that may be hit first. */
export function contactFouls(r: ShotReport, legal: readonly number[], target: string): Foul[] {
  if (r.first.length === 0) return [{ rule: 'wrong-ball', text: 'The cue ball hit nothing.' }];
  // In a tie the legal ball is taken to have been hit first.
  if (!r.first.some((id) => legal.includes(id))) {
    return [
      { rule: 'wrong-ball', text: `The ${r.first[0]} was hit first; it had to be ${target}.` },
    ];
  }
  // A ball that is pocketed or leaves the table counts as driven to a rail.
  const left = r.pocketed.length > 0 || r.off.length > 0 || r.cuePocketed || r.cueOff;
  if (!left && !r.railAfterContact) {
    return [{ rule: 'no-rail', text: 'No ball reached a rail after the contact.' }];
  }
  return [];
}

/** Placement and direction when the cue ball was in hand behind the head string. */
export function kitchenFouls(table: Table, before: readonly Ball[], r: ShotReport): Foul[] {
  const head = headString(table);
  const cue = before.find((b) => b.id === 0)!;
  if (cue.x >= head) {
    return [{ rule: 'placement', text: 'The cue ball was not behind the head string.' }];
  }
  if (r.crossedHeadString) return [];
  const beyond = r.first.some((id) => before.find((b) => b.id === id)!.x >= head);
  if (beyond) return [];
  return [
    {
      rule: 'head-string',
      text: 'The cue ball had to cross the head string before hitting that ball.',
    },
  ];
}
