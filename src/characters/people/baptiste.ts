import {
  arm,
  button,
  cuff,
  flatOut,
  hand,
  legs,
  neck,
  patch,
  shoes,
  Trunk,
  trunk,
  trunkRig,
  type Stance,
} from '../body';
import { brows, crinkle } from '../hair';
import type { Head } from '../head';
import {
  add,
  bell,
  dim,
  lerp,
  mix,
  rgb,
  smax,
  smin,
  smooth,
  unit,
  type Rgb,
  type V3,
} from '../maths';
import type { Person } from '../person';
import { BONE } from '../rig';
import { CLOTH, type Sculptor } from '../sculpt';

const skin = rgb('#8a5639');
const pink = rgb('#a04a30');
const palm = rgb('#a86f52');
const black = rgb('#1a1312');
const white = rgb('#efe8dc');
const shade = rgb('#b9b2ab');
const red = rgb('#c23a2e');
const check = rgb('#3b3f49');

const stance: Stance = {
  hips: [0.012, 0.91, 0],
  chest: [0.004, 1.17, 0],
  shoulder: [
    [-0.178, 1.342, -0.01],
    [0.178, 1.334, -0.01],
  ],
  wrist: [
    [-0.27, 0.92, 0.06],
    [0.235, 1.0, 0.035],
  ],
  point: [
    [-0.6, 0, -0.8],
    [1, 0.1, -0.45],
  ],
  upper: 0.262,
  lower: 0.238,
  foot: [
    [-0.14, 0.055, 0.03],
    [0.105, 0.055, 0],
  ],
};

const SLEEVE = [0.056, 0.05, 0.047] as const;

const shape = new Trunk(
  [
    { y: 0.79, x: 0.194, front: 0.124, back: 0.122 },
    { y: 0.9, x: 0.186, front: 0.118, back: 0.124 },
    { y: 1.03, x: 0.158, front: 0.108, back: 0.102 },
    { y: 1.15, x: 0.175, front: 0.12, back: 0.108 },
    { y: 1.27, x: 0.182, front: 0.126, back: 0.116 },
    { y: 1.365, x: 0.162, front: 0.098, back: 0.108 },
    { y: 1.413, x: 0.115, front: 0.07, back: 0.088 },
    { y: 1.452, x: 0.074, front: 0.06, back: 0.066 },
  ],
  (a, y) => 0.0035 * Math.sin(y * 52 + 2.4 * Math.sin(a + 0.6)) * bell(y - 1.02, 0.12),
).join(stance, SLEEVE);

function jacket(s: Sculptor): void {
  const rig = trunkRig(stance);
  trunk(s, shape, {
    nu: 26,
    nv: 15,
    look: CLOTH,
    rig,
    paint: (_a, y) => mix(shade, white, 0.84 + 0.16 * Math.sin(y * 52)),
  });
  // The front flap that buttons across, with a red edge.
  patch(s, {
    nu: 7,
    nv: 11,
    on: (u, v) => {
      const y = lerp(0.792, 1.405, v);
      return shape.front(
        lerp(-0.082 - 0.02 * v, 0.082 + 0.012 * v, u) * lerp(1, 0.72, smooth(0.86, 1, v)),
        y,
      );
    },
    out: flatOut,
    thick: 0.007,
    rig,
    paint: (u, v) => {
      const e = Math.min(u, 1 - u);
      return e < 0.03
        ? red
        : dim(white, 0.9 + 0.1 * smooth(0.03, 0.12, e) + 0.03 * Math.sin(v * 40));
    },
  });
  for (let i = 0; i < 5; i++)
    for (const sign of [-1, 1]) {
      const y = lerp(0.92, 1.345, i / 4);
      const p = add(shape.front(sign * lerp(0.05, 0.062, i / 4), y), [0, 0, 0.0095]);
      button(s, p, unit([sign * 0.15, 0.1, 1]), 0.0105, rgb('#2a2324'), rig, { rough: 0.35 });
    }
  // Standing collar, crossed in front.
  for (const k of [1, -1])
    s.surface({
      nu: 18,
      nv: 3,
      look: CLOTH,
      rig: BONE.chest,
      toward: (p) => [p[0] * k, 0, (p[2] + 0.008) * k],
      paint: (_u, v) => (v > 0.86 ? red : dim(white, 0.96)),
      at: (u, v) => {
        const a = lerp(-0.16, Math.PI * 2 - 0.1, u);
        const wrap = 0.004 * (1 - u);
        const r =
          0.0765 +
          wrap +
          0.006 * v +
          (k > 0 ? 0.0045 * Math.sqrt(Math.max(0, 1 - (v * 2 - 1) ** 4)) : 0);
        const dip = 0.008 * bell(Math.atan2(Math.sin(a), Math.cos(a)), 0.4) * v;
        return [
          Math.sin(a) * r * 1.04,
          1.418 + 0.05 * v - 0.014 * Math.cos(a) - dip,
          Math.cos(a) * r - 0.006,
        ];
      },
    });
}

