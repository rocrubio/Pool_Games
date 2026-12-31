import {
  arm,
  collar,
  button,
  cuff,
  flatOut,
  hand,
  handFrame,
  legs,
  neck,
  patch,
  shoes,
  Trunk,
  trunk,
  trunkRig,
  type Grip,
  type Stance,
} from '../body';
import { brows, hairline, lift, lock, mass } from '../hair';
import { HUB, type Head } from '../head';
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
  type V3,
} from '../maths';
import type { Person } from '../person';
import { BONE } from '../rig';
import { CLOTH, GOLD, type Look, type Sculptor, type Weights } from '../sculpt';

const skin = rgb('#f0c3a0');
const pink = rgb('#e0705f');
const snow = rgb('#f4f1ec');
const pearl = rgb('#a9a7ae');
const emerald = rgb('#0f7a55');
const deep = rgb('#074534');
const cream = rgb('#f3e4cb');
const night = rgb('#22202a');
const silver = rgb('#d6d9de');
const VELVET: Look = { rough: 0.95, glow: -1 };
const METAL: Look = { rough: 0.28, metal: 0.45, glow: 0.14 };

const stance: Stance = {
  hips: [0, 0.87, 0],
  chest: [0, 1.11, 0],
  shoulder: [
    [-0.136, 1.278, -0.01],
    [0.136, 1.278, -0.01],
  ],
  wrist: [
    [-0.262, 1.045, 0.165],
    [0.232, 0.885, 0.03],
  ],
  point: [
    [-0.7, -0.9, -0.5],
    [0.6, 0, -0.8],
  ],
  upper: 0.242,
  lower: 0.222,
  foot: [
    [-0.085, 0.055, 0.0],
    [0.085, 0.055, 0.03],
  ],
};

const SLEEVE = [0.046, 0.041, 0.037] as const;

const shape = new Trunk(
  [
    { y: 0.755, x: 0.184, front: 0.12, back: 0.128 },
    { y: 0.86, x: 0.172, front: 0.114, back: 0.122 },
    { y: 0.99, x: 0.128, front: 0.093, back: 0.09 },
    { y: 1.11, x: 0.14, front: 0.104, back: 0.09 },
    { y: 1.21, x: 0.145, front: 0.1, back: 0.096 },
    { y: 1.3, x: 0.134, front: 0.08, back: 0.09 },
    { y: 1.343, x: 0.092, front: 0.058, back: 0.072 },
    { y: 1.378, x: 0.052, front: 0.048, back: 0.055 },
  ],
  (a, y) => 0.0025 * Math.sin(y * 60 + 2 * Math.sin(a * 2)) * bell(y - 0.96, 0.1),
).join(stance, SLEEVE);

/** Half width of the opening of the blazer. */
const open = (y: number): number => 0.07 * Math.pow(clamp((y - 1.02) / 0.32), 0.85);

