import {
  arm,
  belt,
  cuff,
  hand,
  trousers,
  neck,
  shoes,
  Trunk,
  trunk,
  suitRig,
  type Stance,
} from '../body';
import { brows, lift } from '../hair';
import { HUB, type Head } from '../head';
import {
  add,
  bell,
  clamp,
  dim,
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
import type { Person } from '../person';
import { BONE } from '../rig';
import { CLOTH, GOLD, HAIR, type Sculptor } from '../sculpt';

const skin = rgb('#bd855e');
const pink = rgb('#a84a35');
const silver = rgb('#c9ccd2');
const slate = rgb('#6f757f');
const mustard = rgb('#d99a26');
const mustardDark = rgb('#9a6412');
const ink = rgb('#26242e');
const gold = rgb('#f0b64a');

const stance: Stance = {
  hips: [-0.012, 0.86, 0],
  chest: [-0.004, 1.09, 0],
  shoulder: [
    [-0.133, 1.262, -0.008],
    [0.133, 1.267, -0.008],
  ],
  wrist: [
    [0.05, 1.075, 0.155],
    [-0.062, 1.112, 0.198],
  ],
  point: [
    [-0.8, -0.9, 0.1],
    [0.8, -0.9, 0.1],
  ],
  upper: 0.24,
  lower: 0.222,
  foot: [
    [-0.095, 0.055, 0],
    [0.125, 0.055, 0.05],
  ],
};

const SLEEVE = [0.047, 0.041, 0.034] as const;
const LEGS = { top: 0.8, r: [0.083, 0.067, 0.058] } as const;

const shape = new Trunk(
  [
    { y: 0.665, x: 0.03, front: 0.03, back: 0.035 },
    { y: 0.705, x: 0.1, front: 0.06, back: 0.068 },
    { y: 0.77, x: 0.134, front: 0.081, back: 0.098 },
    { y: 0.86, x: 0.152, front: 0.094, back: 0.115 },
    { y: 0.98, x: 0.126, front: 0.09, back: 0.088 },
    { y: 1.1, x: 0.137, front: 0.108, back: 0.09 },
    { y: 1.2, x: 0.141, front: 0.108, back: 0.098 },
    { y: 1.285, x: 0.13, front: 0.08, back: 0.09 },
    { y: 1.328, x: 0.088, front: 0.06, back: 0.072 },
    { y: 1.36, x: 0.052, front: 0.05, back: 0.055 },
  ],
  (a, y) => 0.0025 * Math.sin(y * 80 + 2 * Math.sin(2 * a)) * bell(y - 1.02, 0.1),
).join(stance, SLEEVE, LEGS);

/** Knitted ribs. */
const rib = (u: number, n: number): Rgb =>
  mix(mustardDark, mustard, 0.72 + 0.28 * Math.cos(u * Math.PI * 2 * n));

const PART = 0.42;
const EDGE = -1.02;

/** Front edges of the bob: how far round the face opening goes on each side, from top to bottom. */
const openLeft = (v: number): number =>
  lerp(PART, 1.72, smooth(0.2, 0.62, v)) - 0.12 * smooth(0.75, 1, v);
const openRight = (v: number): number =>
  lerp(-PART, 0.98, smooth(0.24, 0.66, v)) - 0.14 * smooth(0.7, 1, v);

export function bob(s: Sculptor, h: Head, dark = slate, light = silver): void {
  const sheet = (u: number, v: number, out: number): V3 => {
    const a = lerp(openLeft(v), Math.PI * 2 - openRight(v), u);
    const turn = 0.6;
    const b = clamp(v / turn, 0.02, 1) * Math.PI * 0.5;
    const dir: V3 = [Math.sin(a) * Math.sin(b), Math.cos(b), Math.cos(a) * Math.sin(b)];
    const full = 0.13 + 0.05 * Math.sin(b) + 0.03 * smooth(0.2, 0.5, v);
    const p = lift(h, dir, full + out);
    if (v <= turn) return p;
    const t = (v - turn) / (1 - turn);
    const front = smooth(1.9, 0.9, Math.min(a, Math.PI * 2 - a));
    const inward = 1 - 0.17 * t * t + 0.05 * Math.sin(t * Math.PI);
    return [p[0] * inward, lerp(HUB[1], EDGE - 0.12 * front, t), p[2] * inward + 0.05 * front * t];
  };
  const strands = (u: number, v: number): number =>
    Math.cos(u * 150 + 2.5 * Math.sin(v * 3)) * 0.5 + Math.cos(u * 63 + 1.3 * v) * 0.5;
  const nu = 40;
  const nv = 13;
  s.surface({
    nu,
    nv,
    look: { rough: 0.34, skin: 0.1 },
    rig: BONE.head,
    toward: (p) => sub(p, HUB),
    at: (u, v) => {
      const e = Math.min(u, 1 - u) * 5;
      const rim = Math.sqrt(smooth(0, 0.16, Math.min(e, 1.04 - v)));
      return sheet(u, v, 0.075 * rim + 0.011 * strands(u, v) * rim);
    },
    paint: (u, v) => {
      const shine = bell(v - 0.4, 0.09) + 0.5 * bell(v - 0.78, 0.07);
      const k = 0.62 + 0.2 * strands(u, v) + 0.35 * shine - 0.25 * smooth(0.12, 0, v);
      return mix(dark, light, clamp(k, 0, 1.15));
    },
  });
  s.surface({
    nu: nu * 0.6,
    nv: nv * 0.7,
    look: HAIR,
    rig: BONE.head,
    toward: (p) => sub(HUB, p),
    at: (u, v) => sheet(u, v, -0.01),
    paint: dim(dark, 0.22),
  });
}

function earrings(s: Sculptor): void {
  for (const sign of [-1, 1]) {
    const c: V3 = [sign * 1.17, -0.76, 0.05];
    const out = unit([sign * 0.62, 0, 0.8]);
    s.lathe(
      add(c, out, -0.02),
      out,
      [
        [0.0002, 0],
        [0.2, 0],
        [0.225, 0.018],
        [0.205, 0.04],
        [0.15, 0.03],
        [0.07, 0.036],
        [0.0002, 0.05],
      ],
      (_u, v) => dim(gold, 0.8 + 0.3 * Math.sin(v * 14)),
      GOLD,
      BONE.head,
      18,
    );
    s.tube({
      path: [add(c, [0, 0.38, -0.02]), add(c, [0, 0.21, 0])],
      r: () => 0.018,
      nu: 5,
      nv: 2,
      paint: gold,
      look: GOLD,
      rig: BONE.head,
    });
  }
}

function sticks(s: Sculptor): void {
  const wood = rgb('#d9ab6a');
  for (const k of [0, 1]) {
    const a: V3 = [-0.06 + k * 0.022, 0.74, -0.106];
    const b: V3 = [-0.092 + k * 0.05, 1.02, -0.124 - k * 0.006];
    s.tube({
      path: [a, scale(add(a, b), 0.5), b],
      nu: 6,
      nv: 6,
      caps: [true, true],
      r: (v) => 0.0075 * lerp(1, 0.6, smooth(0.6, 0.93, v)) + 0.0025 * smooth(0.93, 0.97, v),
      paint: wood,
      look: { rough: 0.5 },
      rig: BONE.hips,
    });
  }
}

export const noor: Person = {
  seed: 37,
  headAt: [0, 1.54, 0.012],
  headSize: 0.104,
  neckAt: [0, 1.335, -0.006],
  girth: 0.085,
  stance,
  face: {
    skull: [1.08, 1.12, 1.14],
    jaw: { r: [0.82, 0.8, 0.84], y: -0.52, z: 0.13 },
    chin: { r: 0.21, y: -1.2, z: 0.62, spread: 0.03 },
    cheek: { r: 0.36, x: 0.56, y: -0.3, z: 0.62 },
    browRidge: 0.0,
    nose: { top: 0.1, tip: -0.4, out: 0.26, r: 0.14, bridge: 0.095, wing: 0.13, hook: 0.01 },
    eye: {
      x: 0.415,
      y: 0.03,
      r: 0.275,
      deep: 0.74,
      up: 0.5,
      low: 0.44,
      tilt: 0.14,
      iris: rgb('#8a5a20'),
      irisSize: 0.62,
      lash: 0.036,
      shadow: rgb('#7a3f30'),
    },
    mouth: {
      y: -0.82,
      w: 0.33,
      smile: 0.05,
      skew: 0.03,
      upper: 0.058,
      lower: 0.078,
      lip: rgb('#a03a3c'),
    },
    ear: { r: 0.22, y: -0.14, z: -0.04, out: 0.05 },
    creases: [{ a: [0.31, -0.48], b: [0.45, -0.72], width: 0.045, depth: 0.012 }],
    skin: { base: skin, blush: pink, blushAmount: 0.42 },
  },
  hair: (s, h) => {
    brows(s, h, {
      points: [
        [-0.8, 1.3],
        [0.05, 1.62],
        [0.75, 1.62],
        [1.3, 1.2],
      ],
      thick: 0.05,
      deep: 0.045,
      root: rgb('#3a3236'),
      tip: rgb('#4b4348'),
      skew: 0.25,
    });
    bob(s, h);
    earrings(s);
  },
  body: (s) => {
    const rig = suitRig(stance, LEGS.top);
    trunk(s, shape, {
      nv: 13,
      low: 0.95,
      look: CLOTH,
      rig,
      paint: (a) => dim(rib(a / 6.283, 40), 0.95),
    });
    belt(s, shape, {
      y: 0.955,
      half: 0.018,
      thick: 0.009,
      paint: rgb('#5a2a1c'),
      look: { rough: 0.45 },
      rig,
    });
    s.ball(add(shape.front(0, 0.955), [0, 0, 0.007]), [0.02, 0.017, 0.006], gold, GOLD, rig, 10, 5);
    neck(s, [0, 1.32, -0.01], [0, 1.45, -0.008], [0.05, 0.047], skin);
    const roll: readonly (readonly [number, number])[] = [
      [0.064, 0],
      [0.06, 0.02],
      [0.057, 0.045],
      [0.06, 0.056],
      [0.063, 0.048],
      [0.066, 0.03],
      [0.07, 0.012],
      [0.068, 0],
    ];
    s.lathe(
      [0, 1.338, -0.01],
      [0, 1, 0.06],
      roll.map(([r, y]) => [r, y] as const),
      (u) => rib(u, 26),
      CLOTH,
      BONE.neck,
      26,
    );
    for (const side of [0, 1] as const) {
      arm(s, stance, side, {
        r: SLEEVE,
        suit: shape,
        to: 0.96,
        paint: (u, v) => dim(rib(u, 14), 0.94 + 0.06 * Math.sin(v * 50)),
      });
      cuff(s, stance, side, { t: 0.93, half: 0.017, r: 0.04, paint: (u) => rib(u, 14) });
    }
    hand(
      s,
      stance,
      0,
      {
        dir: [0.93, 0.28, -0.06],
        palm: [-0.1, -0.2, -1],
        bend: [0.1, 0.12, 0.16, 0.2],
        thumb: 0.2,
      },
      skin,
      pink,
    );
    hand(
      s,
      stance,
      1,
      {
        dir: [-0.9, 0.3, -0.3],
        palm: [-0.3, 0, -1],
        bend: [0.14, 0.2, 0.24, 0.3],
        thumb: 0.3,
        spread: 0.12,
        loose: 2,
      },
      skin,
      pink,
    );
    trousers(s, shape, stance, { ...LEGS, waist: 0.955, paint: ink });
    shoes(s, stance, {
      len: 0.155,
      wide: 0.043,
      tall: 0.08,
      upper: rgb('#6b2a26'),
      sole: rgb('#1a1210'),
      look: { rough: 0.35 },
      turn: [-0.2, 0.35],
      toe: 0.7,
    });
    sticks(s);
  },
  card: {
    yaw: 12,
    pitch: 2,
    roll: 4,
    gaze: [-8, 0],
    turn: 18,
    smile: 0.4,
    lids: 0.12,
    brows: [0, 0.45],
    aim: -0.03,
    span: 0.47,
  },
  habit: { tap: 1 },
};