function towel(s: Sculptor): void {
  const x = 0.125;
  patch(s, {
    nu: 6,
    nv: 17,
    on: (u, v) => {
      const from: V3 = [x, 1.31, 0];
      const across = (u - 0.5) * 0.085;
      if (v < 0.27) {
        const y = lerp(1.06, 1.31, v / 0.27);
        return add(shape.front(x * 0.93 + across, y), [0, 0, 0.005 + 0.004 * Math.cos(u * 14)]);
      }
      if (v > 0.8) {
        const y = lerp(1.31, 1.13, (v - 0.8) / 0.2);
        return add(shape.back(x * 0.93 + across, y), [0, 0, -0.005 - 0.004 * Math.cos(u * 14)]);
      }
      const t = lerp(0, Math.PI, (v - 0.27) / 0.53);
      return add(
        shape.cast(add(from, [across - 0.009 * Math.sin(t), 0, 0]), [0, Math.sin(t), Math.cos(t)]),
        [0, 0.005, 0.004 * Math.cos(u * 14) * Math.cos(t)],
      );
    },
    out: (p) => unit([p[0] * 0.2, Math.max(0, p[1] - 1.33) * 14, p[2]]),
    thick: 0.009,
    paint: (u, v) => {
      const band =
        [0.05, 0.09, 0.93].some((q) => Math.abs(v - q) < 0.012) ||
        Math.abs(u - 0.14) < 0.04 ||
        Math.abs(u - 0.86) < 0.04;
      return band ? rgb('#2f6f8a') : rgb('#f0dfbd');
    },
    rig: (p) => [
      [BONE.chest, 0],
      [BONE.breath, 0.4 * smooth(0, 0.1, p[2])],
    ],
  });
}

const MOUTH = { y: -0.82, w: 0.37 };

/** How far inside the beard a point on the skin lies; below 0 it is bare. */
function beard(p: V3): number {
  const ax = Math.abs(p[0]);
  const top = lerp(-0.62, 0.02, smooth(0.42, 1.05, ax));
  const back = lerp(0.25, -0.1, smooth(-1.1, -0.5, p[1]));
  let d = smin(top - p[1], p[2] - back, 0.12);
  if (p[2] < 0.3) return d;
  const middle = MOUTH.y + 0.15 - 0.17 * (ax / 0.42) ** 2;
  d = smax(d, smin(0.07 - Math.abs(p[1] - middle), 0.52 - ax, 0.05), 0.08);
  const lips = Math.hypot(ax / (MOUTH.w * 1.0), (p[1] - MOUTH.y + 0.02) / 0.13);
  return Math.min(d, (lips - 1) * 0.15);
}

/** Height of the hairline at an angle from the front. */
function hairEdge(a: number): number {
  const t = Math.abs(Math.atan2(Math.sin(a), Math.cos(a)));
  const forehead = lerp(0.84, 0.9, smooth(0.2, 0.62, t));
  const temple = lerp(forehead, 0.12, smooth(0.66, 1.12, t));
  return lerp(temple, -0.42, smooth(1.75, 2.4, t)) - 0.32 * bell(t - 1.36, 0.22);
}

