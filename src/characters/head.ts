import {
  add,
  bell,
  clamp,
  dim,
  ellipsoid,
  lerp,
  mix,
  smax,
  smin,
  smooth,
  stick,
  unit,
  type Rgb,
  type V3,
} from './maths';
import { BONE } from './rig';
import { SKIN, type Look, type Sculptor, type Weights } from './sculpt';

/** A soft crease from `a` to `b` on the front of the face (x, y), mirrored. */
export interface Crease {
  a: readonly [number, number];
  b: readonly [number, number];
  width: number;
  /** Above zero cuts in, below zero swells out. */
  depth: number;
}

/**
 * Measurements of a face in head units: the origin sits between the ears, the skull is about
 * 1.1 wide each way, the chin is near y = -1.35.
 */
export interface Face {
  skull: V3;
  jaw: { r: V3; y: number; z: number };
  chin: { r: number; y: number; z: number; spread: number };
  cheek: { r: number; x: number; y: number; z: number };
  browRidge: number;
  nose: {
    top: number;
    tip: number;
    out: number;
    r: number;
    bridge: number;
    wing: number;
    /** Above zero makes a bump half-way down. */
    hook: number;
  };
  eye: {
    x: number;
    y: number;
    r: number;
    /** How far the ball sits behind the surface, in radii. */
    deep: number;
    /** Opening above and below the middle, in radians. */
    up: number;
    low: number;
    /** Outer corner higher (+) or lower (-). */
    tilt: number;
    iris: Rgb;
    irisSize: number;
    lash: number;
    shadow: Rgb;
  };
  mouth: {
    y: number;
    w: number;
    smile: number;
    skew: number;
    upper: number;
    lower: number;
    lip: Rgb;
  };
  ear: { r: number; y: number; z: number; out: number };
  creases: readonly Crease[];
  skin: { base: Rgb; blush: Rgb; blushAmount: number };
}

export interface Head {
  face: Face;
  /** Distance to the skin; negative inside. */
  distance: (p: V3) => number;
  /** The front surface at (x, y). */
  front: (x: number, y: number) => V3;
  normal: (p: V3) => V3;
  /** Distance from `HUB` to the skin in a direction. */
  reach: (dir: V3) => number;
  eye: readonly [V3, V3];
  mouthY: (x: number) => number;
  /** 1 between the lids, where the skin has to make way for the eye. */
  slit: (p: V3) => number;
  /** Angle from straight up, seen from `HUB`, of the line between the lips at an azimuth. */
  lipAngle: (azimuth: number) => number;
}

/** Every straight line from here meets the skin once. */
export const HUB: V3 = [0, 0.1, 0];

