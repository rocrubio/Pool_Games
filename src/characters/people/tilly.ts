import {
  arm,
  button,
  cuff,
  flatOut,
  hand,
  trousers,
  neck,
  patch,
  shoes,
  stitched,
  Trunk,
  trunk,
  suitRig,
  type Stance,
} from '../body';
import { curl, brows, crinkle, hairline, lift, mass, scatter } from '../hair';
import {
  add,
  bell,
  clamp,
  dim,
  hash,
  lerp,
  mix,
  rgb,
  scale,
  smooth,
  sub,
  unit,
  type Rgb,
  type V3,
} from '../maths';
import type { Head } from '../head';
import type { Person } from '../person';
import { BONE } from '../rig';
import { CLOTH, SKIN, type Sculptor } from '../sculpt';

const skin = rgb('#f7cdb2');
const pink = rgb('#ee8f7e');
const copper = rgb('#d9693f');
const rose = rgb('#f2a07c');
const mint = rgb('#86cdb0');
const mintDark = rgb('#4f9a80');
const cream = rgb('#f4e7cf');
const plum = rgb('#53304f');
const brass = rgb('#d9a84f');

const stance: Stance = {
  hips: [0.012, 0.8, 0],
  chest: [0.004, 1.02, 0],
  shoulder: [
    [-0.126, 1.176, -0.005],
    [0.126, 1.17, -0.005],
  ],
  wrist: [
    [-0.115, 1.035, 0.2],
    [0.2, 0.83, 0.05],
  ],
  point: [
    [-0.5, -1, -0.25],
    [0.7, 0, -0.8],
  ],
  upper: 0.225,
  lower: 0.21,
  foot: [
    [-0.115, 0.05, 0.05],
    [0.085, 0.05, 0],
  ],
};

const SLEEVE = [0.046, 0.039, 0.034] as const;
const LEGS = { top: 0.76, r: [0.08, 0.064, 0.062], hem: 0.12 } as const;

const shape = new Trunk(
  [
    { y: 0.625, x: 0.03, front: 0.03, back: 0.034 },
    { y: 0.665, x: 0.09, front: 0.055, back: 0.06 },
    { y: 0.725, x: 0.126, front: 0.077, back: 0.09 },
    { y: 0.8, x: 0.145, front: 0.092, back: 0.107 },
    { y: 0.92, x: 0.124, front: 0.09, back: 0.085 },
    { y: 1.05, x: 0.13, front: 0.102, back: 0.088 },
    { y: 1.15, x: 0.136, front: 0.096, back: 0.092 },
    { y: 1.205, x: 0.122, front: 0.076, back: 0.086 },
    { y: 1.24, x: 0.088, front: 0.056, back: 0.07 },
    { y: 1.272, x: 0.05, front: 0.05, back: 0.056 },
  ],
  (a, y) => 0.0025 * Math.sin(y * 70 + 3 * Math.sin(a * 2)) * bell(y - 0.95, 0.12),
).join(stance, SLEEVE, LEGS);

const WAIST = 0.925;
/** Edges of the stripes on the shirt. */
const EDGES = Array.from({ length: 5 }, (_, i) => 0.968 + i * 0.056).flatMap((y) => [y, y + 0.024]);
const stripes = (t: number): Rgb => (((t % 1) + 1) % 1 < 0.43 ? plum : cream);

/** Dabs of paint from the studio. */
const DABS: readonly Rgb[] = [rgb('#ff6f59'), rgb('#ffc84a'), rgb('#4a7fd1'), rgb('#fff4e0')];