function blazer(s: Sculptor): void {
  const rig = trunkRig(stance);
  trunk(s, shape, {
    nu: 26,
    nv: 16,
    look: VELVET,
    rig,
    paint: (_a, y, p) =>
      p[2] > 0 && Math.abs(p[0]) < (y > 1.34 ? 0.045 : open(y) * 0.8)
        ? cream
        : mix(deep, emerald, 0.8),
  });
  // Silk blouse in the opening, so that it shines unlike the velvet.
  patch(s, {
    nu: 7,
    nv: 8,
    look: { rough: 0.42 },
    rig,
    thick: 0.004,
    out: flatOut,
    on: (u, v) => {
      const y = lerp(1.03, 1.335, v);
      return shape.front((u - 0.5) * 2 * (open(y) + 0.006), y);
    },
    paint: (u, v) => dim(cream, 0.86 + 0.12 * Math.sin(u * 16 + v * 5)),
  });
  for (const sign of [-1, 1]) {
    patch(s, {
      nu: 5,
      nv: 10,
      look: VELVET,
      rig,
      thick: 0.011,
      out: flatOut,
      on: (u, v) => {
        const y = lerp(1.0, 1.335, v);
        const notch = 0.017 * smooth(0.022, 0, Math.abs(v - 0.8));
        const wide = 0.058 * Math.pow(Math.sin(clamp(v * 0.8 + 0.03) * Math.PI), 0.7) - notch;
        const x = Math.min(open(y) + u * wide, 0.118);
        return shape.front(sign * x, Math.min(y, 1.33));
      },
      paint: (u) => mix(deep, emerald, 1 + 0.25 * smooth(0.7, 1, u)),
    });
    patch(s, {
      nu: 4,
      nv: 3,
      look: VELVET,
      rig,
      thick: 0.008,
      out: flatOut,
      on: (u, v) => shape.front(sign * lerp(0.05, 0.12, u), lerp(0.875, 0.915, v)),
      paint: dim(emerald, 0.8),
    });
  }
  patch(s, {
    nu: 2,
    nv: 7,
    look: VELVET,
    rig,
    thick: 0.006,
    out: flatOut,
    on: (u, v) => shape.front(-0.006 + 0.012 * u + 0.012, lerp(0.765, 1.02, v)),
    paint: deep,
  });
  for (const y of [0.93, 1.0])
    button(s, add(shape.front(0, y), [0, 0, 0.004]), [0, 0, 1], 0.0095, silver, rig, METAL);
  collar(s, {
    r: 0.053,
    y: 1.402,
    dip: 0.022,
    fall: 0.026,
    flare: 0.012,
    gap: 0.12,
    spread: 0.38,
    point: 0.022,
    z: -0.006,
    look: { rough: 0.42 },
    paint: (_u, v) => dim(cream, v > 0.86 ? 0.86 : 1),
  });
  // Collar round the back of the neck.
  for (const k of [1, -1])
    s.surface({
      nu: 14,
      nv: 4,
      look: VELVET,
      rig: BONE.chest,
      toward: (p) => [p[0] * k, 0.3 * k, (p[2] + 0.01) * k],
      paint: mix(deep, emerald, 0.95),
      at: (u, v) => {
        const a = lerp(0.85, Math.PI * 2 - 0.85, u);
        const r =
          lerp(0.092, 0.072, v) +
          (k > 0 ? 0.008 * Math.sqrt(Math.max(0, Math.sin(clamp(v, 0.001, 0.999) * Math.PI))) : 0);
        return [
          Math.sin(a) * r * 1.1,
          1.333 + 0.05 * v - 0.026 * Math.cos(a),
          Math.cos(a) * r - 0.012,
        ];
      },
    });
}

/** A silver brooch shaped like a ball with a stripe. */
function brooch(s: Sculptor): void {
  const c = add(shape.front(0.088, 1.2), [0.002, 0, 0.019]);
  const rig = trunkRig(stance);
  s.ball(
    c,
    0.0165,
    (_u, v) => (Math.abs(v - 0.5) < 0.17 ? silver : rgb('#8a93a3')),
    METAL,
    rig,
    12,
    9,
  );
  s.ball(
    add(c, [0.001, 0.001, 0.0125]),
    [0.0066, 0.0066, 0.0045],
    rgb('#ffffff'),
    { rough: 0.25 },
    rig,
    9,
    4,
  );
  s.lathe(
    add(c, [0, 0, -0.012]),
    [0.1, 0, 1],
    [
      [0.0002, 0],
      [0.021, 0],
      [0.0225, 0.003],
      [0.019, 0.006],
    ],
    silver,
    METAL,
    rig,
    14,
  );
}