export function makeHead(face: Face): Head {
  const { skull, jaw, chin, cheek, nose, eye, mouth } = face;
  const base = (x: number, y: number, z: number): number => {
    const ax = Math.abs(x);
    let d = ellipsoid(x, y - 0.38, z + 0.1, skull[0], skull[1], skull[2]);
    d = smin(d, ellipsoid(x, y - jaw.y, z - jaw.z, jaw.r[0], jaw.r[1], jaw.r[2]), 0.55);
    const cx = Math.max(0, ax - chin.spread);
    d = smin(d, Math.hypot(cx, y - chin.y, z - chin.z) - chin.r, 0.35);
    d = smin(d, Math.hypot(ax - cheek.x, y - cheek.y, z - cheek.z) - cheek.r, 0.4);
    return smin(d, ellipsoid(x, y - mouth.y, z - 0.62, 0.5, 0.36, 0.5), 0.35);
  };
  const march = (f: (x: number, y: number, z: number) => number, x: number, y: number): number => {
    let z = 2.4;
    for (let i = 0; i < 40; i++) {
      const d = f(x, y, z);
      z -= d;
      if (d < 1e-4 || z < -0.5) break;
    }
    return z;
  };
  const plain = (x: number, y: number): number => march(base, x, y);

  const ez = plain(eye.x, eye.y) - eye.r * eye.deep;
  const browZ = plain(eye.x, eye.y + eye.r * 1.25);
  const tipZ = plain(0, nose.tip) + nose.out;
  const topZ = plain(0, nose.top);
  const nt: V3 = [0, nose.tip, tipZ - nose.r];
  const nb: V3 = [0, nose.top, topZ - nose.bridge * 0.75];
  const nm: V3 = [
    0,
    lerp(nose.tip, nose.top, 0.5),
    lerp(nt[2], nb[2], 0.5) + nose.hook + nose.r * 0.12,
  ];
  const wing: V3 = [nose.wing, nose.tip + 0.02, tipZ - nose.out * 0.72 - 0.02];
  const mouthY = (x: number): number =>
    mouth.y + mouth.smile * (x / mouth.w) ** 2 + (mouth.skew * x) / mouth.w;
  const lipZ = Array.from({ length: 9 }, (_, i) => plain((i / 8) * mouth.w * 1.1, mouth.y));
  const lipAt = (ax: number): number => {
    const s = clamp(ax / (mouth.w * 1.1)) * 8;
    const i = Math.min(7, Math.floor(s));
    return lerp(lipZ[i]!, lipZ[i + 1]!, s - i);
  };
  const creases = face.creases.map((c) => {
    const a: V3 = [c.a[0], c.a[1], 0];
    const b: V3 = [c.b[0], c.b[1], 0];
    return { a, b, width: c.width, depth: c.depth };
  });
  const flat: V3 = [0, 0, 0];

  const distance = (p: V3): number => {
    const x = p[0];
    const y = p[1];
    const z = p[2];
    let d = base(x, y, z);
    if (z < 0.1 || y > 1.3) return d;
    const ax = Math.abs(x);
    const q: V3 = [ax, y, z];
    if (face.browRidge > 0) {
      const ridge = ellipsoid(
        ax - eye.x * 0.95,
        y - eye.y - eye.r * 1.28,
        z - browZ + 0.12,
        eye.r * 1.35,
        0.15,
        0.12 + face.browRidge,
      );
      d = smin(d, ridge, 0.24);
    }
    // Skin drawn over the eyeball, just under the lids.
    const ball = Math.hypot(ax - eye.x, y - eye.y, z - ez);
    d = smin(d, ball - eye.r * 1.045, 0.15);
    d = smin(
      d,
      smin(
        stick(q, nb, nm, nose.bridge, lerp(nose.bridge, nose.r, 0.4)),
        stick(q, nm, nt, lerp(nose.bridge, nose.r, 0.4), nose.r),
        0.08,
      ),
      0.16,
    );
    d = smin(d, Math.hypot(ax - wing[0], y - wing[1], z - wing[2]) - nose.r * 0.62, 0.09);
    const hole = Math.hypot(
      (ax - wing[0] * 0.62) * 1,
      (y - nose.tip + nose.r * 0.92) * 1.5,
      z - tipZ + nose.r * 1.15,
    );
    d = smax(d, -(hole - nose.r * 0.32), 0.05);
    if (ax < mouth.w * 1.25 && Math.abs(y - mouth.y) < 0.4) {
      const t = Math.max(0, 1 - (ax / mouth.w) ** 2);
      const out = Math.max(0, ax - mouth.w * 0.97);
      const ym = mouthY(x);
      const lz = lipAt(ax);
      const ru = mouth.upper * (0.3 + 0.7 * Math.sqrt(t));
      const rl = mouth.lower * (0.25 + 0.75 * Math.sqrt(t));
      const up = Math.hypot(out, y - ym - ru * 0.9, z - lz + ru * 0.3) - ru;
      const low = Math.hypot(out, y - ym + rl * 0.86, z - lz + rl * 0.5) - rl;
      d = smin(d, Math.min(up, low), 0.07);
      d += 0.02 * bell(y - ym, 0.024) * smooth(mouth.w * 1.12, mouth.w * 0.85, ax);
      d += 0.022 * bell(Math.hypot(ax - mouth.w * 1.08, y - ym), 0.1);
    }
    for (const c of creases) {
      flat[0] = ax;
      flat[1] = y;
      const k = stick(flat, c.a, c.b, 0);
      if (k < c.width * 2.5) d += c.depth * bell(k, c.width);
    }
    return d;
  };

  const tiltCos = Math.cos(eye.tilt);
  const tiltSin = Math.sin(eye.tilt);
  const slit = (p: V3): number => {
    const dx = Math.abs(p[0]) - eye.x;
    const dy = p[1] - eye.y;
    const dz = p[2] - ez;
    if (Math.hypot(dx, dy, dz) > eye.r * 1.3 || dz < 0) return 0;
    const b = Math.atan2(dy * tiltCos - dx * tiltSin, dz);
    const across = Math.abs(dx * tiltCos + dy * tiltSin) / eye.r;
    const inside = Math.min(eye.up + 0.14 - b, b + eye.low + 0.14, (0.93 - across) * 1.6);
    return smooth(0, 0.12, inside);
  };

  const normal = (p: V3): V3 => {
    const e = 0.006;
    const a = distance([p[0] + e, p[1] - e, p[2] - e]);
    const b = distance([p[0] - e, p[1] - e, p[2] + e]);
    const c = distance([p[0] - e, p[1] + e, p[2] - e]);
    const d = distance([p[0] + e, p[1] + e, p[2] + e]);
    return unit([a - b - c + d, -a - b + c + d, -a + b - c + d]);
  };
  const reach = (dir: V3): number => {
    let r = 1.3;
    for (let i = 0; i < 12; i++) {
      const d = distance(add(HUB, dir, r));
      r -= d;
      if (Math.abs(d) < 5e-4) break;
    }
    return r;
  };
  const front = (x: number, y: number): V3 => [
    x,
    y,
    march((a, b, c) => distance([a, b, c]) * 0.8, x, y),
  ];
  const eyes: readonly [V3, V3] = [
    [-eye.x, eye.y, ez],
    [eye.x, eye.y, ez],
  ];
  const lipAngle = (azimuth: number): number => {
    const t = Math.tan(clamp(azimuth, -0.6, 0.6));
    let x = 0;
    for (let i = 0; i < 4; i++) x = clamp(lipAt(Math.abs(x)) * t, -mouth.w, mouth.w);
    return Math.PI / 2 + Math.atan2(HUB[1] - mouthY(x), Math.hypot(x, lipAt(Math.abs(x)) + 0.02));
  };
  return { face, distance, front, normal, reach, eye: eyes, mouthY, slit, lipAngle };
}

