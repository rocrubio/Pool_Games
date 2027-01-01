import {
  arm,
  belt,
  button,
  collar,
  cuff,
  flatOut,
  hand,
  neck,
  patch,
  shoes,
  suitRig,
  trousers,
  Trunk,
  trunk,
  type LegShape,
  type Slice,
  type Stance,
} from './body';
import { brows, crinkle, hairline, lift, lock, mass, onSkin, scatter } from './hair';
import type { Face, Head } from './head';
import { CLOTHES, EYE_COLOURS, HAIR_COLOURS, SKINS, type AvatarLook } from './look';
import {
  add,
  bell,
  clamp,
  dim,
  hash,
  lerp,
  mix,
  mixV,
  rgb,
  smooth,
  unit,
  type Rgb,
  type V3,
} from './maths';
import { bob } from './people/noor';
import type { Person } from './person';
import { BONE } from './rig';
import { CLOTH, GOLD, SKIN, type Look, type Rig, type Sculptor } from './sculpt';

const HEAD = 0.107;
const LEGS: LegShape = { top: 0.79, r: [0.092, 0.073, 0.064] };
const SLEEVE = [0.054, 0.047, 0.042] as const;
const KNIT: Look = { rough: 0.95, glow: -0.25 };

/** Widths of the body: shoulders, chest in front, waist, hips. */
const BUILD = {
  slim: [0.95, 0.94, 0.9, 0.96],
  medium: [1, 1, 1, 1],
  broad: [1.1, 1.14, 1.18, 1.06],
  curvy: [0.93, 1.14, 0.9, 1.1],
} as const;

function trunkOf(look: AvatarLook, stance: Stance): Trunk {
  const [shoulder, chest, waist, hip] = BUILD[look.build];
  const loose = look.top === 'hoodie' ? 1.09 : look.top === 'jumper' ? 1.04 : 1;
  const row = (y: number, x: number, front: number, back: number, kx: number, kf = kx): Slice => ({
    y,
    x: x * kx * loose,
    front: front * kf * loose,
    back: back * (kx * 0.5 + 0.5) * loose,
  });
  return new Trunk(
    [
      { y: 0.655, x: 0.03, front: 0.034, back: 0.038 },
      { y: 0.7, x: 0.11, front: 0.068, back: 0.074 },
      row(0.77, 0.152, 0.092, 0.104, hip),
      row(0.86, 0.16, 0.103, 0.116, hip),
      row(0.97, 0.146, 0.101, 0.094, waist),
      row(1.09, 0.157, 0.112, 0.098, lerp(waist, shoulder, 0.5), chest),
      row(1.2, 0.166, 0.114, 0.108, shoulder, chest),
      row(1.3, 0.155, 0.09, 0.102, shoulder),
      { y: 1.352, x: 0.11, front: 0.066, back: 0.082 },
      { y: 1.392, x: 0.064, front: 0.056, back: 0.061 },
    ],
    (a, y) => 0.003 * Math.sin(y * 52 + 2.2 * Math.sin(a + 0.5)) * bell(y - 0.96, 0.11),
  ).join(stance, SLEEVE, LEGS);
}

const stanceOf = (look: AvatarLook): Stance => {
  const w = 0.157 * BUILD[look.build][0];
  return {
    hips: [0, 0.87, 0],
    chest: [0, 1.11, 0],
    shoulder: [
      [-w, 1.283, -0.01],
      [w, 1.283, -0.01],
    ],
    wrist: [
      [-w - 0.072, 0.835, 0.045],
      [w + 0.072, 0.835, 0.045],
    ],
    point: [
      [-0.5, 0, -0.9],
      [0.5, 0, -0.9],
    ],
    upper: 0.25,
    lower: 0.228,
    foot: [
      [-0.098, 0.055, 0],
      [0.098, 0.055, 0],
    ],
    walks: true,
  };
};