/** Reading glasses hanging on a thin chain. */
function glasses(s: Sculptor): void {
  const rig = trunkRig(stance);
  const tortoise = rgb('#6b3418');
  const y = 1.085;
  for (const sign of [-1, 1]) {
    const c = add(shape.front(sign * 0.031, y), [0, 0, 0.017]);
    const ring: V3[] = Array.from({ length: 13 }, (_, i) => {
      const a = (i / 12) * Math.PI * 2;
      return add(c, [Math.sin(a) * 0.0255, Math.cos(a) * 0.0205 * (Math.cos(a) > 0 ? 0.6 : 1), 0]);
    });
    s.tube({
      path: ring,
      nu: 5,
      nv: s.quality > 1.5 ? 14 : 10,
      ref: [0, 0, 1],
      r: () => 0.0031,
      paint: tortoise,
      look: { rough: 0.3 },
      rig,
    });
    const chain = [0, 0.25, 0.5, 0.75, 1].map((t): V3 => {
      if (t === 0) return add(c, [sign * 0.026, 0.008, 0]);
      const yy = lerp(y, 1.35, t);
      return add(shape.front(sign * (0.05 + 0.012 * Math.sin(t * 3)), Math.min(yy, 1.342)), [
        0,
        t === 1 ? 0.014 : 0,
        0.012 - 0.004 * t,
      ]);
    });
    s.tube({
      path: chain,
      nu: 4,
      nv: s.quality > 1.5 ? 14 : 8,
      r: (v) => 0.0016 * (1 + 0.5 * Math.cos(v * 190)),
      paint: rgb('#e8c26a'),
      look: GOLD,
      rig,
    });
  }
  s.tube({
    path: [-1, 0, 1].map((k) => add(shape.front(0, y), [k * 0.007, k ? 0.003 : 0.007, 0.0175])),
    nu: 4,
    nv: 3,
    r: () => 0.0026,
    paint: tortoise,
    look: { rough: 0.3 },
    rig,
  });
}

const cueGrip: Grip = {
  dir: [0.05, 0.08, 1],
  palm: [1, 0, 0],
  bend: [0.86, 0.9, 0.94, 1],
  thumb: 1,
};

function cue(s: Sculptor): void {
  const { d, n } = handFrame(0, cueGrip);
  const c = add(add(stance.wrist[0], d, 0.093), n, 0.034);
  const at = (y: number): V3 => [c[0] + (y - c[1]) * 0.015, y, c[2] + (y - c[1]) * -0.02];
  // The butt stays where it stands while the hand sways.
  const rig = (p: V3): Weights => [
    [BONE.root, 0],
    [BONE.hand[0], clamp(p[1] / c[1])],
  ];
  const tube = (
    y0: number,
    y1: number,
    r0: number,
    r1: number,
    paint: Parameters<Sculptor['tube']>[0]['paint'],
    look: Look,
    nv = 2,
  ): void =>
    s.tube({
      path: [at(y0), at(y1)],
      nu: 8,
      nv,
      caps: [y0 < 0.02, y1 > 1.44],
      r: (v) => lerp(r0, r1, v),
      paint,
      look,
      rig,
    });
  tube(0.01, 0.045, 0.0145, 0.0145, rgb('#191417'), { rough: 0.6 });
  tube(
    0.045,
    0.4,
    0.0143,
    0.0125,
    (u, v) => (Math.abs(((u * 4) % 1) - 0.5) < 0.5 * (1 - v) * 0.8 ? emerald : rgb('#2b1512')),
    { rough: 0.25 },
    5,
  );
  tube(0.4, 0.42, 0.0127, 0.0126, silver, METAL);
  tube(0.42, 1.41, 0.0124, 0.0066, rgb('#dcb27a'), { rough: 0.35 }, 4);
  tube(1.41, 1.44, 0.0067, 0.0065, cream, { rough: 0.4 });
  tube(1.44, 1.452, 0.0066, 0.006, rgb('#3f8fc4'), { rough: 0.9 });
}

