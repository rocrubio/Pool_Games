import {
  arm,
  collar,
  belt,
  button,
  cuff,
  flatOut,
  hand,
  handFrame,
  trousers,
  neck,
  patch,
  shoes,
  stitched,
  Trunk,
  trunk,
  suitRig,
  trunkRig,
  type Grip,
  type Stance,
} from '../body';
import { brows, lock, onSkin } from '../hair';
import { add, bell, dim, hash, lerp, mix, rgb, smooth, unit, type Rgb, type V3 } from '../maths';
import type { Person } from '../person';
import { BONE } from '../rig';
import { CLOTH, type Sculptor } from '../sculpt';

const skin = rgb('#e8b08c');
const pink = rgb('#cf6a4e');
const black = rgb('#1d1614');
const navy = rgb('#2b3f6b');
const navyDark = rgb('#1b2847');
const orange = rgb('#ff8a2e');
const shirt = rgb('#c9dbe8');
const tie = rgb('#6b2230');
const grey = rgb('#4a4644');

const stance: Stance = {
  hips: [0, 0.86, -0.01],
  chest: [0, 1.12, -0.012],
  shoulder: [
    [-0.17, 1.278, -0.015],
    [0.17, 1.278, -0.015],
  ],
  wrist: [
    [-0.285, 0.885, 0.045],
    [0.13, 1.09, 0.265],
  ],
  point: [
    [-0.75, 0, -0.7],
    [0.75, -0.8, -0.2],
  ],
  upper: 0.25,
  lower: 0.225,
  foot: [
    [-0.13, 0.05, 0.01],
    [0.13, 0.05, 0.02],
  ],
};

const SLEEVE = [0.057, 0.05, 0.045] as const;
const LEGS = { top: 0.79, r: [0.1, 0.08, 0.075] } as const;

const shape = new Trunk(
  [
    { y: 0.655, x: 0.03, front: 0.035, back: 0.04 },
    { y: 0.7, x: 0.12, front: 0.075, back: 0.078 },
    { y: 0.77, x: 0.168, front: 0.112, back: 0.108 },
    { y: 0.86, x: 0.186, front: 0.15, back: 0.128 },
    { y: 0.97, x: 0.203, front: 0.193, back: 0.125 },
    { y: 1.08, x: 0.206, front: 0.196, back: 0.125 },
    { y: 1.19, x: 0.19, front: 0.158, back: 0.125 },
    { y: 1.29, x: 0.164, front: 0.112, back: 0.112 },
    { y: 1.345, x: 0.122, front: 0.08, back: 0.092 },
    { y: 1.385, x: 0.08, front: 0.068, back: 0.07 },
  ],
  (a, y) =>
    0.004 *
    Math.sin(y * 48 + 2.5 * Math.cos(a)) *
    bell(y - 0.92, 0.09) *
    (0.4 + Math.abs(Math.sin(a))),
).join(stance, SLEEVE, LEGS);

/** Half width of the open neck of the jacket. */
const open = (y: number): number => 0.066 * smooth(1.2, 1.37, y);