/** Even steps bent so that more of them fall where `weight` is high. */
export function crowded(n: number, weight: (x: number) => number): number[] {
  const fine = 400;
  const sum = [0];
  for (let i = 0; i < fine; i++) sum.push(sum[i]! + weight((i + 0.5) / fine));
  const out: number[] = [];
  let k = 0;
  for (let i = 0; i <= n; i++) {
    const goal = (sum[fine]! * i) / n;
    while (k < fine - 1 && sum[k + 1]! < goal) k++;
    out.push(clamp((k + (goal - sum[k]!) / (sum[k + 1]! - sum[k]!)) / fine));
  }
  return out;
}

const pull = (p: V3, c: V3, wx: number, wy: number): number =>
  p[2] < 0.2 ? 0 : bell((p[0] - c[0]) / wx, 1) * bell((p[1] - c[1]) / wy, 1);

/** How the skin of the face follows the mouth corners and the brows. */
export function faceRig(h: Head): (p: V3) => Weights {
  const { mouth, eye } = h.face;
  return (p) => {
    const m0 = 0.8 * pull(p, [-mouth.w, mouth.y, 0], 0.26, 0.24);
    const m1 = 0.8 * pull(p, [mouth.w, mouth.y, 0], 0.26, 0.24);
    const s = p[0] > 0 ? 1 : 0;
    const b = 0.6 * pull(p, [s ? eye.x : -eye.x, eye.y + eye.r * 1.5, 0], 0.4, 0.2);
    return [
      [BONE.head, 0],
      [BONE.mouth[0], m0],
      [BONE.mouth[1], m1],
      [BONE.brow[s], b],
    ];
  };
}

/** Extra colour on the skin: stubble, shaved hair, freckle haze. Gives a colour and its strength. */
export type Tint = (p: V3) => readonly [Rgb, number];