/** Flat on top with soft corners, short and faded at the sides. */
function flatTop(s: Sculptor, h: Head): void {
  const top = 1.66;
  const round = 0.27;
  const skinAt = (a: number, y: number): number => {
    let r = 1.35;
    for (let i = 0; i < 10; i++) r -= h.distance([Math.sin(a) * r, y, Math.cos(a) * r]);
    return Math.max(0, r);
  };
  const square = (a: number): number => {
    const x = Math.abs(Math.sin(a)) / 0.99;
    const z = Math.abs(Math.cos(a)) / (Math.cos(a) > 0 ? 0.93 : 1.08);
    return Math.pow(x ** 3.4 + z ** 3.4, -1 / 3.4);
  };
  const crown = (box: number): number => top - 0.05 * ((box - round) / box) ** 2;
  const coil = (p: V3): number => crinkle(p, 0.085);
  s.surface({
    nu: s.quality > 1.5 ? 40 : 44,
    nv: s.quality > 1.5 ? 24 : 24,
    closed: true,
    look: { rough: 0.85, skin: 0.1 },
    rig: BONE.head,
    toward: (p) => add(p, [0, -0.6, 0]),
    at: (u, v) => {
      const a = u * Math.PI * 2 + Math.PI;
      const box = square(a);
      const dir: V3 = [Math.sin(a), 0, Math.cos(a)];
      if (v < 0.25) {
        const k = Math.max(0.004, v / 0.25) * (box - round);
        const p = add([0, top - 0.05 * (k / box) ** 2, 0], dir, k);
        return add(p, [0, 1, 0], 0.025 * coil(p));
      }
      if (v < 0.5) {
        const t = ((v - 0.25) / 0.25) * Math.PI * 0.5;
        const p = add(
          [0, crown(box) - round + round * Math.cos(t), 0],
          dir,
          box - round + round * Math.sin(t),
        );
        return add(p, unit(add([0, Math.cos(t), 0], dir, Math.sin(t))), 0.025 * coil(p));
      }
      const t = (v - 0.5) / 0.5;
      const low = hairEdge(a);
      const y = lerp(crown(box) - round, low, t);
      const short = skinAt(a, y) + lerp(0.045, -0.025, smooth(0.7, 1, t));
      const r = lerp(short, box, smooth(0, 0.4, y - low) * smooth(0.55, 1.15, y));
      const p = add([0, y, 0], dir, r);
      return add(p, dir, 0.022 * coil(p) * smooth(1, 0.75, t));
    },
    paint: (_u, _v, p) => {
      const hairy = mix(black, rgb('#4d3c36'), 0.3 + 0.35 * coil(p));
      const fade = smooth(0.85, 0.05, p[1]) * smooth(0.5, 0.8, Math.abs(p[0]));
      return mix(hairy, dim(skin, 0.4), 0.8 * fade);
    },
  });
}