function jacket(s: Sculptor): void {
  const rig = suitRig(stance, LEGS.top);
  trunk(s, shape, {
    nv: 14,
    low: 0.84,
    look: CLOTH,
    rig,
    paint: (_a, y, p) => {
      if (y > 1.35 && p[2] > 0 && Math.abs(p[0]) < 0.075) return shirt;
      return mix(navyDark, navy, 0.75 + 0.25 * Math.sin(y * 30));
    },
  });
  belt(s, shape, {
    y: 0.845,
    half: 0.02,
    thick: 0.019,
    paint: (u) => dim(navyDark, 0.85 + 0.25 * Math.sin(u * 260)),
    look: CLOTH,
    rig,
  });
  patch(s, {
    nu: 6,
    nv: 6,
    on: (u, v) => {
      const y = lerp(1.2, 1.376, v);
      return shape.front((u - 0.5) * 2 * (open(y) + 0.006), y);
    },
    out: flatOut,
    thick: 0.003,
    paint: shirt,
    rig,
  });
  // Zip with its orange edge.
  for (const sign of [-1, 1])
    patch(s, {
      nu: 3,
      nv: 11,
      on: (u, v) => {
        const y = lerp(0.835, 1.36, v);
        return shape.front(sign * (open(y) + 0.002 + u * 0.017), y);
      },
      out: flatOut,
      thick: 0.007,
      paint: orange,
      rig,
    });
  patch(s, {
    nu: 2,
    nv: 6,
    on: (u, v) => shape.front((u - 0.5) * 0.008, lerp(0.84, 1.21, v)),
    out: flatOut,
    thick: 0.006,
    paint: rgb('#c9b27a'),
    look: { rough: 0.35, metal: 0.5, glow: 0.05 },
    rig,
  });
  for (const sign of [-1, 1])
    patch(s, {
      nu: 5,
      nv: 5,
      on: (u, v) => shape.front(sign * lerp(0.062, 0.142, u), lerp(1.13, 1.215, v)),
      out: flatOut,
      thick: 0.008,
      paint: (u, v) => (v > 0.8 ? orange : stitched(navy, navyDark)(u, v)),
      rig,
    });
  // Pass on a clip.
  patch(s, {
    nu: 3,
    nv: 4,
    on: (u, v) => add(shape.front(lerp(0.08, 0.122, u), lerp(1.085, 1.148, v)), [0, 0, 0.009]),
    out: flatOut,
    thick: 0.004,
    paint: (_u, v) => (v > 0.62 ? orange : v > 0.2 ? rgb('#f4ead8') : navy),
    look: { rough: 0.35 },
    rig,
  });
  // Collars: shirt inside, jacket outside.
  const edged = (c: Rgb, edge: Rgb) => (_u: number, v: number) => (v > 0.86 ? edge : c);
  collar(s, {
    r: 0.077,
    y: 1.418,
    dip: 0.03,
    fall: 0.03,
    flare: 0.01,
    gap: 0.1,
    spread: 0.34,
    point: 0.026,
    z: -0.004,
    paint: edged(shirt, dim(shirt, 0.86)),
  });
  collar(s, {
    r: 0.089,
    y: 1.408,
    dip: 0.03,
    fall: 0.042,
    flare: 0.045,
    gap: 0.5,
    spread: 0.2,
    point: 0.03,
    z: -0.01,
    paint: edged(navy, orange),
  });
  // Tie.
  s.ball([0, 1.352, 0.079], [0.017, 0.015, 0.012], tie, CLOTH, BONE.chest, 7, 5);
  patch(s, {
    nu: 4,
    nv: 5,
    on: (u, v) =>
      add(shape.front((u - 0.5) * lerp(0.05, 0.026, v), lerp(1.2, 1.345, v)), [0, 0, 0.002]),
    out: flatOut,
    thick: 0.007,
    paint: (u, v) => ((v * 5 + u) % 1 < 0.25 ? orange : tie),
    rig,
  });
}

const mugGrip: Grip = {
  dir: [-0.72, 0.12, 0.5],
  palm: [-0.35, 0, -0.95],
  bend: [0.62, 0.66, 0.7, 0.72],
  thumb: 0.75,
};

function mug(s: Sculptor): void {
  const { d, n } = handFrame(1, mugGrip);
  const c = add(add(stance.wrist[1], d, 0.1), n, 0.047);
  const rig = BONE.hand[1];
  const white = rgb('#f3e6d0');
  s.lathe(
    add(c, [0, -0.052, 0]),
    [0, 1, 0],
    [
      [0.0002, 0],
      [0.034, 0],
      [0.038, 0.004],
      [0.039, 0.05],
      [0.04, 0.098],
      [0.0375, 0.1],
      [0.0355, 0.097],
      [0.035, 0.086],
      [0.0002, 0.086],
    ],
    (_u, v) => (v > 0.9 ? rgb('#4a2415') : v > 0.36 && v < 0.5 ? orange : white),
    { rough: 0.25 },
    rig,
    14,
  );
  s.tube({
    path: [
      [0.036, 0.03, 0],
      [0.066, 0.026, 0.004],
      [0.066, -0.022, 0.004],
      [0.036, -0.028, 0],
    ].map((q) => add(c, q as V3)),
    r: () => [0.0065, 0.009],
    nu: 6,
    nv: 7,
    paint: white,
    look: { rough: 0.25 },
    rig,
  });
}

const beardShadow = (p: V3): number => {
  const ax = Math.abs(p[0]);
  const jaw = smooth(-0.42, -0.72, p[1] + 0.35 * smooth(0.9, 0.5, ax) * smooth(-0.9, -0.5, p[1]));
  return jaw * smooth(-0.3, 0.2, p[2]);
};