function faceOf(look: AvatarLook, skin: Rgb, blush: Rgb): Face {
  const shape = {
    round: { jaw: 0.96, tall: 0.76, chin: -1.12, r: 0.25, spread: 0.06, cheek: 0.42, ridge: 0 },
    oval: { jaw: 0.84, tall: 0.8, chin: -1.2, r: 0.22, spread: 0.04, cheek: 0.37, ridge: 0.01 },
    square: { jaw: 0.97, tall: 0.8, chin: -1.18, r: 0.26, spread: 0.14, cheek: 0.37, ridge: 0.05 },
  }[look.face];
  return {
    skull: [1.1, 1.1, 1.15],
    jaw: { r: [shape.jaw, shape.tall, 0.87], y: -0.54, z: 0.13 },
    chin: { r: shape.r, y: shape.chin, z: 0.62, spread: shape.spread },
    cheek: { r: shape.cheek, x: 0.55, y: -0.34, z: 0.61 },
    browRidge: shape.ridge,
    nose: { top: 0.07, tip: -0.39, out: 0.27, r: 0.155, bridge: 0.105, wing: 0.15, hook: 0 },
    eye: {
      x: 0.415,
      y: 0.04,
      r: 0.272,
      deep: 0.76,
      up: 0.56,
      low: 0.48,
      tilt: 0.06,
      iris: rgb(EYE_COLOURS[look.eyes]),
      irisSize: 0.62,
      lash: 0.026,
      shadow: mix(skin, rgb('#6b2f28'), 0.3),
    },
    mouth: {
      y: -0.82,
      w: 0.35,
      smile: 0.08,
      skew: 0.015,
      upper: 0.055,
      lower: 0.078,
      lip: mix(skin, rgb('#a03a3c'), 0.5),
    },
    ear: { r: 0.235, y: -0.1, z: -0.05, out: 0.06 },
    creases: [{ a: [0.34, -0.48], b: [0.49, -0.72], width: 0.045, depth: 0.013 }],
    skin: { base: skin, blush, blushAmount: 0.48 },
  };
}

// --- on the head ---------------------------------------------------------------------------

function beardAt(p: V3): number {
  const ax = Math.abs(p[0]);
  const top = lerp(-0.62, 0.0, smooth(0.42, 1.05, ax));
  let d = Math.min(top - p[1], p[2] - lerp(0.25, -0.1, smooth(-1.1, -0.5, p[1])));
  if (p[2] < 0.3) return d;
  const middle = -0.67 - 0.17 * (ax / 0.42) ** 2;
  d = Math.max(d, Math.min(0.07 - Math.abs(p[1] - middle), 0.48 - ax));
  return Math.min(d, (Math.hypot(ax / 0.38, (p[1] + 0.84) / 0.14) - 1) * 0.15);
}

