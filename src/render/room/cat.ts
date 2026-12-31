import { SphereGeometry, type Color } from 'three';
import type { Batch, Look } from './batch';

type V = readonly [number, number, number];
/** Rounded limb from one point to another. */
type Limb = readonly [from: V, to: V, r: number];

// Lying on its side in a ring. x is the length of the cat, z its width; the head is at -x.
const LIMBS: readonly Limb[] = [
  [[-0.05, 0.07, -0.055], [0.06, 0.075, -0.06], 0.075],
  [[0.06, 0.075, -0.05], [0.1, 0.068, 0.03], 0.078],
  [[0.08, 0.055, 0.06], [0.0, 0.04, 0.095], 0.045],
  [[-0.06, 0.07, -0.05], [-0.115, 0.06, 0.0], 0.062],
  [[-0.1, 0.035, 0.05], [-0.02, 0.03, 0.1], 0.028],
  [[0.0, 0.05, 0.0], [0.03, 0.05, 0.02], 0.055],
  [[-0.125, 0.078, 0.055], [-0.115, 0.082, 0.045], 0.053],
  [[-0.15, 0.062, 0.088], [-0.14, 0.066, 0.078], 0.026],
];

function distance(x: number, y: number, z: number): number {
  let sum = 0;
  for (const [a, b, r] of LIMBS) {
    const [dx, dy, dz] = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const [px, py, pz] = [x - a[0], y - a[1], z - a[2]];
    const t = Math.min(
      1,
      Math.max(0, (px * dx + py * dy + pz * dz) / (dx * dx + dy * dy + dz * dz)),
    );
    const d = Math.hypot(px - dx * t, py - dy * t, pz - dz * t) - r;
    sum += Math.exp(-d * 110);
  }
  return -Math.log(sum) / 110;
}

const fur = (x: number, y: number, z: number, c: Color): void => {
  // Dark bands over the back, a pale chest, paws and nose.
  const around = Math.atan2(x - 0.02, -z);
  const band = Math.sin(around * 11 + Math.sin(y * 60) * 0.7);
  const back = Math.min(1, Math.max(0, (y - 0.045) * 22));
  const head = x < -0.085 && z > 0.01;
  if (head) c.multiplyScalar(0.82 + 0.25 * Math.sin(z * 190) * back);
  else c.multiplyScalar(1 - 0.5 * back * Math.max(0, band));
  if (z > 0.075 || y < 0.03) c.lerp(c.clone().setRGB(0.92, 0.84, 0.74), 0.75);
};
const FUR: Look = { colour: '#b9a392', gloss: 0.02, wrap: 0.6, paint: fur };

/** Its body as one smooth shape, seen from the point in its middle. */
export function addCat(b: Batch): void {
  const g = new SphereGeometry(1, 64, 40);
  const p = g.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)];
    let t = 0.3;
    for (let k = 0; k < 14; k++) t -= distance(x * t, 0.055 + y * t, z * t) * 0.85;
    p.setXYZ(i, x * t, Math.max(0.002, 0.055 + y * t), z * t);
  }
  g.computeVertexNormals();
  b.add('cat', g, FUR);
  const ear = (x: number, z: number, turn: number): void => {
    b.lathe(
      'cat',
      [
        [0.02, -0.012],
        [0.016, 0.012],
        [0.007, 0.034],
        [0, 0.041],
      ],
      { ...FUR, colour: '#8f7a6c' },
      x,
      0.122,
      z,
      6,
    );
    b.add(
      'cat',
      new SphereGeometry(0.009, 6, 5).scale(1, 1.6, 0.5),
      { colour: '#d99a8c' },
      x - 0.007,
      0.134,
      z + 0.012,
      [0, turn, 0],
    );
  };
  ear(-0.095, 0.052, -0.5);
  ear(-0.142, 0.03, -0.9);
  b.ball('cat', 0.0055, { colour: '#c9766a', gloss: 0.4 }, -0.165, 0.068, 0.106);
  // Closed eyes.
  for (const [x, z] of [
    [-0.132, 0.106],
    [-0.172, 0.076],
  ] as const) {
    b.tube(
      'cat',
      [
        [x - 0.008, 0.086, z - 0.002],
        [x, 0.081, z + 0.002],
        [x + 0.009, 0.086, z],
      ],
      0.0022,
      { colour: '#2a1c18' },
      6,
    );
  }
}

export function addTail(b: Batch): void {
  const curl = Array.from({ length: 10 }, (_, i) => {
    const a = 0.25 + i * 0.27;
    return [0.02 + Math.cos(a) * 0.165, 0.03 + i * 0.0008, 0.01 + Math.sin(a) * 0.15] as const;
  });
  b.tube(
    'cat',
    curl,
    0.021,
    {
      ...FUR,
      paint: (x, _y, z, c) => c.multiplyScalar(0.75 + 0.35 * Math.sin(Math.atan2(z, x) * 16)),
    },
    28,
  );
  const [x, y, z] = curl[9]!;
  b.ball('cat', 0.022, { ...FUR, colour: '#e8dccb', paint: () => undefined }, x, y, z);
}