function dungarees(s: Sculptor): void {
  const rig = suitRig(stance, LEGS.top);
  trunk(s, shape, {
    nu: s.quality > 1.5 ? 22 : 20,
    nv: s.quality > 1.5 ? 24 : 9,
    low: WAIST,
    lines: EDGES,
    look: CLOTH,
    rig,
    paint: (_a, y, p) => {
      return y > 1.12 && Math.abs(p[0]) > 0.095 ? cream : stripes((y - 0.968) / 0.056);
    },
  });
  const cloth = stitched(mint, cream, 0.09);
  patch(s, {
    nu: 7,
    nv: 7,
    on: (u, v) =>
      add(shape.front(lerp(-1, 1, u) * lerp(0.098, 0.078, v), lerp(0.905, 1.115, v)), [
        0,
        0,
        0.005 * (1 - v),
      ]),
    out: flatOut,
    thick: 0.009,
    paint: cloth,
    rig,
  });
  patch(s, {
    on: (u, v) => add(shape.front(lerp(-0.045, 0.045, u), lerp(0.985, 1.065, v)), [0, 0, 0.008]),
    out: flatOut,
    thick: 0.006,
    paint: stitched(mix(mint, mintDark, 0.35), cream, 0.12),
    rig,
  });
  for (const sign of [-1, 1]) {
    const strap = (t: number): V3 => {
      const from: V3 = [sign * lerp(0.062, 0.07, bell(t - 0.5, 0.3)), 1.1, 0];
      const a = lerp(0.12, 1, t) * Math.PI;
      return shape.cast(from, [0, Math.sin(a), Math.cos(a)]);
    };
    patch(s, {
      nu: 4,
      nv: 11,
      on: (u, v) => add(strap(v), [(u - 0.5) * 0.034, 0, 0]),
      out: (p) => unit([p[0] * 0.3, Math.max(0, p[1] - 1.12) * 9, p[2]]),
      thick: 0.007,
      paint: stitched(mint, cream, 0.16),
      rig,
    });
    const at = add(shape.front(sign * 0.062, 1.1), [0, 0, 0.012]);
    button(s, at, [0, 0.1, 1], 0.0125, brass, rig, { rough: 0.3, metal: 0.5, glow: 0.1 });
  }
  for (let i = 0; i < (s.quality > 1.5 ? 16 : 4); i++) {
    const x = (hash(i, 3) - 0.5) * 0.17;
    const y = lerp(0.8, 1.08, hash(i, 4));
    const p = shape.front(x, y);
    const r = 0.003 + 0.0055 * hash(i, 5);
    s.ball(
      add(p, [0, 0, y > 0.9 ? 0.0085 : 0.0]),
      [r, r * 1.2, 0.0022],
      DABS[i % 4]!,
      CLOTH,
      rig,
      6,
      3,
    );
  }
}

function headphones(s: Sculptor): void {
  const dark = rgb('#2b2530');
  const coral = rgb('#ff7a5c');
  const rig = BONE.chest;
  const band: V3[] = [-2.55, -1.8, -0.9, 0, 0.9, 1.8, 2.55].map((a) => [
    Math.sin(a) * 0.1,
    1.262 + 0.012 * Math.cos(a) - 0.022 * smooth(1.6, 2.6, Math.abs(a)),
    -Math.cos(a) * 0.083 + 0.004,
  ]);
  s.tube({
    path: band,
    ref: [0, 1, 0],
    nu: 7,
    nv: 14,
    r: () => [0.0075, 0.0135],
    paint: (u) => (Math.sin(u * Math.PI * 2) > 0.2 ? coral : dark),
    look: { rough: 0.45 },
    rig,
  });
  for (const sign of [-1, 1]) {
    const c: V3 = [sign * 0.062, 1.226, 0.083];
    const out = unit([sign * 0.62, 0.12, 0.8]);
    const ring = (
      from: number,
      prof: readonly (readonly [number, number])[],
      c1: Rgb,
      rough: number,
    ): void => s.lathe(add(c, out, from), out, prof, c1, { rough }, rig, 10);
    ring(
      -0.018,
      [
        [0.012, 0],
        [0.034, 0.001],
        [0.038, 0.009],
        [0.034, 0.017],
        [0.02, 0.018],
      ],
      dark,
      0.85,
    );
    ring(
      0,
      [
        [0.034, -0.001],
        [0.036, 0.002],
        [0.036, 0.01],
        [0.031, 0.015],
        [0.022, 0.0165],
      ],
      coral,
      0.4,
    );
    ring(
      0.0155,
      [
        [0.022, 0],
        [0.021, 0.002],
        [0.0002, 0.0024],
      ],
      cream,
      0.4,
    );
  }
}

function phone(s: Sculptor): void {
  const w = stance.wrist[0];
  const up = unit([0.12, 0.86, -0.32] as V3);
  const face = unit([0.1, 0.33, 0.94] as V3);
  const side = unit(sub([1, 0, 0], scale(up, up[0])));
  const c = add(add(w, up, 0.115), face, -0.036);
  const slab = (k: number, t: number, z: number, paint: Rgb, glow: number, facing: V3): void =>
    s.surface({
      nu: 4,
      nv: 6,
      toward: facing,
      look: { rough: 0.3, glow },
      rig: BONE.hand[0],
      paint,
      at: (u, v) => {
        const a = (1 - Math.cos(u * Math.PI)) / 2;
        const b = (1 - Math.cos(v * Math.PI)) / 2;
        const e = smooth(0, 0.07, Math.min(a, 1 - a, b, 1 - b));
        const p = add(add(c, side, (a - 0.5) * 0.074 * k), up, (b - 0.5) * 0.15 * k);
        return add(p, facing, z + t * e);
      },
    });
  slab(1, 0.005, 0, rgb('#e8b84a'), 0, face);
  slab(1, 0.005, 0, rgb('#1b1a22'), 0, scale(face, -1));
  slab(0.9, 0.0004, 0.0052, rgb('#bfe6ff'), 0.9, scale(face, -1));
}