export function skinColour(h: Head, tint?: Tint): (p: V3) => Rgb {
  const { skin, mouth, nose, cheek, eye } = h.face;
  return (p) => {
    const ax = Math.abs(p[0]);
    let c = skin.base;
    const front = smooth(0.1, 0.7, p[2]);
    const blush =
      bell(Math.hypot(ax - cheek.x * 1.02, (p[1] - cheek.y - 0.02) * 1.25), 0.36) +
      0.75 * bell(Math.hypot(ax, p[1] - nose.tip), 0.2) +
      0.3 * bell(p[1] + 1.35, 0.25);
    c = mix(c, skin.blush, clamp(blush * front * skin.blushAmount));
    const round = Math.hypot(ax - eye.x, (p[1] - eye.y) * 1.1);
    c = mix(c, eye.shadow, 0.38 * front * bell(Math.max(0, round - eye.r), 0.12));
    if (tint) {
      const [t, k] = tint(p);
      c = mix(c, t, clamp(k));
    }
    if (p[2] > 0.3 && ax < mouth.w * 1.1) {
      const y = p[1] - h.mouthY(p[0]);
      const t = Math.sqrt(Math.max(0, 1 - (ax / (mouth.w * 1.02)) ** 2));
      const top = mouth.upper * (0.2 + 1.75 * t) * (1 - 0.2 * bell(ax, 0.05));
      const low = mouth.lower * (0.2 + 1.45 * t);
      const edge = smooth(mouth.w * 1.05, mouth.w * 0.9, ax);
      const lip =
        edge * (y > 0 ? smooth(top * 1.3, top * 0.75, y) : smooth(low * 1.25, low * 0.8, -y));
      c = mix(c, y > 0 ? dim(mouth.lip, 0.92) : mouth.lip, lip * 0.92);
      c = mix(c, dim(mouth.lip, 0.16), bell(y, 0.013) * clamp(t * 2.2));
    }
    return c;
  };
}

export function buildSkin(s: Sculptor, h: Head, tint?: Tint): void {
  const nu = s.steps(46);
  const nv = s.steps(40);
  const us = crowded(nu, (u) => 0.5 + 2.6 * bell(u - 0.5, 0.095));
  const vs = crowded(
    nv,
    (v) =>
      0.55 +
      3.4 * bell(v - 0.73, 0.045) +
      1.5 * bell(v - 0.515, 0.075) +
      0.9 * bell(v - 0.63, 0.05),
  );
  const colour = skinColour(h, tint);
  const cache = new Map<number, V3>();
  // One row of the grid follows the line between the lips.
  const lips = h.lipAngle(0) / Math.PI;
  const row = vs.reduce((a, b) => (Math.abs(b - lips) < Math.abs(a - lips) ? b : a));
  let r = 1.3;
  s.surface({
    nu,
    nv,
    exact: true,
    closed: true,
    look: SKIN,
    rig: faceRig(h),
    at: (u, v) => {
      const i = u * nu;
      const j = v * nv;
      const key = Math.round(i) * 1000 + Math.round(j);
      const whole = Math.abs(i - Math.round(i)) < 1e-6 && Math.abs(j - Math.round(j)) < 1e-6;
      const old = whole ? cache.get(key) : undefined;
      if (old) return old;
      const a = (sample(us, u) - 0.5) * Math.PI * 2;
      const plain = clamp(sample(vs, v), 0.004, 0.996);
      const b =
        plain * Math.PI + (h.lipAngle(a) - row * Math.PI) * bell(plain - row, 0.07) * bell(a, 0.7);
      const dir: V3 = [Math.sin(a) * Math.sin(b), Math.cos(b), Math.cos(a) * Math.sin(b)];
      for (let k = 0; k < 12; k++) {
        const d = h.distance(add(HUB, dir, r));
        r -= d;
        if (Math.abs(d) < 4e-4) break;
      }
      const skin = add(HUB, dir, r);
      const p = add(skin, dir, -0.3 * h.face.eye.r * h.slit(skin));
      if (whole) cache.set(key, p);
      return p;
    },
    normal: (_u, _v, p) => h.normal(p),
    paint: (_u, _v, p, n) => {
      const near = (t: number): number => clamp(h.distance(add(p, n, t)) / t);
      const open = 0.42 + 0.58 * (0.5 * near(0.09) + 0.5 * near(0.28));
      const c = colour(p);
      return [c[0] * Math.pow(open, 0.7), c[1] * open, c[2] * open];
    },
  });
}

function sample(list: readonly number[], t: number): number {
  const s = clamp(t) * (list.length - 1);
  const i = Math.min(list.length - 2, Math.floor(s));
  return lerp(list[i]!, list[i + 1]!, s - i);
}

const EYE: Look = { rough: 0.34, skin: 0.35 };