/** A lock combed from the forehead over the top of the head to the back. */
function sweep(s: Sculptor, h: Head, a: number, y: number, rise: number, i: number): void {
  const flat = Math.sqrt(Math.max(0.04, 1 - y * y));
  const r = (k: number): number => hash(i, 70 + k) - 0.5;
  const front = smooth(1.25, 0.55, Math.abs(a));
  const from = unit([Math.sin(a) * flat, y, Math.cos(a) * flat]);
  const turn = a + (a < 0 ? -0.28 : 0.42) * (1 + 0.5 * r(1));
  const dirs: V3[] = [
    from,
    unit(add(from, [0.24 * front, 0.34 * front + 0.1, -0.22])),
    unit([Math.sin(turn) * lerp(1, 0.62, front), lerp(y + 0.05, 0.86, front), -0.12]),
    unit([Math.sin(turn) * 0.7, lerp(-0.12, 0.5, front) + 0.1 * r(2), -0.8]),
    unit([Math.sin(turn) * 0.45, lerp(-0.42, -0.02, front) + 0.1 * r(3), -0.95]),
  ];
  const heights = [-0.05, 0.78, 1, 0.72, 0.12];
  lock(s, {
    path: dirs.map((d, k) => lift(h, d, k ? rise * heights[k]! : -0.05)),
    width: lerp(0.17, 0.25, front) * (1 + 0.3 * r(4)),
    thick: 0.1 * (1 + 0.4 * r(5)),
    root: mix(pearl, snow, 0.45 + 0.35 * r(6)),
    tip: mix(pearl, snow, 0.85),
    ends: [0.55, 0.12],
    strands: s.quality > 1.5 ? 6 : 2,
    nu: s.quality > 1.5 ? 9 : 5,
    nv: s.quality > 1.5 ? 9 : 8,
    look: { rough: 0.5, skin: 0.15 },
  });
}

const line = (d: V3): number => hairline(d, 0.7, 1.2, -0.42);