export const tilly: Person = {
  seed: 11,
  headAt: [0, 1.438, 0.012],
  headSize: 0.106,
  neckAt: [0, 1.25, -0.006],
  girth: 0.085,
  stance,
  face: {
    skull: [1.13, 1.1, 1.14],
    jaw: { r: [0.86, 0.72, 0.84], y: -0.5, z: 0.14 },
    chin: { r: 0.22, y: -1.1, z: 0.6, spread: 0.02 },
    cheek: { r: 0.44, x: 0.5, y: -0.4, z: 0.55 },
    browRidge: 0,
    nose: { top: 0.02, tip: -0.32, out: 0.2, r: 0.135, bridge: 0.1, wing: 0.11, hook: -0.05 },
    eye: {
      x: 0.43,
      y: 0.02,
      r: 0.31,
      deep: 0.72,
      up: 0.72,
      low: 0.58,
      tilt: 0.06,
      iris: rgb('#4f9a6a'),
      irisSize: 0.6,
      lash: 0.03,
      shadow: rgb('#d98a72'),
    },
    mouth: {
      y: -0.76,
      w: 0.28,
      smile: 0.075,
      skew: 0.015,
      upper: 0.05,
      lower: 0.066,
      lip: rgb('#d4665c'),
    },
    ear: { r: 0.24, y: -0.12, z: -0.05, out: 0.1 },
    creases: [],
    skin: { base: skin, blush: pink, blushAmount: 0.6 },
  },
  hair: (s, h) => {
    brows(s, h, {
      points: [
        [-0.75, 1.42],
        [-0.1, 1.72],
        [0.6, 1.62],
        [1.05, 1.25],
      ],
      thick: 0.05,
      deep: 0.05,
      root: dim(copper, 0.62),
      tip: dim(copper, 0.75),
      skew: 0.12,
    });
    const inside = (d: V3): number => hairline(d, 0.6, 1.0, -0.64);
    mass(s, h, {
      to: 0.8,
      look: { rough: 0.8, skin: 0.2 },
      thick: (d) => clamp(inside(d) * 1.1, -0.12, 0.17) + 0.09 * crinkle(d, 0.2),
      paint: (p) => mix(dim(copper, 0.2), dim(copper, 0.55), 0.45 + 0.6 * crinkle(p, 0.22)),
    });
    if (s.quality > 1.5) ringlets(s, h, inside);
    else mop(s, h, inside);
    freckles(s, h);
  },
  body: (s) => {
    neck(s, [0, 1.225, -0.01], [0, 1.375, -0.012], [0.052, 0.045], skin);
    dungarees(s);
    s.tube({
      path: Array.from({ length: 13 }, (_, i): V3 => {
        const a = (i / 12 - 0.51) * Math.PI * 2.05;
        return [Math.sin(a) * 0.0575, 1.268 - 0.008 * Math.cos(a), Math.cos(a) * 0.056 - 0.002];
      }),
      ref: [0, 1, 0],
      nu: 6,
      nv: 16,
      r: () => [0.0065, 0.0095],
      paint: plum,
      look: CLOTH,
      rig: BONE.chest,
    });
    const sleeve = (_u: number, v: number): Rgb => (v < 0.17 ? cream : stripes(v * 4 + 0.32));
    for (const side of [0, 1] as const) {
      arm(s, stance, side, {
        r: SLEEVE,
        suit: shape,
        to: 0.94,
        paint: sleeve,
        nv: s.quality > 1.5 ? 19 : 21,
      });
      cuff(s, stance, side, { t: 0.93, half: 0.013, r: 0.039, paint: plum });
    }
    hand(
      s,
      stance,
      0,
      {
        dir: [0.12, 0.86, 0.1],
        palm: [0.1, 0.25, -0.95],
        bend: [0.3, 0.38, 0.42, 0.5],
        thumb: 0.9,
      },
      skin,
      pink,
    );
    hand(
      s,
      stance,
      1,
      { dir: [0.02, -1, 0.12], palm: [-1, 0, -0.1], bend: [0.22, 0.3, 0.36, 0.42] },
      skin,
      pink,
    );
    phone(s);
    trousers(s, shape, stance, {
      ...LEGS,
      waist: WAIST + 0.004,
      paint: (_u, v, p) => {
        const dab = hash(Math.floor(p[1] * 45) * 31 + Math.floor(p[0] * 45), 9) > 0.965;
        return dab && s.quality > 1.5 ? DABS[2]! : v > 0.94 ? dim(cream, 0.8) : mint;
      },
    });
    for (const f of stance.foot)
      s.tube({
        path: [
          [f[0], 0.15, f[2] - 0.015],
          [f[0], 0.07, f[2] - 0.018],
        ],
        nu: 7,
        nv: 2,
        r: () => 0.034,
        paint: (_u, v) => stripes(v * 3),
        look: CLOTH,
        rig: BONE.root,
      });
    shoes(s, stance, {
      len: 0.15,
      wide: 0.047,
      tall: 0.075,
      upper: (_u, v) => (v > 0.86 ? cream : rgb('#e0634d')),
      sole: cream,
      look: { rough: 0.7 },
      turn: [-0.35, 0.22],
    });
    headphones(s);
  },
  card: {
    yaw: 13,
    pitch: 1,
    roll: -7,
    gaze: [-7, 1],
    turn: 14,
    smile: 0.55,
    lids: 0.05,
    brows: [0.1, 0.35],
    aim: -0.012,
    span: 0.5,
  },
  habit: {
    nod: 0.8,
    glancesDown: true,
    fist: { side: 1, arm: [-14, 0, 10], fore: [-92, 0, -14] },
  },
};

