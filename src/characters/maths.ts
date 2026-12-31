export type V3 = [number, number, number];
/** Linear light, 0 to 1. */
export type Rgb = readonly [number, number, number];

export const clamp = (x: number, lo = 0, hi = 1): number => Math.min(hi, Math.max(lo, x));
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
export const smooth = (a: number, b: number, x: number): number => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
/** 1 at the centre, fading like a bell with half-width `w`. */
export const bell = (x: number, w: number): number => Math.exp(-(x * x) / (w * w));

export const add = (a: V3, b: V3, k = 1): V3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
export const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const scale = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];
export const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: V3, b: V3): V3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
export const length = (a: V3): number => Math.hypot(a[0], a[1], a[2]);
export const unit = (a: V3): V3 => scale(a, 1 / (length(a) || 1));
export const mixV = (a: V3, b: V3, t: number): V3 => [
  lerp(a[0], b[0], t),
  lerp(a[1], b[1], t),
  lerp(a[2], b[2], t),
];

const linear = (c: number): number =>
  c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);

/** "#rrggbb" to linear light. */
export function rgb(hex: string): Rgb {
  const n = parseInt(hex.slice(1), 16);
  return [linear((n >> 16) / 255), linear(((n >> 8) & 255) / 255), linear((n & 255) / 255)];
}
export const mix = (a: Rgb, b: Rgb, t: number): Rgb => [
  lerp(a[0], b[0], t),
  lerp(a[1], b[1], t),
  lerp(a[2], b[2], t),
];
export const dim = (a: Rgb, k: number): Rgb => [a[0] * k, a[1] * k, a[2] * k];

/** Repeatable noise in 0..1 for whole numbers. */
export function hash(n: number, seed = 0): number {
  let h = Math.imul(n | 0, 374761393) ^ Math.imul((seed | 0) + 101, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h = Math.imul(h ^ (h >>> 16), 2246822519);
  return ((h ^ (h >>> 14)) >>> 0) / 4294967296;
}

/** Smooth 3D noise, about -1 to 1. */
export function noise(x: number, y: number, z: number): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const zi = Math.floor(z);
  const fx = smooth(0, 1, x - xi);
  const fy = smooth(0, 1, y - yi);
  const fz = smooth(0, 1, z - zi);
  const at = (i: number, j: number, k: number): number =>
    hash((xi + i) * 7919 + (yi + j) * 104729 + (zi + k) * 1299709);
  const plane = (k: number): number =>
    lerp(lerp(at(0, 0, k), at(1, 0, k), fx), lerp(at(0, 1, k), at(1, 1, k), fx), fy);
  return lerp(plane(0), plane(1), fz) * 2 - 1;
}

/** From `b` to `c` as `f` goes from 0 to 1, bent so that it runs on smoothly to `a` and `d`. */
export function hermite(a: number, b: number, c: number, d: number, f: number): number {
  const m1 = (c - a) / 2;
  const m2 = (d - b) / 2;
  const s = c - b;
  return b + f * (m1 + f * (3 * s - 2 * m1 - m2 + f * (m1 + m2 - 2 * s)));
}

/** A smooth curve through all points, `t` from 0 to 1. */
export function curve(points: readonly V3[], t: number): V3 {
  const n = points.length - 1;
  const s = clamp(t) * n;
  const i = Math.min(n - 1, Math.floor(s));
  const f = s - i;
  const p1 = points[i]!;
  const p2 = points[i + 1]!;
  const p0 = points[i - 1] ?? add(p1, sub(p1, p2));
  const p3 = points[i + 2] ?? add(p2, sub(p2, p1));
  const axis = (a: number): number => hermite(p0[a]!, p1[a]!, p2[a]!, p3[a]!, f);
  return [axis(0), axis(1), axis(2)];
}

/** Smoothly joined minimum of two distances; `k` is the width of the join. */
export function smin(a: number, b: number, k: number): number {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - h * h * k * 0.25;
}
export const smax = (a: number, b: number, k: number): number => -smin(-a, -b, k);

/** Distance to an ellipsoid at the origin. Negative inside; close to exact near the surface. */
export function ellipsoid(
  x: number,
  y: number,
  z: number,
  rx: number,
  ry: number,
  rz: number,
): number {
  const k0 = Math.sqrt((x / rx) ** 2 + (y / ry) ** 2 + (z / rz) ** 2);
  const k1 = Math.sqrt((x / (rx * rx)) ** 2 + (y / (ry * ry)) ** 2 + (z / (rz * rz)) ** 2);
  return k1 < 1e-6 ? -Math.min(rx, ry, rz) : (k0 * (k0 - 1)) / k1;
}

/** Distance to a round stick from `a` to `b` whose radius goes from `ra` to `rb`. */
export function stick(p: V3, a: V3, b: V3, ra: number, rb = ra): number {
  const bx = b[0] - a[0];
  const by = b[1] - a[1];
  const bz = b[2] - a[2];
  const px = p[0] - a[0];
  const py = p[1] - a[1];
  const pz = p[2] - a[2];
  const h = clamp((px * bx + py * by + pz * bz) / (bx * bx + by * by + bz * bz || 1));
  const dx = px - bx * h;
  const dy = py - by * h;
  const dz = pz - bz * h;
  return Math.sqrt(dx * dx + dy * dy + dz * dz) - ra - (rb - ra) * h;
}

/** Where the elbow goes for a shoulder `s`, a wrist `w` and two bone lengths. */
export function elbow(s: V3, w: V3, l1: number, l2: number, towards: V3): V3 {
  const line = sub(w, s);
  const d = clamp(length(line), Math.abs(l1 - l2) + 1e-3, l1 + l2 - 1e-3);
  const dir = unit(line);
  const along = (l1 * l1 - l2 * l2 + d * d) / (2 * d);
  const out = Math.sqrt(Math.max(0, l1 * l1 - along * along));
  const side = unit(sub(towards, scale(dir, dot(towards, dir))));
  return add(add(s, dir, along), side, out);
}