export const baptiste: Person = {
  seed: 41,
  headAt: [0, 1.638, 0.015],
  headSize: 0.106,
  neckAt: [0, 1.43, -0.002],
  girth: 0.105,
  stance,
  tint: (p) => {
    const a = Math.atan2(p[0], p[2]);
    const scalp = 0.62 * smooth(-0.12, 0.1, p[1] - hairEdge(a));
    const stubble = 0.95 * smooth(-0.11, 0.02, beard(p));
    return [mix(skin, black, 0.85), Math.max(scalp, stubble)];
  },
  face: {
    skull: [1.1, 1.08, 1.14],
    jaw: { r: [0.93, 0.8, 0.88], y: -0.56, z: 0.13 },
    chin: { r: 0.25, y: -1.2, z: 0.62, spread: 0.12 },
    cheek: { r: 0.39, x: 0.54, y: -0.34, z: 0.61 },
    browRidge: 0.05,
    nose: { top: 0.06, tip: -0.39, out: 0.25, r: 0.17, bridge: 0.115, wing: 0.19, hook: -0.01 },
    eye: {
      x: 0.42,
      y: 0.04,
      r: 0.28,
      deep: 0.77,
      up: 0.58,
      low: 0.5,
      tilt: 0.04,
      iris: rgb('#5a3214'),
      irisSize: 0.62,
      lash: 0.024,
      shadow: rgb('#5a2f20'),
    },
    mouth: {
      ...MOUTH,
      smile: 0.085,
      skew: 0.02,
      upper: 0.06,
      lower: 0.082,
      lip: rgb('#a35a4a'),
    },
    ear: { r: 0.24, y: -0.1, z: -0.06, out: 0.06 },
    creases: [{ a: [0.35, -0.48], b: [0.52, -0.72], width: 0.045, depth: 0.018 }],
    skin: { base: skin, blush: pink, blushAmount: 0.5 },
  },
  hair: (s, h) => {
    brows(s, h, {
      points: [
        [-0.8, 1.3],
        [-0.1, 1.55],
        [0.6, 1.55],
        [1.15, 1.2],
      ],
      thick: 0.066,
      deep: 0.055,
      root: black,
      tip: rgb('#2a1f1c'),
      skew: 0.3,
    });
    flatTop(s, h);
    s.surface({
      nu: s.quality > 1.5 ? 44 : 50,
      nv: s.quality > 1.5 ? 29 : 34,
      look: { rough: 0.8, skin: 0.1 },
      rig: (p) => [
        [BONE.head, 0],
        [
          BONE.mouth[p[0] > 0 ? 1 : 0],
          0.7 * bell(Math.hypot(Math.abs(p[0]) - 0.37, p[1] + 0.82), 0.26),
        ],
      ],
      toward: (p) => p,
      at: (u, v) => {
        const a = (u - 0.5) * Math.PI * 1.06;
        const b = lerp(0.44, 0.985, v) * Math.PI;
        const d: V3 = [Math.sin(a) * Math.sin(b), Math.cos(b), Math.cos(a) * Math.sin(b)];
        const p = add([0, 0.1, 0], d, h.reach(d));
        const m = beard(p);
        const thick = m > 0 ? 0.08 * (1 - Math.exp(-m / 0.06)) : Math.max(-0.14, m * 1.5);
        return add(p, d, thick + 0.02 * smooth(0, 0.12, m) * crinkle(p, 0.075));
      },
      paint: (_u, _v, p) => mix(black, rgb('#44332d'), 0.4 + 0.45 * crinkle(p, 0.075)),
    });
  },
  body: (s) => {
    neck(s, [0, 1.4, -0.012], [0, 1.56, -0.01], [0.064, 0.062], skin);
    jacket(s);
    towel(s);
    const cloth = (_u: number, v: number): Rgb => mix(shade, white, 0.86 + 0.14 * Math.sin(v * 40));
    for (const side of [0, 1] as const) {
      arm(s, stance, side, { r: SLEEVE, suit: shape, to: 0.6, paint: cloth, folds: 0.006, nv: 8 });
      arm(s, stance, side, {
        r: [0.05, 0.043, 0.0285],
        from: 0.5,
        to: 1.02,
        paint: skin,
        look: { rough: 0.5, skin: 1 },
        folds: 0,
        nv: 5,
      });
      cuff(s, stance, side, {
        t: 0.6,
        half: 0.025,
        r: 0.0535,
        paint: (_u, v) => (v > 0.7 ? red : white),
      });
      cuff(s, stance, side, { t: 0.565, half: 0.014, r: 0.056, paint: white });
    }
    hand(
      s,
      stance,
      0,
      { dir: [0.1, -1, 0.15], palm: [1, 0, -0.1], bend: [0.25, 0.32, 0.38, 0.42] },
      skin,
      palm,
    );
    hand(
      s,
      stance,
      1,
      {
        dir: [-0.62, -0.52, 0.5],
        palm: [-0.62, 0.1, -0.7],
        bend: [0.16, 0.2, 0.24, 0.3],
        thumb: 0.1,
      },
      skin,
      palm,
    );
    const checks = (p: V3): Rgb => {
      const a = Math.floor(Math.atan2(p[2], Math.abs(p[0]) - 0.11) * 5);
      const b = Math.floor(p[1] * 45);
      return (a + b) % 2 ? check : rgb('#5a5f6b');
    };
    legs(s, stance, {
      top: 0.82,
      r: [0.094, 0.08, 0.075],
      paint: (_u, _v, p) => (s.quality > 1.5 ? checks(p) : check),
    });
    shoes(s, stance, {
      len: 0.17,
      wide: 0.053,
      tall: 0.085,
      upper: rgb('#2b2726'),
      sole: rgb('#e6dccb'),
      look: { rough: 0.6 },
      turn: [-0.3, 0.2],
    });
  },
  card: {
    yaw: -13,
    pitch: 2,
    roll: -4,
    gaze: [8, 0],
    turn: -16,
    smile: 0.75,
    lids: 0.06,
    brows: [0.05, 0.5],
    aim: 0.002,
    span: 0.5,
  },
  habit: { fist: { side: 0, arm: [-14, 0, -10], fore: [-92, 0, 14] } },
};