export const gus: Person = {
  seed: 23,
  headAt: [0, 1.575, 0.022],
  headSize: 0.108,
  neckAt: [0, 1.38, 0],
  girth: 0.115,
  stance,
  tint: (p) => {
    const band = smooth(0.72, 0.2, p[1]) * smooth(-0.55, -0.3, p[1]) * smooth(0.25, -0.05, p[2]);
    const beard = 0.34 * beardShadow(p);
    return band > beard ? [mix(skin, black, 0.75), band * 0.42] : [rgb('#6b5a55'), beard];
  },
  face: {
    skull: [1.14, 1.08, 1.17],
    jaw: { r: [1.02, 0.74, 0.9], y: -0.55, z: 0.12 },
    chin: { r: 0.27, y: -1.08, z: 0.62, spread: 0.09 },
    cheek: { r: 0.46, x: 0.56, y: -0.42, z: 0.6 },
    browRidge: 0.05,
    nose: { top: 0.05, tip: -0.36, out: 0.33, r: 0.21, bridge: 0.13, wing: 0.19, hook: 0.0 },
    eye: {
      x: 0.42,
      y: 0.06,
      r: 0.255,
      deep: 0.8,
      up: 0.55,
      low: 0.5,
      tilt: -0.1,
      iris: rgb('#7a4a22'),
      irisSize: 0.6,
      lash: 0.016,
      shadow: rgb('#b8705a'),
    },
    mouth: {
      y: -0.84,
      w: 0.36,
      smile: 0.07,
      skew: -0.01,
      upper: 0.05,
      lower: 0.07,
      lip: rgb('#b9604f'),
    },
    ear: { r: 0.27, y: -0.06, z: -0.08, out: 0.12 },
    creases: [
      { a: [0.36, -0.44], b: [0.58, -0.78], width: 0.045, depth: 0.03 },
      { a: [0.3, -0.24], b: [0.56, -0.3], width: 0.045, depth: 0.018 },
      { a: [0, 0.72], b: [0.42, 0.7], width: 0.03, depth: 0.012 },
      { a: [0, 0.88], b: [0.36, 0.86], width: 0.03, depth: 0.01 },
    ],
    skin: { base: skin, blush: pink, blushAmount: 0.62 },
  },
  hair: (s, h) => {
    brows(s, h, {
      points: [
        [-0.95, 1.32],
        [-0.3, 1.62],
        [0.6, 1.62],
        [1.25, 1.12],
      ],
      thick: 0.098,
      deep: 0.1,
      root: black,
      tip: rgb('#33261f'),
      skew: 0.16,
    });
    // The moustache: long locks combed out from the middle, thickest at the front.
    for (const sign of [-1, 1])
      for (let i = 0; i < 8; i++) {
        const t = i / 7;
        const r = (k: number): number => hash(i + (sign > 0 ? 30 : 0), k) - 0.5;
        const x0 = lerp(0.02, 0.17, t);
        const x2 = lerp(0.24, 0.62, t) + 0.03 * r(1);
        const y2 = lerp(-0.86, -0.74, t) + 0.04 * r(2);
        lock(
          s,
          {
            path: [
              onSkin(h, sign * x0, -0.49 - 0.02 * t, -0.02),
              onSkin(h, sign * lerp(x0, x2, 0.4), lerp(-0.62, -0.57, t), 0.09 - 0.02 * t),
              onSkin(h, sign * lerp(x0, x2, 0.78), lerp(-0.78, -0.68, t), 0.085),
              onSkin(h, sign * x2, y2, 0.05),
            ],
            width: 0.085,
            thick: 0.07,
            root: mix(black, rgb('#3a2c26'), 0.5 + r(3)),
            tip: rgb('#2a201c'),
            ends: [0.7, 0.12],
            strands: 4,
            nv: 5,
            rig: (p) => [
              [BONE.head, 0],
              [BONE.mouth[sign > 0 ? 1 : 0], 0.65 * smooth(0.1, 0.5, Math.abs(p[0]))],
            ],
          },
          () => [0, 0.1, 1],
        );
      }
  },
  body: (s) => {
    neck(s, [0, 1.33, -0.012], [0, 1.5, -0.005], [0.071, 0.071], skin);
    jacket(s);
    for (const side of [0, 1] as const) {
      arm(s, stance, side, {
        r: SLEEVE,
        suit: shape,
        to: 0.95,
        paint: (_u, v) => dim(navy, 0.9 + 0.12 * Math.sin(v * 44)),
        folds: 0.006,
      });
      cuff(s, stance, side, {
        t: 0.9,
        half: 0.021,
        r: 0.0505,
        paint: (_u, v) => (v > 0.6 ? orange : navyDark),
      });
    }
    hand(
      s,
      stance,
      0,
      { dir: [0.12, -1, 0.12], palm: [1, 0, -0.15], bend: [0.3, 0.36, 0.42, 0.46] },
      skin,
      pink,
    );
    hand(s, stance, 1, mugGrip, skin, pink);
    mug(s);
    trousers(s, shape, stance, {
      ...LEGS,
      waist: 0.848,
      paint: (u) => dim(grey, Math.abs(u - 0.25) < 0.03 ? 1.25 : 1),
    });
    shoes(s, stance, {
      len: 0.17,
      wide: 0.056,
      tall: 0.085,
      upper: rgb('#33221b'),
      sole: rgb('#16100e'),
      look: { rough: 0.45 },
      turn: [-0.28, 0.3],
    });
    const c = unit([0, 0, 1]);
    button(s, shape.front(0.098, 1.185), c, 0.007, rgb('#c9b27a'), trunkRig(stance), {
      rough: 0.35,
      metal: 0.4,
    });
  },
  card: {
    yaw: -11,
    pitch: 0,
    roll: 3,
    gaze: [6, 1],
    turn: -12,
    smile: 0.5,
    lids: 0.08,
    brows: [0.05, 0.4],
    aim: -0.035,
    span: 0.47,
  },
  habit: { fist: { side: 0, arm: [-14, 0, -10], fore: [-92, 0, 14] } },
};
