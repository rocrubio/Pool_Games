import {
  BufferGeometry,
  Color,
  Float32BufferAttribute,
  Matrix4,
  SphereGeometry,
  Vector3,
} from 'three';
import { grid, merge } from '../parts/mesh';
import { HandField, skin, type Skin, type Stick } from './sdf';

export type V = readonly [number, number, number];

/** A finger: where it starts, where it ends, and which way its back faces. Millimetres. */
export interface Finger {
  root: V;
  tip: V;
  back: V;
}

/** Index, middle, ring and little finger, the thumb, and the arm they hang on. */
export interface HandPlan {
  wrist: V;
  /** From the wrist towards the elbow. */
  arm: V;
  /** Across the wrist, from the little finger to the thumb. */
  across: V;
  fingers: readonly [Finger, Finger, Finger, Finger];
  thumb: { root: V; knuckle: V; joint: V; tip: V; back: V };
}

const LENGTHS = [
  [43, 26, 19],
  [48, 30, 20],
  [44, 28, 20],
  [35, 21, 18],
] as const;
/** Radius at the root, the two joints and the tip. */
const GIRTH = [
  [10.2, 8.9, 7.8, 7.0],
  [10.4, 9.2, 8.0, 7.1],
  [9.9, 8.6, 7.5, 6.8],
  [8.9, 7.5, 6.6, 6.0],
] as const;

const vec = (v: V) => new Vector3(...v);

/** Bends a three-part finger so that it reaches from `root` to `tip`. */
function bend(f: Finger, [a, b, c]: readonly [number, number, number]): Vector3[] {
  const root = vec(f.root);
  const line = vec(f.tip).sub(root);
  const want = Math.min(line.length(), (a + b + c) * 0.995);
  const chain = (k: number) => {
    const [p, q] = [k, k * 1.62];
    const x1 = a;
    const x2 = x1 + b * Math.cos(p);
    const y2 = -b * Math.sin(p);
    return { x1, x2, y2, x3: x2 + c * Math.cos(q), y3: y2 - c * Math.sin(q) };
  };
  let [lo, hi] = [0, 1.9];
  for (let i = 0; i < 24; i++) {
    const k = (lo + hi) / 2;
    const { x3, y3 } = chain(k);
    if (Math.hypot(x3, y3) > want) lo = k;
    else hi = k;
  }
  const { x1, x2, y2, x3, y3 } = chain(lo);
  const forward = line.normalize();
  const back = vec(f.back);
  back.addScaledVector(forward, -back.dot(forward)).normalize();
  const tilt = Math.atan2(y3, x3);
  const place = (x: number, y: number) => {
    const u = x * Math.cos(tilt) + y * Math.sin(tilt);
    const v = -x * Math.sin(tilt) + y * Math.cos(tilt);
    return root.clone().addScaledVector(forward, u).addScaledVector(back, v);
  };
  return [root, place(x1, 0), place(x2, y2), place(x3, y3)];
}

const NAIL = new Color('#dda189');

/** A short nail that follows the end of a finger. */
function nail(from: Vector3, tip: Vector3, back: Vector3, r: number): BufferGeometry {
  const along = tip.clone().sub(from).normalize();
  const up = back.clone().addScaledVector(along, -back.dot(along)).normalize();
  const side = new Vector3().crossVectors(up, along);
  const g = new SphereGeometry(1, 12, 8);
  const at = tip
    .clone()
    .addScaledVector(up, r * 0.66)
    .addScaledVector(along, r * 0.12);
  const lean = up.clone().addScaledVector(along, 0.16).normalize();
  const m = new Matrix4().makeBasis(
    side.multiplyScalar(r * 0.76),
    lean.multiplyScalar(r * 0.4),
    along
      .clone()
      .addScaledVector(up, -0.16)
      .normalize()
      .multiplyScalar(r * 0.92),
  );
  g.applyMatrix4(m.setPosition(at));
  const n = g.getAttribute('position').count;
  const col = Array.from({ length: n }, () => [NAIL.r, NAIL.g, NAIL.b]).flat();
  g.setAttribute('color', new Float32BufferAttribute(col, 3));
  return g;
}

/** Rolled shirt sleeve: a thick cuff, then cloth with soft folds up to the elbow. */
function sleeve(wrist: Vector3, arm: Vector3, across: Vector3): BufferGeometry {
  const up = new Vector3().crossVectors(across, arm).normalize();
  const rows: [number, number, number][] = [
    [88, 26, 0.12],
    [85, 35, 0.35],
    [86, 39.5, 0.8],
    [91, 41, 1.1],
    [104, 41.5, 1],
    [118, 42, 1],
    [122, 41, 0.8],
    [123, 38, 0.4],
    [128, 38.5, 0.65],
    [140, 40.5, 0.9],
    [160, 42, 0.95],
    [182, 43.5, 0.95],
    [206, 45, 0.95],
    [232, 47, 0.95],
    [262, 49, 0.9],
    [300, 51, 0.85],
    [345, 54, 0.8],
    [400, 57, 0.7],
    [470, 60, 0.6],
  ];
  const n = 28;
  const fold = (d: number, a: number) =>
    d < 126
      ? 0.6 * Math.sin(a * 3 + d)
      : 1.6 * Math.sin(d / 9 + 2 * Math.sin(a + 1)) + Math.sin(a * 2 + d / 23);
  return grid(
    rows.map(([d, r]) =>
      Array.from({ length: n + 1 }, (_, i) => {
        const a = (i / n) * Math.PI * 2;
        const q = r + fold(d, (i % n) * ((Math.PI * 2) / n));
        return wrist
          .clone()
          .addScaledVector(arm, d)
          .addScaledVector(across, Math.cos(a) * q * 1.06)
          .addScaledVector(up, Math.sin(a) * q * 0.96);
      }),
    ),
    { closed: true, colour: '#1f1a2b', shade: (r) => rows[r]![2] },
  );
}

