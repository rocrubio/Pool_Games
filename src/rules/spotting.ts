import type { Table } from '../physics/table';
import { makeBall, type Ball } from '../physics/types';
import { COLOUR_NAMES, snookerSpots } from './racks';

const TOUCH = 1e-9;
/** A spotted ball touches object balls in its way, but never the cue ball. */
const CUE_GAP = 0.001;

/**
 * Puts a ball on the foot spot, or as close to it as possible on the long string:
 * first towards the foot rail, then towards the head.
 */
export function spotBall(table: Table, balls: readonly Ball[], id: number): Ball[] {
  const R = table.spec.ballRadius;
  const foot = table.halfL / 2;
  const others = balls.filter((b) => b.id !== id && b.state === 'on');
  const blocks = others.flatMap((b) => {
    const reach = 2 * R + (b.id === 0 ? CUE_GAP : TOUCH);
    if (Math.abs(b.y) >= reach) return [];
    const half = Math.sqrt(reach * reach - b.y * b.y);
    return [{ from: b.x - half, to: b.x + half }];
  });
  const blocked = (x: number) => blocks.some((k) => x > k.from + 1e-12 && x < k.to - 1e-12);
  const end = table.halfL - R;
  const down = [foot, ...blocks.map((k) => k.to)].filter((x) => x >= foot && x <= end);
  const up = blocks.map((k) => k.from).filter((x) => x < foot && x >= -end);
  const x =
    down.sort((a, b) => a - b).find((v) => !blocked(v)) ??
    up.sort((a, b) => b - a).find((v) => !blocked(v)) ??
    foot;
  return balls.map((b) => (b.id === id ? makeBall(id, x, 0) : b));
}

/** Puts a snooker colour on its own spot, or where the rules send it when that is taken. */
export function spotColour(table: Table, balls: readonly Ball[], id: number): Ball[] {
  const R = table.spec.ballRadius;
  const others = balls.filter((b) => b.id !== id && b.state === 'on');
  const free = (p: { x: number; y: number }) =>
    others.every((b) => Math.hypot(b.x - p.x, b.y - p.y) > 2 * R + CUE_GAP / 2);
  const put = (p: { x: number; y: number }) =>
    balls.map((b) => (b.id === id ? makeBall(id, p.x, p.y) : b));

  const spots = snookerSpots();
  const own = spots[COLOUR_NAMES[id - 16]!];
  if (free(own)) return put(own);
  for (const name of [...COLOUR_NAMES].reverse()) if (free(spots[name])) return put(spots[name]);

  const step = 0.0005;
  const end = table.halfL - R;
  for (let x = own.x; x <= end; x += step) if (free({ x, y: own.y })) return put({ x, y: own.y });
  for (let x = own.x; x >= -end; x -= step) if (free({ x, y: 0 })) return put({ x, y: 0 });
  return put(own);
}

/** Spots several colours: the highest value goes first when spots are taken. */
export function spotColours(table: Table, balls: readonly Ball[], ids: number[]): Ball[] {
  return [...ids].sort((a, b) => b - a).reduce((all, id) => spotColour(table, all, id), [...balls]);
}