function beards(s: Sculptor, h: Head, look: AvatarLook, dark: Rgb, light: Rgb): void {
  if (look.beard === 'full')
    s.surface({
      nu: 46,
      nv: 30,
      look: { rough: 0.8, skin: 0.1 },
      rig: (p) => [
        [BONE.head, 0],
        [
          BONE.mouth[p[0] > 0 ? 1 : 0],
          0.5 * smooth(0.05, 0.4, Math.abs(p[0])) * smooth(0.3, 0.8, p[2]),
        ],
      ],
      toward: (p) => p,
      at: (u, v) => {
        const a = (u - 0.5) * Math.PI * 1.25;
        const b = lerp(0.46, 0.93, v) * Math.PI;
        const dir: V3 = [Math.sin(a) * Math.sin(b), Math.cos(b), Math.cos(a) * Math.sin(b)];
        const skin = lift(h, dir, 0);
        const k = clamp(beardAt(skin) * 0.9, -0.16, 0.1);
        return add(skin, dir, k + (k > 0 ? 0.03 * crinkle(skin, 0.07) : -0.02));
      },
      paint: (_u, _v, p) => mix(dark, light, 0.55 + 0.25 * crinkle(p, 0.07)),
    });
  if (look.beard !== 'moustache') return;
  for (const sign of [-1, 1])
    for (let i = 0; i < 7; i++) {
      const t = i / 6;
      const r = (k: number): number => hash(i + (sign > 0 ? 30 : 0), k) - 0.5;
      const x0 = lerp(0.02, 0.16, t);
      const x2 = lerp(0.2, 0.46, t) + 0.03 * r(1);
      lock(
        s,
        {
          path: [
            onSkin(h, sign * x0, -0.5 - 0.02 * t, -0.02),
            onSkin(h, sign * lerp(x0, x2, 0.5), lerp(-0.63, -0.58, t), 0.06),
            onSkin(h, sign * x2, lerp(-0.76, -0.7, t), 0.03),
          ],
          width: 0.07,
          thick: 0.05,
          root: dark,
          tip: mix(dark, light, 0.6),
          ends: [0.7, 0.14],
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
}

function hairOf(s: Sculptor, h: Head, look: AvatarLook, dark: Rgb, light: Rgb): void {
  const inside = (d: V3): number => hairline(d, 0.56, 1.0, -0.6);
  const strand = (p: V3): number => 0.5 + 0.5 * Math.sin(p[0] * 38 + 5 * Math.sin(p[2] * 3 + p[1]));
  const sleek = (thick: number, top = 0.56, grow = 0.9): void =>
    mass(s, h, {
      to: 0.78,
      nu: 46,
      nv: 20,
      thick: (d) =>
        clamp(hairline(d, top, 1.0, -0.58) * grow, -0.12, thick) + 0.008 * strand(d) * 1.2,
      paint: (p) => mix(dark, light, 0.25 + 0.5 * strand(p) * smooth(-0.3, 0.9, p[1])),
    });
  switch (look.hair) {
    case 'none':
      return;
    case 'crop':
      return mass(s, h, {
        to: 0.76,
        nu: 46,
        nv: 20,
        look: { rough: 0.8, skin: 0.1 },
        thick: (d) =>
          clamp(inside(d) * 0.7, -0.12, 0.06 + 0.1 * smooth(0.55, 0.95, d[1])) +
          0.035 * crinkle(d, 0.12),
        paint: (p) => mix(dark, light, 0.3 + 0.5 * crinkle(p, 0.12)),
      });
    case 'swept': {
      sleek(0.09);
      // Long locks combed from the parting over to their left.
      for (let i = 0; i < 15; i++) {
        const t = i / 14;
        const z = lerp(0.72, -0.75, t);
        const r = (k: number): number => hash(i, k) - 0.5;
        const at = (x: number, y: number, k: number): V3 => lift(h, unit([x, y, z]), k);
        lock(s, {
          path: [
            at(-0.5, 0.86, 0.06),
            at(-0.12 + 0.1 * r(1), 1.0, 0.24 - 0.1 * t),
            at(0.45, 0.82, 0.2 - 0.06 * t),
            at(0.86 + 0.1 * r(2), 0.42, 0.08),
          ],
          width: 0.15,
          thick: 0.075,
          root: dark,
          tip: mix(dark, light, 0.75 + 0.5 * r(3)),
          ends: [0.5, 0.16],
          nv: 7,
        });
      }
      return;
    }
    case 'curls': {
      mass(s, h, {
        to: 0.8,
        look: { rough: 0.8, skin: 0.2 },
        thick: (d) => clamp(inside(d) * 1.1, -0.12, 0.13) + 0.06 * crinkle(d, 0.2),
        paint: (p) => mix(dim(dark, 0.7), dark, 0.5 + 0.5 * crinkle(p, 0.2)),
      });
      const spots = scatter(s.quality > 1 ? 130 : 84, (d) => inside(d) > 0.08);
      spots.forEach((d, i) => {
        const r = (k: number): number => hash(i, k);
        s.ball(
          lift(h, d, 0.1 + 0.08 * r(1)),
          [0.17 + 0.06 * r(2), 0.15 + 0.06 * r(3), 0.17],
          mix(dark, light, 0.35 + 0.6 * r(4)),
          { rough: 0.6, skin: 0.2 },
          BONE.head,
          7,
          5,
        );
      });
      return;
    }
    case 'afro':
      return mass(s, h, {
        to: 0.8,
        nu: 40,
        nv: 22,
        look: { rough: 0.9, skin: 0.1 },
        thick: (d) =>
          clamp(hairline(d, 0.58, 1.05, -0.55) * 1.7, -0.12, 0.5) + 0.09 * crinkle(d, 0.1),
        paint: (p) => mix(dark, light, 0.25 + 0.55 * crinkle(p, 0.13)),
      });
    case 'bob':
      return bob(s, h, dark, light);
    case 'bun':
      sleek(0.085, 0.6);
      s.ball(
        [0, 1.5, -0.3],
        [0.36, 0.34, 0.36],
        (u, v) => mix(dark, light, 0.4 + 0.3 * Math.sin(u * 40 + v * 9)),
        { rough: 0.5, skin: 0.2 },
        BONE.head,
        16,
        10,
      );
      return;
    case 'tail':
      sleek(0.085, 0.6);
      for (let i = 0; i < 7; i++) {
        const a = (i / 7) * Math.PI * 2;
        const [x, y] = [0.1 * Math.cos(a), 0.1 * Math.sin(a)];
        lock(
          s,
          {
            path: [
              [x * 0.5, 0.62 + y * 0.5, -1.05],
              [x * 1.5, 0.6 + y, -1.5],
              [x * 2, -0.1 + y, -1.72],
              [x * 1.6, -0.95 + 0.1 * hash(i), -1.5],
            ],
            width: 0.15,
            thick: 0.12,
            root: dark,
            tip: light,
            ends: [0.55, 0.12],
            nv: 9,
          },
          () => [0.1, 0.2, -1],
        );
      }
      s.ball(
        [0, 0.62, -1.12],
        [0.15, 0.15, 0.1],
        rgb(CLOTHES[look.topColour]),
        CLOTH,
        BONE.head,
        10,
        6,
      );
      return;
    case 'beanie': {
      const wool = rgb(CLOTHES[look.topColour]);
      mass(s, h, {
        to: 0.78,
        look: { rough: 0.8, skin: 0.1 },
        thick: (d) => clamp(inside(d) * 0.7, -0.12, 0.07) + 0.03 * crinkle(d, 0.12),
        paint: (p) => mix(dark, light, 0.3 + 0.4 * crinkle(p, 0.12)),
      });
      const edge = (d: V3): number => d[1] - lerp(0.42, 0.18, smooth(0.6, -0.8, d[2]));
      mass(s, h, {
        to: 0.56,
        nu: 44,
        nv: 18,
        look: KNIT,
        thick: (d) =>
          edge(d) < -0.05
            ? -0.1
            : 0.14 +
              0.06 * bell(edge(d) - 0.06, 0.09) +
              0.12 * smooth(0.5, 1, d[1]) +
              0.014 * Math.cos(Math.atan2(d[0], d[2]) * 30),
        paint: (p) => dim(wool, 0.78 + 0.22 * Math.cos(Math.atan2(p[0], p[2]) * 30)),
      });
    }
  }
}

function glasses(s: Sculptor, h: Head, look: AvatarLook): void {
  if (look.glasses === 'none') return;
  const { eye } = h.face;
  const square = look.glasses === 'square';
  const metal: Look = square ? { rough: 0.3 } : GOLD;
  const paint = rgb(square ? '#2a1a16' : '#d8a548');
  const z = h.front(eye.x, eye.y - 0.1)[2] + 0.13;
  const r = square ? 0.33 : 0.335;
  for (const sign of [-1, 1]) {
    const path = Array.from({ length: 17 }, (_, i): V3 => {
      const a = (i / 16) * Math.PI * 2;
      const [c, n] = [Math.cos(a), Math.sin(a)];
      const k = square ? Math.pow(Math.abs(c) ** 5 + Math.abs(n * 1.18) ** 5, -0.2) : 1;
      const x = eye.x + c * r * k;
      return [sign * x, eye.y - 0.02 + n * r * k, z - 0.16 * Math.max(0, x - 0.45)];
    });
    s.tube({
      path,
      r: () => (square ? 0.026 : 0.014),
      nu: 5,
      nv: 20,
      paint,
      look: metal,
      rig: BONE.head,
    });
    s.tube({
      path: [
        [sign * (eye.x + r), eye.y + 0.08, z - 0.06],
        [sign * 0.99, eye.y + 0.1, z - 0.42],
        [sign * 1.04, eye.y + 0.06, 0.05],
      ],
      r: () => (square ? 0.022 : 0.012),
      nu: 5,
      nv: 5,
      paint,
      look: metal,
      rig: BONE.head,
    });
  }
  s.tube({
    path: [
      [-(eye.x - r), eye.y + 0.04, z],
      [0, eye.y + 0.09, z + 0.04],
      [eye.x - r, eye.y + 0.04, z],
    ],
    r: () => (square ? 0.024 : 0.013),
    nu: 5,
    nv: 4,
    paint,
    look: metal,
    rig: BONE.head,
  });
}

// --- clothes -------------------------------------------------------------------------------

const TURN = Math.PI / 180;

/** Its own pieces of cloth over the shirt, so that the edges stay sharp: fronts, back, buttons. */
/** Up to here a waistcoat goes all the way round. */
const ARMPIT = 1.16;

function waistcoat(s: Sculptor, shape: Trunk, colour: Rgb, rig: Rig): void {
  const neckline = (y: number): number => lerp(-0.011, 0.064, smooth(1.065, 1.36, y) ** 0.8);
  const armhole = (y: number): number => lerp(91, 56, smooth(1.1, 1.21, y));
  for (const sign of [-1, 1])
    for (const back of [false, true]) {
      /** Across from the middle to the arm, and from the hem up to the top of the shoulder. */
      const on = (u: number, v: number): V3 => {
        const y = lerp(0.846, 1.335, Math.min(1, v / 0.86));
        const over = smooth(0.8, 1, v);
        const inner = back ? -1 : Math.atan2(neckline(y), 0.1) / TURN;
        // The back reaches round the neck to meet the fronts on the shoulder.
        const round = back ? clamp(u / 0.6) : 1;
        const a = lerp(lerp(inner, armhole(y), u), lerp(-1, 93, round), over) * TURN;
        const strap = back ? clamp((u - 0.6) / 0.4) : u;
        const high = lerp(y, lerp(lerp(1.374, 1.384, round), 1.35, strap), over);
        const from: V3 = [0, high, 0];
        const dir: V3 = [sign * Math.sin(a), 0, (back ? -1 : 1) * Math.cos(a)];
        // Under the arm the cloth stays with the chest and does not follow the sleeve.
        const sleeve = smooth(1.15, 1.25, y) * (1 - over);
        return mixV(shape.cast(from, dir, false), shape.cast(from, dir), sleeve);
      };
      patch(s, {
        nu: 9,
        nv: 20,
        on,
        out: (p) => shape.normal(p),
        thick: sign > 0 && !back ? 0.0085 : 0.0065,
        paint: (u, v) => {
          const hem = Math.min(back ? 1 : u * 1.6, (1 - u) * 1.6, v * 3);
          return dim(colour, (back ? 0.86 : 1) * (0.74 + 0.26 * smooth(0.02, 0.12, hem)));
        },
        rig,
      });
      if (back) continue;
      patch(s, {
        nu: 4,
        nv: 2,
        on: (u, v) => shape.front(sign * lerp(0.05, 0.1, u), lerp(0.93, 0.944, v) + 0.006 * u),
        out: (p) => shape.normal(p),
        thick: 0.0115,
        paint: dim(colour, 0.72),
        rig,
      });
    }
  for (let i = 0; i < 4; i++)
    button(
      s,
      add(shape.front(0.006, lerp(0.885, 1.065, i / 3)), [0, 0, 0.0095]),
      [0, 0, 1],
      0.0068,
      rgb('#e0b35a'),
      rig,
      GOLD,
    );
}

function clothe(s: Sculptor, look: AvatarLook, stance: Stance, shape: Trunk, skin: Rgb): void {
  const colour = rgb(CLOTHES[look.topColour]);
  const white = rgb('#e8dfce');
  const rig = suitRig(stance, LEGS.top);
  const wave = (c: Rgb, y: number): Rgb => dim(c, 0.92 + 0.08 * Math.sin(y * 46));
  const rib = (u: number, n: number): Rgb =>
    dim(colour, 0.84 + 0.16 * Math.cos(u * Math.PI * 2 * n));
  const { top } = look;
  const vest = top === 'waistcoat';
  const body = (a: number, y: number, p: V3): Rgb => {
    if (top === 'jumper') return rib(a / (Math.PI * 2), 44);
    // What the waistcoat leaves free is shirt; the border between them lies under it.
    // The two halves of the back leave a seam, so there it has the colour too.
    const back = Math.abs(Math.atan2(p[0], p[2])) > 2.3;
    return vest && y > (back ? 1.33 : ARMPIT) ? white : wave(colour, y);
  };
  trunk(s, shape, {
    nu: 28,
    nv: 15,
    low: 0.835,
    look: top === 'jumper' || top === 'hoodie' ? KNIT : CLOTH,
    rig,
    paint: body,
    lines: vest ? [ARMPIT] : [],
  });
  if (vest) waistcoat(s, shape, colour, rig);
  if (vest || top === 'shirt') {
    belt(s, shape, {
      y: 0.84,
      half: 0.016,
      thick: 0.009,
      paint: rgb('#3a2018'),
      look: { rough: 0.4 },
      rig,
    });
    s.ball(
      add(shape.front(0, 0.84), [0, 0, 0.007]),
      [0.019, 0.015, 0.006],
      rgb('#e0b35a'),
      GOLD,
      rig,
      10,
      5,
    );
    collar(s, {
      r: 0.073,
      y: 1.424,
      dip: 0.03,
      fall: 0.032,
      flare: 0.02,
      gap: 0.14,
      spread: 0.36,
      point: 0.028,
      z: -0.006,
      paint: vest ? white : dim(colour, 1.08),
    });
    const from = vest ? 1.1 : 0.86;
    patch(s, {
      nu: 6,
      nv: 12,
      on: (u, v) => shape.front((u - 0.5) * 0.03, lerp(from, 1.36, v)),
      out: flatOut,
      thick: 0.005,
      paint: vest ? dim(white, 0.97) : dim(colour, 1.1),
      rig,
    });
    for (let i = 0; i < (vest ? 3 : 6); i++)
      button(
        s,
        add(shape.front(0, lerp(vest ? 1.19 : 0.89, 1.31, i / (vest ? 2 : 5))), [0, 0, 0.007]),
        [0, 0, 1],
        0.006,
        vest ? dim(white, 0.8) : white,
        rig,
        { rough: 0.35 },
      );
  }
  if (top === 'jumper' || top === 'tee' || top === 'hoodie') {
    const thick = top === 'tee' ? 0.005 : 0.0095;
    s.tube({
      path: Array.from({ length: 15 }, (_, i): V3 => {
        const a = (i / 14) * Math.PI * 2;
        return [Math.sin(a) * 0.066, 1.385 - 0.014 * Math.cos(a), Math.cos(a) * 0.063 - 0.006];
      }),
      ref: [0, 1, 0],
      nu: 6,
      nv: 20,
      r: () => [thick, thick * 1.5],
      paint: dim(colour, 0.86),
      look: CLOTH,
      rig: BONE.chest,
    });
  }
  if (top === 'hoodie') {
    // The hood lies on the back; the strings hang in front.
    s.surface({
      nu: 24,
      nv: 7,
      look: KNIT,
      rig: BONE.chest,
      toward: (p) => [p[0], 0.4, p[2]],
      paint: (_u, v) => dim(colour, lerp(1.02, 0.7, v)),
      at: (u, v) => {
        const a = (u - 0.5) * Math.PI * 1.7 + Math.PI;
        const back = smooth(-0.2, 1, -Math.cos(a));
        const t = v * Math.PI;
        const r = 0.073 + (0.03 + 0.045 * back) * Math.sin(t * 0.5) * 1.1;
        return [
          Math.sin(a) * r * 1.12,
          1.385 - 0.02 * Math.cos(a) + 0.034 * Math.sin(t) - 0.075 * back * v,
          Math.cos(a) * r - 0.014,
        ];
      },
    });
    for (const sign of [-1, 1])
      s.tube({
        path: [0, 0.5, 1].map((t): V3 =>
          add(shape.front(sign * 0.032, lerp(1.345, 1.2, t)), [0, 0, 0.006]),
        ),
        r: () => 0.004,
        nu: 5,
        nv: 4,
        paint: white,
        look: CLOTH,
        rig,
        caps: [true, true],
      });
    patch(s, {
      nu: 7,
      nv: 5,
      on: (u, v) => shape.front(lerp(-1, 1, u) * lerp(0.105, 0.075, v), lerp(0.88, 1.01, v)),
      out: flatOut,
      thick: 0.008,
      paint: dim(colour, 0.9),
      look: KNIT,
      rig,
    });
  }
  const bare = top === 'tee';
  for (const side of [0, 1] as const) {
    if (bare)
      arm(s, stance, side, {
        r: [0.043, 0.037, 0.028],
        from: 0.2,
        paint: skin,
        look: SKIN,
        folds: 0,
      });
    arm(s, stance, side, {
      r: bare ? [0.054, 0.053, 0.05] : SLEEVE,
      suit: shape,
      to: bare ? 0.36 : 0.96,
      paint: (u, v) => (top === 'jumper' ? rib(u, 14) : wave(vest ? white : colour, v * 0.5)),
      look: top === 'jumper' || top === 'hoodie' ? KNIT : CLOTH,
    });
    if (!bare)
      cuff(s, stance, side, {
        t: 0.93,
        half: 0.019,
        r: 0.0445,
        paint: vest ? white : dim(colour, 0.84),
      });
    const sign = side ? 1 : -1;
    hand(
      s,
      stance,
      side,
      { dir: [sign * 0.06, -1, 0.16], palm: [-sign, 0, -0.1], bend: [0.28, 0.34, 0.4, 0.46] },
      skin,
      mix(skin, rgb('#c4543f'), 0.35),
    );
  }
  const cloth = rgb(CLOTHES[look.trousers]);
  trousers(s, shape, stance, {
    ...LEGS,
    waist: 0.84,
    paint: (u) => dim(cloth, Math.abs(u - 0.25) < 0.03 ? 1.15 : 0.95),
  });
  shoes(s, stance, {
    len: 0.165,
    wide: 0.05,
    tall: 0.082,
    upper: rgb(CLOTHES[look.shoes]),
    sole: rgb('#e6dcc8'),
    look: { rough: 0.5 },
    turn: [-0.14, 0.14],
  });
}

/** A player's own person: the same craft as the regulars, put together from choices. */
export function avatarPerson(look: AvatarLook): Person {
  const skin = rgb(SKINS[look.skin]);
  const pink = mix(skin, rgb('#c4543f'), 0.15 + 0.5 * clamp(skin[0]));
  const hair = rgb(HAIR_COLOURS[look.hairColour]);
  const [dark, light] = [dim(hair, 0.5), dim(hair, 1.25)];
  const stance = stanceOf(look);
  const shape = trunkOf(look, stance);
  const shadow = mix(skin, dark, 0.7);
  return {
    seed: 53,
    headAt: [0, 1.585, 0.014],
    headSize: HEAD,
    neckAt: [0, 1.38, -0.004],
    girth: 0.1,
    stance,
    legs: LEGS,
    tint: (p) => [
      shadow,
      look.beard === 'stubble' || look.beard === 'full'
        ? (look.beard === 'full' ? 0.9 : 0.5) * smooth(-0.1, 0.03, beardAt(p))
        : 0,
    ],
    face: faceOf(look, skin, pink),
    hair: (s, h) => {
      brows(s, h, {
        points: [
          [-0.8, 1.34],
          [-0.05, 1.6],
          [0.65, 1.58],
          [1.18, 1.2],
        ],
        thick: 0.055,
        deep: 0.05,
        root: dark,
        tip: mix(dark, hair, 0.5),
        skew: 0.1,
      });
      hairOf(s, h, look, dark, light);
      beards(s, h, look, dark, light);
      glasses(s, h, look);
    },
    body: (s) => {
      neck(s, [0, 1.33, -0.01], [0, 1.5, -0.006], [0.056, 0.053], skin);
      clothe(s, look, stance, shape, skin);
    },
    card: {
      yaw: 8,
      pitch: 0,
      roll: 2,
      gaze: [-4, 0],
      turn: 14,
      smile: 0.5,
      lids: 0.05,
      brows: [0.1, 0.25],
      aim: -0.03,
      span: 0.5,
    },
    habit: {},
  };
}