const SKIN = new Color('#cb8761');
const FLUSH = new Color('#b3553a');
const DEEP = new Color('#6e2a1a');

function tone({ geometry: g, open }: Skin, warm: readonly Vector3[]): void {
  const pos = g.getAttribute('position');
  const out: number[] = [];
  const c = new Color();
  for (let i = 0; i < pos.count; i++) {
    const [x, y, z] = [pos.getX(i), pos.getY(i), pos.getZ(i)];
    let near = 0;
    for (const w of warm) {
      const q = (x - w.x) ** 2 + (y - w.y) ** 2 + (z - w.z) ** 2;
      near = Math.max(near, Math.exp(-q / 170));
    }
    const patch =
      0.5 + 0.5 * Math.sin(x * 0.11 + Math.sin(z * 0.13) * 2) * Math.sin(z * 0.09 + y * 0.1);
    c.copy(SKIN).lerp(FLUSH, Math.min(0.75, near * 0.62 + patch * 0.12));
    const dark = 1 - open[i]!;
    c.lerp(DEEP, Math.min(0.9, dark * 1.15));
    out.push(c.r, c.g, c.b);
  }
  g.setAttribute('color', new Float32BufferAttribute(out, 3));
}

/** One hand with its forearm, in metres. */
export function buildHand(p: HandPlan): BufferGeometry {
  const wrist = vec(p.wrist);
  const arm = vec(p.arm).normalize();
  const across = vec(p.across);
  across.addScaledVector(arm, -across.dot(arm)).normalize();
  const chains = p.fingers.map((f, i) => bend(f, LENGTHS[i]!));
  const fingers: Stick[][] = chains.map((c, i) => {
    const r = GIRTH[i]!;
    return [0, 1, 2].map((k) => ({ a: c[k]!, b: c[k + 1]!, ra: r[k]!, rb: r[k + 1]! }));
  });
  const { thumb } = p;
  const [t0, t1, t2, t3] = [thumb.root, thumb.knuckle, thumb.joint, thumb.tip].map(vec) as [
    Vector3,
    Vector3,
    Vector3,
    Vector3,
  ];
  fingers.push([
    { a: t1, b: t2, ra: 10.8, rb: 9.6 },
    { a: t2, b: t3, ra: 9.8, rb: 8.1 },
  ]);

  const toThumb = wrist.clone().addScaledVector(across, 9.5);
  const toLittle = wrist.clone().addScaledVector(across, -9.5);
  const elbow = (o: Vector3) => o.clone().addScaledVector(arm, 150);
  const knuckles = chains.map((c) => c[0]!);
  const spread = [toThumb, wrist, wrist, toLittle];
  const body: Stick[] = [
    { a: toThumb, b: elbow(toThumb), ra: 17, rb: 22.5 },
    { a: toLittle, b: elbow(toLittle), ra: 16.5, rb: 22.5 },
    ...knuckles.map((k, i) => ({
      a: spread[i]!,
      b: k,
      ra: [15, 16, 15, 15][i]!,
      rb: GIRTH[i]![0] + 0.6,
    })),
    { a: knuckles[0]!, b: knuckles[1]!, ra: 9.5, rb: 9.5 },
    { a: knuckles[1]!, b: knuckles[2]!, ra: 9.5, rb: 9 },
    { a: knuckles[2]!, b: knuckles[3]!, ra: 9, rb: 8.5 },
    { a: t0, b: t1, ra: 15.5, rb: 11.5 },
    // The web between the thumb and the first finger.
    { a: t1.clone().lerp(t0, 0.35), b: knuckles[0]!.clone().lerp(wrist, 0.3), ra: 7.5, rb: 8 },
  ];
  const field = new HandField(body, fingers);

  const low = new Vector3(Infinity, Infinity, Infinity);
  const high = low.clone().negate();
  const stop = wrist.clone().addScaledVector(arm, 84);
  for (const v of [...chains.flat(), t0, t1, t2, t3, wrist, stop]) {
    low.min(v);
    high.max(v);
  }
  low.subScalar(30);
  high.addScalar(30);
  // The arm goes on under the sleeve, where it is cut off flat.
  const made = skin(field, { from: wrist, dir: arm, far: 96 }, low, high, 2.8);
  const g = made.geometry;
  const warm = [...chains.flatMap((c) => [c[0]!, c[1]!, c[2]!, c[3]!]), t2, t3];
  tone(made, warm);
  const n = g.getAttribute('position').count;
  g.setAttribute('uv', new Float32BufferAttribute(new Float32Array(n * 2), 2));
  const nails = chains.map((c, i) => {
    const f = p.fingers[i]!;
    const side = vec(f.tip).sub(c[0]!).cross(vec(f.back));
    const back = side.cross(c[3]!.clone().sub(c[2]!)).normalize();
    return nail(c[2]!, c[3]!, back, GIRTH[i]![3]);
  });
  nails.push(nail(t2, t3, vec(thumb.back), 8.1));
  return merge([g, ...nails, sleeve(wrist, arm, across)]).scale(0.001, 0.001, 0.001);
}