/** Eyeballs, lids, lashes and the spark of light. */
export function buildEyes(s: Sculptor, h: Head): void {
  for (const side of [0, 1] as const) {
    buildBall(s, h, side);
    buildLids(s, h, side);
  }
}

function buildBall(s: Sculptor, h: Head, side: 0 | 1): void {
  const { eye } = h.face;
  const c = h.eye[side];
  const r = eye.r;
  const size = eye.irisSize;
  const white: Rgb = [0.78, 0.74, 0.69];
  const dark = dim(eye.iris, 0.12);
  // Angle from the pupil and the colour from there to the next ring.
  const rings: readonly (readonly [number, Rgb, Rgb])[] = [
    [0.001, [0.004, 0.003, 0.004], [0.004, 0.003, 0.004]],
    [size * 0.46, dim(eye.iris, 0.5), eye.iris],
    [size * 0.72, eye.iris, dim(eye.iris, 0.75)],
    [size * 0.9, dark, dark],
    [size, white, white],
    [1.0, white, mix(white, [0.75, 0.42, 0.36], 0.35)],
    [1.75, [0.6, 0.35, 0.3], [0.6, 0.35, 0.3]],
  ];
  for (let i = 0; i + 1 < rings.length; i++) {
    const [a0, c0, c1] = rings[i]!;
    const a1 = rings[i + 1]![0];
    s.surface({
      nu: s.steps(12, 10),
      nv: 1,
      exact: true,
      closed: true,
      look: EYE,
      rig: BONE.eye[side],
      at: (u, v) => {
        const a = lerp(a0, a1, v);
        const t = u * Math.PI * 2;
        const flat = a < size ? r * lerp(0.965, 1, a / size) : r;
        return add(c, [
          flat * Math.sin(a) * Math.sin(t),
          flat * Math.sin(a) * Math.cos(t),
          flat * Math.cos(a),
        ]);
      },
      normal: (_u, _v, p) => unit(add(p, c, -1)),
      paint: (u, v, p) => {
        const k = mix(c0, c1, v);
        const low = Math.cos(u * Math.PI * 2);
        const lit = i === 1 || i === 2 ? 1.15 - 0.6 * low : 1;
        const under = smooth(r * 0.75, r * 0.05, p[1] - c[1]);
        return dim(k, lit * (0.45 + 0.55 * under));
      },
    });
  }
  spark(s, c, r, [-0.3, 0.32], 0.115);
  spark(s, c, r, [0.27, -0.25], 0.05);
}

function spark(s: Sculptor, c: V3, r: number, at: readonly [number, number], size: number): void {
  const dir = unit([at[0], at[1], 0.92]);
  s.surface({
    nu: 8,
    nv: 1,
    closed: true,
    look: { rough: 0.3, glow: 0.8 },
    rig: BONE.head,
    toward: dir,
    paint: size > 0.1 ? [0.95, 0.93, 0.9] : [0.4, 0.4, 0.42],
    at: (u, v) => {
      const t = u * Math.PI * 2;
      const k = Math.max(0.001, v) * size;
      return add(c, unit([dir[0] + k * Math.sin(t), dir[1] + k * Math.cos(t), dir[2]]), r * 1.015);
    },
    normal: () => dir,
  });
}

/** A point on a ball round the eye: `a` runs corner to corner, `b` turns up from straight ahead. */
export function lidPoint(c: V3, r: number, a: number, b: number, tilt: number): V3 {
  const x = Math.sin(a) * r;
  const y = Math.cos(a) * Math.sin(b) * r;
  const z = Math.cos(a) * Math.cos(b) * r;
  const cs = Math.cos(tilt);
  const sn = Math.sin(tilt);
  return [c[0] + x * cs - y * sn, c[1] + x * sn + y * cs, c[2] + z];
}