export const vesper: Person = {
  tint: (p) => [mix(pearl, snow, 0.3), 0.75 * smooth(-0.1, 0.06, line(unit(sub(p, HUB))))],
  seed: 53,
  headAt: [0, 1.562, 0.012],
  headSize: 0.103,
  neckAt: [0, 1.35, -0.004],
  girth: 0.088,
  stance,
  face: {
    skull: [1.06, 1.12, 1.15],
    jaw: { r: [0.8, 0.82, 0.84], y: -0.54, z: 0.13 },
    chin: { r: 0.2, y: -1.24, z: 0.66, spread: 0.05 },
    cheek: { r: 0.34, x: 0.56, y: -0.26, z: 0.64 },
    browRidge: 0.02,
    nose: { top: 0.14, tip: -0.42, out: 0.31, r: 0.125, bridge: 0.09, wing: 0.115, hook: 0.03 },
    eye: {
      x: 0.41,
      y: 0.05,
      r: 0.262,
      deep: 0.8,
      up: 0.56,
      low: 0.46,
      tilt: 0.05,
      iris: rgb('#5f93b8'),
      irisSize: 0.6,
      lash: 0.028,
      shadow: rgb('#c08068'),
    },
    mouth: {
      y: -0.85,
      w: 0.34,
      smile: 0.062,
      skew: 0.05,
      upper: 0.04,
      lower: 0.056,
      lip: rgb('#bf3340'),
    },
    ear: { r: 0.25, y: -0.1, z: -0.08, out: 0.06 },
    creases: [
      { a: [0.3, -0.48], b: [0.49, -0.8], width: 0.07, depth: 0.022 },
      { a: [0.24, -0.23], b: [0.52, -0.27], width: 0.06, depth: 0.012 },
      { a: [0.72, 0.03], b: [0.84, 0.1], width: 0.045, depth: 0.01 },
      { a: [0.72, -0.04], b: [0.85, -0.06], width: 0.045, depth: 0.01 },
      { a: [0.43, -0.95], b: [0.46, -1.08], width: 0.055, depth: 0.008 },
    ],
    skin: { base: skin, blush: pink, blushAmount: 0.62 },
  },
  hair: (s, h) => {
    brows(s, h, {
      points: [
        [-0.85, 1.6],
        [-0.1, 1.86],
        [0.6, 1.9],
        [1.25, 1.35],
      ],
      thick: 0.042,
      deep: 0.045,
      root: rgb('#7d7780'),
      tip: rgb('#a19ba2'),
      skew: 0.2,
    });
    mass(s, h, {
      to: 0.74,
      nu: s.quality > 1.5 ? 26 : 38,
      nv: s.quality > 1.5 ? 13 : 14,
      thick: (d) => clamp((line(d) - 0.05) * 0.9, -0.1, 0.12),
      paint: (p) => dim(mix(pearl, snow, 0.55), 0.86 + 0.12 * Math.sin(p[1] * 40 + p[0] * 9)),
    });
    let i = 0;
    for (const [row, n, rise] of [
      [0, 11, 0.36],
      [0.16, 9, 0.33],
      [0.3, 6, 0.27],
    ].slice(0, s.quality > 1.5 ? 3 : 2) as [number, number, number][])
      for (let k = 0; k < n; k++) {
        const x = (k + 0.5) / n - 0.5;
        const a = x * 2.8;
        const y = lerp(0.68, 0.0, smooth(0.6, 1.4, Math.abs(a))) + row * (1 - 0.7 * Math.abs(x));
        sweep(s, h, a, Math.min(0.95, y), rise * lerp(1.12, 0.45, Math.abs(x) * 2), i++);
      }
    for (const sign of [-1, 1])
      for (const [a, y] of [
        [1.3, 0.1],
        [1.36, -0.06],
        [1.5, -0.2],
        [1.95, -0.3],
      ] as const)
        sweep(s, h, sign * a, y, 0.13, i++);
    for (const sign of [-1, 1])
      s.ball(
        [sign * 1.17, -0.42, 0.1],
        0.062,
        rgb('#fbf3e6'),
        { rough: 0.2, glow: 0.06 },
        BONE.head,
        9,
        6,
      );
  },
  body: (s) => {
    neck(s, [0, 1.33, -0.012], [0, 1.48, -0.01], [0.047, 0.044], skin);
    blazer(s);
    brooch(s);
    glasses(s);
    for (const side of [0, 1] as const) {
      arm(s, stance, side, {
        r: SLEEVE,
        suit: shape,
        to: 0.93,
        paint: mix(deep, emerald, 0.9),
        look: VELVET,
      });
      cuff(s, stance, side, { t: 0.945, half: 0.016, r: 0.0335, paint: cream, look: CLOTH });
    }
    hand(s, stance, 0, cueGrip, skin, pink);
    hand(
      s,
      stance,
      1,
      { dir: [0.0, -1, 0.14], palm: [-1, 0, -0.15], bend: [0.18, 0.26, 0.32, 0.36] },
      skin,
      pink,
    );
    cue(s);
    s.lathe(
      add(stance.wrist[1], [0, 0.0, 0]),
      sub([0, 0, 0], [0, 1, 0]),
      [
        [0.027, 0],
        [0.0285, 0.003],
        [0.027, 0.006],
      ],
      scale([...silver] as V3, 1),
      METAL,
      BONE.hand[1],
      12,
    );
    legs(s, stance, { top: 0.86, r: [0.088, 0.07, 0.066], paint: night });
    shoes(s, stance, {
      len: 0.155,
      wide: 0.042,
      tall: 0.075,
      upper: rgb('#15121a'),
      sole: rgb('#0c0a0d'),
      look: { rough: 0.22 },
      turn: [-0.18, 0.22],
      toe: 0.65,
    });
  },
  card: {
    yaw: 10,
    pitch: 4,
    roll: -3,
    gaze: [-6, -2],
    turn: 12,
    smile: 0.55,
    lids: 0.12,
    brows: [0, 0.3],
    aim: -0.015,
    span: 0.49,
  },
  habit: { fist: { side: 1, arm: [-14, 0, 10], fore: [-92, 0, -14] } },
};
