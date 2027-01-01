import { BARS, type Side } from './config';
import type { Bar, SimState, SwingMode } from './types';

/*
 * The table in 153 bytes, for the network. Key changes that are still queued are not sent: each
 * end keeps its own.
 */

const BALL_FIELDS = [
  ['x', 1e-4],
  ['y', 1e-4],
  ['z', 1e-4],
  ['vx', 1e-3],
  ['vy', 1e-3],
  ['vz', 1e-3],
  ['wx', 0.1],
  ['wy', 0.1],
  ['wz', 0.1],
] as const;
const BAR_FIELDS = [
  ['s', 2e-5],
  ['v', 1e-3],
  ['a', 1e-4],
  ['w', 1e-2],
  ['target', 2e-5],
  ['held', 1e-3],
  ['timer', 1e-3],
] as const;

export const PACKED_BYTES = 7 + BALL_FIELDS.length * 2 + BARS.length * (BAR_FIELDS.length * 2 + 2);

const int16 = (v: number, unit: number): number =>
  Math.max(-32768, Math.min(32767, Math.round(v / unit) || 0));

export function packSim(s: SimState): Uint8Array {
  const out = new Uint8Array(PACKED_BYTES);
  const view = new DataView(out.buffer);
  view.setUint32(0, s.tick);
  view.setUint8(4, s.live ? 1 : 0);
  view.setInt8(5, s.protect);
  view.setUint8(6, s.ghost);
  let at = 7;
  const put = (v: number, unit: number): void => {
    view.setInt16(at, int16(v, unit));
    at += 2;
  };
  for (const [key, unit] of BALL_FIELDS) put(s.ball[key], unit);
  for (const bar of s.bars) {
    // A key held for longer than this counts the same.
    for (const [key, unit] of BAR_FIELDS) put(Math.min(bar[key], 30), unit);
    view.setUint8(at++, Math.round(bar.power * 255));
    const keys = Number(bar.up) | (Number(bar.down) << 1) | (Number(bar.shoot) << 2);
    view.setUint8(at++, keys | (Number(bar.fine) << 3) | (bar.mode << 4) | (Number(bar.tilt) << 7));
  }
  return out;
}

/** Undefined if this is not a packed table. */
export function unpackSim(bytes: Uint8Array): SimState | undefined {
  if (bytes.byteLength !== PACKED_BYTES) return undefined;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let at = 7;
  const take = (unit: number): number => {
    const v = view.getInt16(at) * unit;
    at += 2;
    return v;
  };
  const ball = Object.fromEntries(BALL_FIELDS.map(([k, u]) => [k, take(u)])) as unknown;
  const bars = BARS.map(() => {
    const values = Object.fromEntries(BAR_FIELDS.map(([k, u]) => [k, take(u)]));
    const power = view.getUint8(at++) / 255;
    const bits = view.getUint8(at++);
    return {
      ...values,
      power,
      up: !!(bits & 1),
      down: !!(bits & 2),
      shoot: !!(bits & 4),
      fine: !!(bits & 8),
      mode: Math.min(5, (bits >> 4) & 7) as SwingMode,
      tilt: !!(bits & 128),
    } as Bar;
  });
  const protect = view.getInt8(5);
  return {
    tick: view.getUint32(0),
    live: view.getUint8(4) === 1,
    protect: protect === 0 || protect === 1 ? (protect as Side) : -1,
    ghost: view.getUint8(6),
    ball: ball as SimState['ball'],
    bars,
    queue: [],
  };
}