function buildLids(s: Sculptor, h: Head, side: 0 | 1): void {
  const { eye, skin } = h.face;
  const c = h.eye[side];
  const sign = side ? 1 : -1;
  const r = eye.r;
  const tilt = eye.tilt * sign;
  const outer = r * 1.1;
  const lid = (upper: boolean): void => {
    const edge = (a: number): number => {
      const out = Math.sin(a) * sign;
      return upper ? eye.up * (1 - 0.1 * out) : -eye.low * (1 + 0.12 * out);
    };
    const back = upper ? 1.9 : -1.7;
    const rows = [0, 0.05, 0.1, 0.16, 0.24, 0.36, 0.5, 0.7, 1];
    s.surface({
      nu: 10,
      nv: 1,
      rows: s.quality > 1.5 ? rows : [0, 0.1, 0.22, 0.45, 1],
      look: SKIN,
      rig: upper ? BONE.upperLid[side] : BONE.lowerLid[side],
      toward: (p) => add(p, c, -1),
      at: (u, v) => {
        const a = (u - 0.5) * Math.PI * 0.99;
        const e = edge(a);
        const lipped = clamp(v / 0.1);
        const rad = lerp(r * 0.98, outer, Math.sin((lipped * Math.PI) / 2));
        const roll = (upper ? 0.05 : -0.05) * (1 - Math.cos((lipped * Math.PI) / 2));
        const b = v <= 0.1 ? e + roll : lerp(e + (upper ? 0.05 : -0.05), back, (v - 0.1) / 0.9);
        return lidPoint(c, rad, a, b, tilt);
      },
      paint: (_u, v) => {
        const k = v < 0.09 ? 0.75 : 0.6 * smooth(0.6, 0.1, v);
        return mix(skin.base, upper ? eye.shadow : mix(skin.blush, eye.shadow, 0.5), k);
      },
    });
  };
  lid(true);
  lid(false);
  const path: V3[] = [-1.35, -0.9, -0.45, 0, 0.45, 0.9, 1.42].map((a) => {
    const out = a * sign;
    const e = eye.up * (1 - 0.1 * Math.sin(a) * sign) + 0.02;
    return lidPoint(c, outer * (1.0 + 0.05 * Math.max(0, out)), a, e, tilt);
  });
  if (!side) path.reverse();
  s.tube({
    path,
    nu: 5,
    nv: 9,
    r: (v) => eye.lash * (0.25 + 0.75 * smooth(0, 0.75, v)) * smooth(1.02, 0.9, v),
    paint: [0.012, 0.007, 0.006],
    look: { rough: 0.6 },
    rig: BONE.upperLid[side],
  });
}

/** Ears: a soft plate with a rolled rim and a lobe. */
export function buildEars(s: Sculptor, h: Head): void {
  const { ear, skin } = h.face;
  if (ear.r <= 0) return;
  const pink = mix(skin.base, skin.blush, 0.32);
  for (const sign of [-1, 1]) {
    const dir = unit([sign, ear.y - HUB[1], ear.z]);
    const root = add(HUB, dir, h.reach(dir) - 0.05);
    const place = (y: number, z: number, out: number): V3 => {
      const lean = 0.42 + ear.out;
      return [
        root[0] + sign * (out + Math.max(0, -z + 0.1) * lean),
        root[1] + y - z * 0.12,
        root[2] + z * 0.85,
      ];
    };
    const r = ear.r;
    const outline = (a: number): readonly [number, number] => {
      const lobe = smooth(-0.3, -1, Math.sin(a));
      return [Math.sin(a) * r * 1.25, Math.cos(a) * r * (0.8 - 0.3 * lobe) - 0.02];
    };
    s.surface({
      nu: 12,
      nv: 6,
      closed: true,
      look: SKIN,
      rig: BONE.head,
      toward: [sign, 0, 0.5],
      at: (u, v) => {
        const [y, z] = outline(u * Math.PI * 2);
        const k = Math.max(0.002, v);
        const bowl =
          0.07 * smooth(0.25, 0.75, k) +
          0.075 * bell(k - 0.84, 0.1) +
          0.06 * bell(k - 0.5, 0.1) * smooth(-0.6, 0.1, y / r);
        const edge = 0.13 * smooth(0.86, 1, k);
        return place(y * k, z * k, 0.05 + bowl * (r / 0.3) - edge);
      },
      paint: (_u, v) => mix(dim(pink, 0.5), pink, smooth(0.15, 0.8, v)),
    });
    s.surface({
      nu: 10,
      nv: 1,
      closed: true,
      look: SKIN,
      rig: BONE.head,
      toward: [-sign, 0, -0.5],
      at: (u, v) => {
        const [y, z] = outline(u * Math.PI * 2);
        const k = Math.max(0.002, v);
        return place(y * k, z * k, 0.05 + 0.07 * (r / 0.3) - 0.13);
      },
      paint: skin.base,
    });
  }
}