function freckles(s: Sculptor, h: Head): void {
  const c = mix(skin, rgb('#b5562f'), 0.62);
  const n = s.quality > 1.5 ? 44 : 8;
  for (let i = 0; i < n; i++) {
    const side = i % 2 ? 1 : -1;
    const mid = i % 5 === 0;
    const x = mid ? (hash(i, 40) - 0.5) * 0.24 : side * lerp(0.2, 0.68, hash(i, 41));
    const y = mid ? lerp(-0.24, -0.08, hash(i, 42)) : lerp(-0.5, -0.27, hash(i, 43));
    const p = h.front(x, y);
    const n1 = h.normal(p);
    const r = lerp(0.011, 0.02, hash(i, 44)) * (s.quality > 1.5 ? 1 : 1.3);
    s.surface({
      nu: 6,
      nv: 1,
      exact: true,
      closed: true,
      toward: n1,
      look: SKIN,
      rig: BONE.head,
      paint: c,
      normal: () => n1,
      at: (u, v) => {
        const a = u * Math.PI * 2;
        const t = unit([n1[2], 0, -n1[0]]);
        const k = clamp(v, 0.01, 1) * r;
        return add(add(add(p, t, Math.cos(a) * k), [0, 1, 0], Math.sin(a) * k), n1, 0.004);
      },
    });
  }
}

type Inside = (dir: V3) => number;

function ringlets(s: Sculptor, h: Head, inside: Inside): void {
  scatter(150, (d) => inside(d) > 0.02, 0.7).forEach((d, i) => {
    const r = (k: number): number => hash(i, 20 + k);
    const front = smooth(0.35, 0.8, d[2]);
    const tone = mix(copper, rose, r(0) * 0.8);
    curl(s, lift(h, d, 0.04), add(d, [0, 0.12, 0]), {
      length: lerp(0.42, 0.62, r(1)) * lerp(1, 0.62, front),
      radius: lerp(0.085, 0.12, r(2)),
      wire: lerp(0.07, 0.09, r(3)),
      turns: lerp(1.5, 2.3, r(4)),
      phase: r(5) * 6.28,
      droop: lerp(0.2, 0.75, r(6)) + 0.35 * front,
      root: dim(tone, 0.42),
      tip: tone,
    });
  });
}

/** The same mop for the far side of the room: fewer and fatter curls. */
function mop(s: Sculptor, h: Head, inside: Inside): void {
  scatter(47, (d) => inside(d) > 0.03, 0.7).forEach((d, i) => {
    const r = (k: number): number => hash(i, 20 + k);
    const tone = mix(copper, rose, r(0) * 0.8);
    // Laid along the head, tumbling outwards and down, so that they cover it.
    const aside = unit([d[2], 0.001, -d[0]]);
    const swing = (r(7) - 0.5) * 2.4 + Math.sign(d[0]) * 0.6;
    const along = add(scale(d, lerp(0.35, 0.75, r(8))), aside, swing);
    curl(s, lift(h, d, 0.13), along, {
      length: lerp(0.42, 0.54, r(1)),
      radius: lerp(0.12, 0.15, r(2)),
      wire: 0.15,
      turns: lerp(1.3, 1.6, r(4)),
      phase: r(5) * 6.28,
      droop: lerp(0.3, 0.8, r(6)),
      end: 0.5,
      root: dim(tone, 0.42),
      tip: tone,
    });
  });
}
