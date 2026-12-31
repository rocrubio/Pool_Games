// Browsers may round Math.sin/cos differently. These use only IEEE-exact operations,
// so every machine gets the same shot from the same input.
const HALF_PI = Math.PI / 2;

function sinPoly(x: number): number {
  const s = x * x;
  let sum = 1;
  for (let k = 19; k >= 3; k -= 2) sum = 1 - (s / (k * (k - 1))) * sum;
  return x * sum;
}

export function dsin(angle: number): number {
  let x = angle % (2 * Math.PI);
  if (x > Math.PI) x -= 2 * Math.PI;
  else if (x < -Math.PI) x += 2 * Math.PI;
  if (x > HALF_PI) x = Math.PI - x;
  else if (x < -HALF_PI) x = -Math.PI - x;
  return sinPoly(x);
}

export const dcos = (angle: number): number => dsin(angle + HALF_PI);

/** e to the power -x, for x ≥ 0. */
export function dexpNeg(x: number): number {
  if (x > 40) return 0;
  const y = x / 256;
  let e = 1 / (1 + y * (1 + (y / 2) * (1 + (y / 3) * (1 + y / 4))));
  for (let i = 0; i < 8; i++) e *= e;
  return e;
}

export const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));

/** Seeded generator (mulberry32), values in [0, 1). */
export function createRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
