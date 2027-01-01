import {
  add,
  bell,
  clamp,
  cross,
  dim,
  dot,
  elbow,
  hermite,
  length,
  lerp,
  mix,
  noise,
  scale,
  smooth,
  stick,
  sub,
  unit,
  smin,
  mixV,
  type Rgb,
  type V3,
} from './maths';
import { BONE } from './rig';
import {
  CLOTH,
  frame,
  SKIN,
  type Look,
  type Paint,
  type Rig,
  type Sculptor,
  type Weights,
} from './sculpt';

/** A slice through the trunk: half width, depth to the front and to the back, forward shift. */
export interface Slice {
  y: number;
  x: number;
  front: number;
  back: number;
  z?: number;
}

const POWER = 2.35;

interface Limb {
  a: V3;
  b: V3;
  ra: number;
  rb: number;
  /** Width of the soft join with the trunk. */
  k: number;
}

/**
 * The trunk as a stack of slices, and everything that has to lie on it. Upper arms and legs can be
 * melted into it: all pieces then lie on one common surface and share its normals, so that no seam
 * shows between them.
 */
export class Trunk {
  readonly low: number;
  readonly high: number;
  private limbs: readonly Limb[] = [];
  private legs: ((p: V3) => number) | undefined;

  constructor(
    private readonly slices: readonly Slice[],
    /** Folds in the cloth: shift along the surface normal. */
    private readonly fold: (a: number, y: number) => number = () => 0,
  ) {
    this.low = slices[0]!.y;
    this.high = slices[slices.length - 1]!.y;
  }

  private slice(y: number): readonly [number, number, number, number] {
    const s = this.slices;
    const n = s.length - 1;
    let i = 0;
    while (i < n - 1 && y > s[i + 1]!.y) i++;
    const t = clamp((y - s[i]!.y) / (s[i + 1]!.y - s[i]!.y));
    const b = s[i]!;
    const c = s[i + 1]!;
    const a = s[i - 1] ?? b;
    const d = s[i + 2] ?? c;
    return [
      hermite(a.x, b.x, c.x, d.x, t),
      hermite(a.front, b.front, c.front, d.front, t),
      hermite(a.back, b.back, c.back, d.back, t),
      hermite(a.z ?? 0, b.z ?? 0, c.z ?? 0, d.z ?? 0, t),
    ];
  }

  join(st: Stance, sleeve: Bones3, legs?: LegShape): this {
    const e = elbows(st);
    const limbs: Limb[] = [];
    for (const i of [0, 1] as const) {
      const a = st.shoulder[i];
      limbs.push({ a, b: e[i], ra: sleeve[0], rb: sleeve[1], k: 0.05 });
    }
    this.limbs = limbs;
    if (legs) this.legs = legsDistance(st, legs);
    return this;
  }

  /** Rough distance to the trunk alone; below 0 inside. */
  private plain(p: V3): number {
    const y = clamp(p[1], this.low, this.high);
    const [x, front, back, z] = this.slice(y);
    const dz = p[2] - z;
    const q = this.at(Math.atan2(p[0] / x, dz / (dz > 0 ? front : back)), y);
    const steep = (this.slice(y + 0.004)[0] - this.slice(y - 0.004)[0]) / 0.008;
    const d = (Math.hypot(p[0], dz) - Math.hypot(q[0], q[2] - z)) / Math.hypot(1, steep);
    const over = Math.abs(p[1] - y);
    return over > 0 ? Math.hypot(Math.max(d, 0), over) : d;
  }

  /** Rough distance to the common surface; below 0 inside. */
  distance(p: V3): number {
    let d = this.plain(p);
    if (this.legs && p[1] < this.low + 0.36) d = smin(d, this.legs(p), 0.05);
    for (const l of this.limbs) d = smin(d, stick(p, l.a, l.b, l.ra, l.rb), l.k);
    return d;
  }

  normal(p: V3): V3 {
    return unit(this.slope(p));
  }

  private slope(p: V3): V3 {
    const e = 0.003;
    const along = (dir: V3): number =>
      (this.distance(add(p, dir, e)) - this.distance(add(p, dir, -e))) / (2 * e);
    return [along([1, 0, 0]), along([0, 1, 0]), along([0, 0, 1])];
  }

  private joins(p: V3): boolean {
    return this.limbs.some((l) => stick(p, l.a, l.b, l.ra, l.rb) < l.k);
  }

  /** Moves a point just under the common surface onto it. What lies deeper stays hidden. */
  private settle(p: V3): V3 {
    let q = p;
    for (let i = 0; i < 6; i++) {
      const d = this.distance(q);
      if (d < -0.06 || Math.abs(d) < 2e-4) break;
      const g = this.slope(q);
      q = add(q, g, -d / Math.max(0.3, dot(g, g)));
    }
    return q;
  }

  /** How far along the nearest limb a point lies: 0 at the joint, 1 at the end of the join. */
  private along(p: V3): number {
    let best = Infinity;
    let at = 0;
    for (const l of this.limbs) {
      const d = stick(p, l.a, l.b, l.ra, l.rb);
      if (d >= best) continue;
      best = d;
      const dir = sub(l.b, l.a);
      at = dot(sub(p, l.a), dir) / dot(dir, dir);
    }
    return at;
  }

  /**
   * Melts what was built since `from` into the common surface, as far as `share` says. Each piece
   * dives a few millimetres where the other one takes over.
   */
  melt(s: Sculptor, from: number, limb: boolean, share: (p: V3) => number = () => 1): void {
    s.bend(from, (p, n) => {
      const k = share(p);
      if (k <= 0 || !this.joins(p)) return [p, n];
      const q = this.settle(p);
      const out = unit(this.slope(q));
      const t = this.along(q);
      const dive = limb ? 0.004 * smooth(0.22, -0.1, t) : 0.006 * smooth(0.02, 0.45, t);
      return [mixV(p, add(q, out, -dive), k), unit(mixV(n, out, k))];
    });
  }

  /** `a` = 0 is the middle of the front, growing towards their left. */
  at(a: number, y: number): V3 {
    const [x, front, back, z] = this.slice(y);
    const sn = Math.sin(a);
    const cs = Math.cos(a);
    const px = Math.sign(sn) * Math.pow(Math.abs(sn), 2 / POWER);
    const pz = Math.sign(cs) * Math.pow(Math.abs(cs), 2 / POWER);
    const f = this.fold(a, y);
    return [px * (x + f), y, z + pz * ((cs > 0 ? front : back) + f)];
  }

  private inside(p: V3): boolean {
    if (p[1] > this.high || p[1] < this.low) return false;
    const [x, front, back, z] = this.slice(p[1]);
    const dz = p[2] - z;
    const a = Math.atan2(p[0] / x, dz / (dz > 0 ? front : back));
    const q = this.at(a, p[1]);
    return Math.hypot(p[0], dz) < Math.hypot(q[0], q[2] - z);
  }

  /** Where a line from inside leaves the trunk, sleeves included unless told otherwise. */
  cast(from: V3, dir: V3, sleeves = true): V3 {
    let lo = 0;
    let hi = 0.5;
    for (let i = 0; i < 15; i++) {
      const m = (lo + hi) / 2;
      if (this.inside(add(from, dir, m))) lo = m;
      else hi = m;
    }
    let p = add(from, dir, lo);
    if (sleeves && this.joins(p)) for (let i = 0; i < 6; i++) p = add(p, dir, -this.distance(p));
    return p;
  }

  front(x: number, y: number): V3 {
    return this.cast([x, y, 0], [0, 0, 1]);
  }

  back(x: number, y: number): V3 {
    return this.cast([x, y, 0], [0, 0, -1]);
  }
}

/** Joints below the head that a person has to give; the elbows follow. */
export interface Stance {
  hips: V3;
  chest: V3;
  shoulder: readonly [V3, V3];
  wrist: readonly [V3, V3];
  /** Which way each elbow points. */
  point: readonly [V3, V3];
  upper: number;
  lower: number;
  foot: readonly [V3, V3];
  /** The legs bend at the hip and the knee. Otherwise the feet stay where they are. */
  walks?: boolean;
}

type Bones3 = readonly [number, number, number];

export interface LegShape {
  /** Radius at the hip, the knee and the hem. */
  r: Bones3;
  top: number;
  hem?: number;
}

export function legJoints(st: Stance, o: LegShape, side: 0 | 1): [V3, V3, V3] {
  const sign = side ? 1 : -1;
  const f = st.foot[side];
  const top: V3 = [st.hips[0] + sign * o.r[0] * 0.8, o.top, st.hips[2] - 0.006];
  const ankle: V3 = [f[0], o.hem ?? 0.055, f[2] - 0.015];
  return [top, add(scale(add(top, ankle), 0.5), [sign * 0.004, 0.02, 0.022]), ankle];
}

/** Distance to a pair of trouser legs, with folds at the knee and the hem. */
function legsDistance(st: Stance, o: LegShape): (p: V3) => number {
  const pair = ([0, 1] as const).map((side) => legJoints(st, o, side));
  return (p) => {
    const [a, b] = pair.map(([hip, knee, hem]) => {
      const v = (hip[1] - p[1]) / (hip[1] - hem[1]);
      const turn = Math.atan2(p[2] - knee[2], p[0] - knee[0]);
      const folds =
        0.005 * smooth(0.72, 1, v) * Math.sin(v * 60 + 2 * Math.sin(turn)) +
        0.002 * bell(v - 0.5, 0.12) * Math.sin(v * 60 + turn) +
        0.003 * smooth(0.1, 0.3, v) * noise(p[0] * 14, p[1] * 9, p[2] * 14);
      const thigh = stick(p, hip, knee, o.r[0], o.r[1]);
      // The shin runs on below the hem, which stays open.
      return smin(thigh, stick(p, knee, add(hem, [0, -0.1, 0]), o.r[1], o.r[2]), 0.03) - folds;
    });
    return smin(a!, b!, 0.035);
  };
}

/** Trousers follow the hips at the top and the feet, which stand still, at the bottom. */
function legRig(st: Stance, top: number): (p: V3) => Weights {
  const high = Math.min(top, st.hips[1]);
  if (!st.walks)
    return (p) => [
      [BONE.root, 0],
      [BONE.hips, smooth(0.08, high, p[1])],
    ];
  const knee = kneeHeight(top);
  return (p) => {
    const hips = smooth(high - 0.15, high, p[1]);
    const shin = smooth(knee + 0.05, knee - 0.05, p[1]);
    const left = smooth(-0.02, 0.02, p[0] - st.hips[0]);
    const near = left > 0.5 ? 1 : 0;
    const other = Math.min(left, 1 - left) * smooth(high - 0.3, high - 0.1, p[1]);
    return [
      [BONE.thigh[near], 0],
      [BONE.hips, hips],
      [BONE.shin[near], shin],
      [BONE.thigh[1 - near]!, (1 - hips) * other],
    ];
  };
}
const kneeHeight = (top: number): number => (top + 0.055) / 2 + 0.02;

/** Trousers that belong to the trunk: moves like the legs below `top`. */
export function suitRig(st: Stance, top: number): (p: V3) => Weights {
  const above = trunkRig(st);
  const below = legRig(st, top);
  return (p) => (p[1] < Math.min(top, st.hips[1]) ? below(p) : above(p));
}

export const elbows = (s: Stance): readonly [V3, V3] => [
  elbow(s.shoulder[0], s.wrist[0], s.upper, s.lower, s.point[0]),
  elbow(s.shoulder[1], s.wrist[1], s.upper, s.lower, s.point[1]),
];

/** Cloth on the trunk moves with the hips below, the chest above, and breathes in front. */
export function trunkRig(st: Stance): (p: V3) => Weights {
  const y0 = st.hips[1];
  const y1 = st.chest[1];
  return (p) => {
    const up = smooth(lerp(y0, y1, 0.1), lerp(y0, y1, 1), p[1]);
    const breath = 0.8 * up * smooth(-0.06, 0.1, p[2]) * bell(p[1] - y1 - 0.09, 0.17);
    return [
      [BONE.chest, 0],
      [BONE.hips, 1 - up],
      [BONE.breath, breath],
    ];
  };
}

export function trunk(
  s: Sculptor,
  t: Trunk,
  o: {
    paint: (a: number, y: number, p: V3) => Rgb;
    look: Look;
    rig: Rig;
    nu?: number;
    nv?: number;
    /** Starts here instead of at the very bottom. */
    low?: number;
    /** Heights where the colour changes sharply. */
    lines?: readonly number[];
  },
): void {
  const from = s.count;
  const low = o.low ?? t.low;
  const n = s.steps(o.nv ?? 13);
  const rows = Array.from({ length: n + 1 }, (_, i) => i / n);
  for (const y of o.lines ?? []) {
    const v = (y - low) / (t.high - low);
    rows.push(v - 0.001, v + 0.001);
  }
  rows.sort((a, b) => a - b);
  s.surface({
    nu: o.nu ?? 26,
    nv: rows.length - 1,
    rows,
    closed: true,
    look: o.look,
    rig: o.rig,
    at: (u, v) => t.at((u - 0.5) * Math.PI * 2, lerp(low, t.high, v)),
    paint: (u, v, p) => o.paint((u - 0.5) * Math.PI * 2, lerp(low, t.high, v), p),
  });
  t.melt(s, from, false);
}

/** A ring of cloth lying on the trunk: belts, hems. */
export function belt(
  s: Sculptor,
  t: Trunk,
  o: { y: number; half: number; thick: number; paint: Paint; look: Look; rig: Rig },
): void {
  s.surface({
    nu: 26,
    nv: 1,
    rows: [0, 0.18, 0.5, 0.82, 1],
    closed: true,
    look: o.look,
    rig: o.rig,
    paint: o.paint,
    at: (u, v) => {
      const p = t.at((u - 0.5) * Math.PI * 2, o.y + (v - 0.5) * 2 * o.half);
      const k = o.thick * Math.pow(Math.sin(clamp(v, 0.001, 0.999) * Math.PI), 0.4) - 0.002;
      const flat = unit([p[0], 0, p[2]]);
      return add(p, flat, k);
    },
  });
}

/** A piece of cloth with thickness lying on the body: pockets, bibs, lapels, straps. */
export function patch(
  s: Sculptor,
  o: {
    /** Point on the body for (across, along). */
    on: (u: number, v: number) => V3;
    out: (p: V3) => V3;
    thick: number;
    paint: Paint;
    look?: Look;
    rig: Rig;
    nu?: number;
    nv?: number;
  },
): void {
  const pinch = (x: number): number => (1 - Math.cos(clamp(x) * Math.PI)) / 2;
  s.surface({
    nu: o.nu ?? 5,
    nv: o.nv ?? 5,
    look: o.look ?? CLOTH,
    rig: o.rig,
    toward: o.out,
    paint: (u, v, p, n) =>
      typeof o.paint === 'function' ? o.paint(pinch(u), pinch(v), p, n) : o.paint,
    at: (u, v) => {
      const a = pinch(u);
      const b = pinch(v);
      const p = o.on(a, b);
      const e = Math.min(a, 1 - a, b, 1 - b);
      return add(p, o.out(p), -0.004 + (o.thick + 0.004) * Math.sqrt(smooth(0, 0.1, e)));
    },
  });
}

/** Pieces with a stitched edge: a darker line close to the border. */
export const stitched =
  (c: Rgb, line: Rgb, at = 0.1) =>
  (u: number, v: number): Rgb => {
    const e = Math.min(u, 1 - u, v, 1 - v);
    return mix(dim(c, 0.8 + 0.2 * smooth(0, 0.05, e)), line, 0.6 * bell(e - at, 0.02));
  };

export const flatOut = (p: V3): V3 => unit([p[0], 0.15, p[2]]);

export function button(
  s: Sculptor,
  p: V3,
  out: V3,
  r: number,
  c: Rgb,
  rig: Rig,
  look?: Look,
): void {
  s.lathe(
    add(p, out, -0.002),
    out,
    [
      [r, 0],
      [r, r * 0.45],
      [r * 0.8, r * 0.7],
      [r * 0.6, r * 0.5],
      [0.0002, r * 0.5],
    ],
    c,
    look ?? { rough: 0.35 },
    rig,
    7,
  );
}

export function armRig(st: Stance, side: 0 | 1): (p: V3) => Weights {
  const a = st.shoulder[side];
  const e = elbows(st)[side];
  const w = st.wrist[side];
  const upper = unit(sub(e, a));
  const across = unit(add(upper, unit(sub(w, e))));
  return (p) => {
    const fore = smooth(-0.05, 0.05, dot(sub(p, e), across));
    const chest = (1 - fore) * 0.6 * smooth(0.07, -0.03, dot(sub(p, a), upper));
    return [
      [BONE.arm[side], 0],
      [BONE.fore[side], fore],
      [BONE.chest, chest],
    ];
  };
}

export interface Sleeve {
  /** Radius at the shoulder, elbow and end. */
  r: readonly [number, number, number];
  /** The trunk it grows out of. */
  suit?: Trunk;
  /** How far down it goes: 1 is the wrist, 0.5 the elbow. */
  to?: number;
  from?: number;
  paint: Paint;
  look?: Look;
  folds?: number;
  /** Rounds the end off (bare arms) instead of leaving it open. */
  shut?: boolean;
  nv?: number;
}

/** A sleeve, or a bare arm, following the bones. */
export function arm(s: Sculptor, st: Stance, side: 0 | 1, o: Sleeve): void {
  const a = st.shoulder[side];
  const e = elbows(st)[side];
  const w = st.wrist[side];
  const bend = (t: number): V3 => {
    const k = 0.09;
    if (t < 0.5 - k) return add(a, sub(e, a), t * 2);
    if (t > 0.5 + k) return add(e, sub(w, e), t * 2 - 1);
    const f = (t - 0.5 + k) / (2 * k);
    const p = add(a, sub(e, a), 1 - 2 * k);
    const q = add(e, sub(w, e), 2 * k);
    return add(add(scale(p, (1 - f) ** 2), e, 2 * f * (1 - f)), q, f * f);
  };
  const from = o.from ?? 0;
  const to = o.to ?? 1;
  // A sleeve starts with a round shoulder, which melts into the trunk.
  const knob = o.suit ? o.r[0] / (st.upper + st.lower) : 0;
  const along = (v: number): number => lerp(from - knob, to, v);
  const path = Array.from({ length: 17 }, (_, i) => bend(along(i / 16)));
  const folds = o.folds ?? 0.004;
  const first = s.count;
  s.tube({
    path,
    nu: s.quality > 1 ? 9 : o.suit ? 15 : 12,
    nv: o.nv ?? 11,
    caps: [!!o.suit, o.shut ?? false],
    r: (v) => {
      const t = along(v);
      return t < 0.5
        ? lerp(o.r[0], o.r[1], smooth(0, 0.5, t))
        : lerp(o.r[1], o.r[2], (t - 0.5) * 2);
    },
    bump: (ang, v) => {
      const t = along(v);
      const near = bell(t - 0.5, 0.17) + 0.5 * bell(t - 0.95, 0.12);
      return (
        folds * near * Math.sin(t * 95 + 1.6 * Math.sin(ang + side)) * (0.7 - 0.5 * Math.sin(ang))
      );
    },
    paint: o.paint,
    look: o.look ?? CLOTH,
    rig: armRig(st, side),
  });
  const upper = sub(e, a);
  o.suit?.melt(s, first, true, (p) => smooth(1, 0.7, dot(sub(p, a), upper) / dot(upper, upper)));
}

/** A rolled or stitched cuff round the arm at `t` (0 shoulder, 1 wrist). */
export function cuff(
  s: Sculptor,
  st: Stance,
  side: 0 | 1,
  o: { t: number; half: number; r: number; paint: Paint; look?: Look },
): void {
  const e = elbows(st)[side];
  const [p, q] = o.t < 0.5 ? [st.shoulder[side], e] : [e, st.wrist[side]];
  const mid = add(p, sub(q, p), o.t < 0.5 ? o.t * 2 : o.t * 2 - 1);
  const dir = unit(sub(q, p));
  s.lathe(
    add(mid, dir, -o.half),
    dir,
    [
      [o.r * 0.82, 0.002],
      [o.r * 0.98, 0],
      [o.r * 1.04, o.half * 0.5],
      [o.r * 1.04, o.half * 1.5],
      [o.r * 0.98, o.half * 2],
      [o.r * 0.8, o.half * 1.9],
    ],
    o.paint,
    o.look ?? CLOTH,
    armRig(st, side),
    s.quality > 1 ? 9 : 13,
  );
}

export interface Grip {
  /** Direction from the wrist to the knuckles. */
  dir: V3;
  /** Way the palm faces. */
  palm: V3;
  /** Bend of each finger from index to little finger: 0 straight, 1 a fist. */
  bend: readonly [number, number, number, number];
  thumb?: number;
  /** How many fingers, from the index on, can move by themselves. */
  loose?: number;
  /** Space between the fingers. */
  spread?: number;
}

const FINGERS = [
  [0.0285, 0.07, 0.0098],
  [0.0098, 0.078, 0.0102],
  [-0.009, 0.073, 0.0098],
  [-0.0265, 0.057, 0.0086],
] as const;

/** Directions of a hand: along, out of the palm, towards the thumb. */
export function handFrame(side: 0 | 1, g: Grip): { d: V3; n: V3; t: V3 } {
  const { up } = frame(g.dir, g.palm);
  const d = unit(g.dir);
  const c = cross(d, up);
  return { d, n: up, t: side ? scale(c, -1) : c };
}

export function hand(s: Sculptor, st: Stance, side: 0 | 1, g: Grip, skin: Rgb, pink: Rgb): void {
  const w = st.wrist[side];
  const k = 1.14;
  const { d, n, t } = handFrame(side, g);
  const at = (along: number, over: number, out: number): V3 =>
    add(add(add(w, d, along * k), t, over * k), n, out * k);
  s.tube({
    path: [at(-0.025, 0, 0), at(0.012, 0.001, 0), at(0.05, 0.001, 0.003), at(0.088, 0, 0.003)],
    ref: n,
    nu: 8,
    nv: 4,
    caps: [false, true],
    r: (v) => [lerp(0.024, 0.043, smooth(0, 0.6, v)) * k, lerp(0.02, 0.0165, v) * k],
    paint: skin,
    look: SKIN,
    rig: BONE.hand[side],
  });
  FINGERS.forEach(([over, len, r], i) => {
    const b = g.bend[i]!;
    let p = at(0.078, over * (1 + (g.spread ?? 0)), 0.003);
    let a = 0.12 + b * 1.25;
    const fan = over * (g.spread ?? 0) * 6;
    const path = [p];
    [0.44, 0.32, 0.24].forEach((share, j) => {
      const dir = unit(add(add(scale(d, Math.cos(a)), n, Math.sin(a)), t, fan));
      p = add(p, dir, len * share * k);
      path.push(p);
      a += b * (j === 0 ? 1.55 : 1.0) + 0.12;
    });
    s.tube({
      path,
      ref: t,
      nu: 5,
      nv: 5,
      caps: [false, true],
      r: (v) => r * k * (1.05 - 0.16 * v + 0.06 * bell(v - 0.42, 0.1)),
      paint: (_u, v) => mix(skin, pink, 0.45 * smooth(0.6, 1, v) + 0.25 * bell(v - 0.42, 0.1)),
      look: SKIN,
      rig: i < (g.loose ?? 4) ? BONE.finger[side] : BONE.hand[side],
    });
  });
  const th = g.thumb ?? 0.4;
  s.tube({
    path: [
      at(0.012, 0.02, 0.004),
      at(0.038, 0.046, 0.012 + th * 0.012),
      at(0.066, 0.056 - th * 0.012, 0.018 + th * 0.026),
      at(0.09, 0.056 - th * 0.034, 0.02 + th * 0.034),
    ],
    ref: n,
    nu: 6,
    nv: 5,
    caps: [true, true],
    r: (v) => lerp(0.0155, 0.0105, v) * k,
    paint: (_u, v) => mix(skin, pink, 0.4 * smooth(0.6, 1, v)),
    look: SKIN,
    rig: BONE.hand[side],
  });
}

/** Trouser legs under a long jacket. */
export function legs(s: Sculptor, st: Stance, o: LegShape & { paint: Paint }): void {
  for (const side of [0, 1] as const)
    s.tube({
      path: legJoints(st, o, side),
      nu: s.quality > 1 ? 10 : 12,
      nv: 10,
      ref: [0, 0, 1],
      r: (v) =>
        v < 0.5 ? lerp(o.r[0], o.r[1], smooth(0, 0.55, v)) : lerp(o.r[1], o.r[2], (v - 0.5) * 2),
      bump: (a, v) =>
        0.006 * smooth(0.72, 1, v) * Math.sin(v * 60 + 2 * Math.sin(a)) +
        0.003 * bell(v - 0.5, 0.1) * Math.sin(v * 90 + a) +
        0.003 * noise(Math.cos(a) * 2, v * 7, Math.sin(a) * 2 + side * 9),
      paint: o.paint,
      look: CLOTH,
      rig: legRig(st, o.top),
    });
}

/**
 * Trousers from the waist to the hem in one piece with the trunk `t`. Each half wraps from the
 * middle in front round the hip to the middle behind; below the crotch it closes into a leg.
 */
export function trousers(
  s: Sculptor,
  t: Trunk,
  st: Stance,
  o: LegShape & { waist: number; paint: Paint },
): void {
  const outer = s.quality > 1 ? 34 : 13;
  const inner = s.quality > 1 ? 10 : 4;
  const all = outer + inner;
  const mid = st.hips[0];
  const share = outer / all;
  const reach = (from: V3, dir: V3): V3 => {
    let p = from;
    for (let i = 0; i < 24; i++) {
      const d = t.distance(p);
      p = add(p, dir, -d * 0.9);
      if (Math.abs(d) < 3e-4) break;
    }
    return p;
  };
  const crotch = reach([mid, o.waist - 0.04, st.hips[2]], [0, -1, 0]);
  const hem = o.hem ?? 0.055;
  const above = s.quality > 1 ? 18 : 8;
  const below = s.quality > 1 ? 22 : 9;
  const heights = [
    ...Array.from({ length: above }, (_, i) =>
      lerp(o.waist, crotch[1] + 0.002, 1 - (1 - i / (above - 1)) ** 1.5),
    ),
    ...Array.from({ length: below }, (_, i) =>
      lerp(crotch[1] - 0.004, hem, ((i + 0.001) / (below - 1)) ** 1.4),
    ),
  ];
  for (const side of [0, 1] as const) {
    const sign = side ? 1 : -1;
    const [hip, knee, end] = legJoints(st, o, side);
    const core = (y: number): V3 =>
      y > knee[1]
        ? mixV(knee, hip, clamp((y - knee[1]) / (hip[1] - knee[1])))
        : mixV(end, knee, (y - end[1]) / (knee[1] - end[1]));
    // Angle from the front, growing outwards, towards a point on the middle plane.
    const seam = (y: number): readonly [V3, V3] =>
      y > crotch[1]
        ? [reach([mid, y, crotch[2]], [0, 0, 1]), reach([mid, y, crotch[2]], [0, 0, -1])]
        : [crotch, crotch];
    const rows = heights.map((y) => {
      const c: V3 = [core(y)[0], y, core(y)[2]];
      const [f, b] = seam(y);
      const width = Math.abs(c[0] - mid);
      const open = smooth(crotch[1], crotch[1] - 0.12, y);
      const a0 = lerp(Math.atan2(-width, f[2] - c[2]), -Math.PI * share, open);
      const a1 = lerp(Math.atan2(-width, b[2] - c[2]) + Math.PI * 2, Math.PI * share, open);
      return Array.from({ length: all + 1 }, (_, i): V3 => {
        if (y > crotch[1] && i >= outer) return mixV(b, f, (i - outer) / inner);
        if (y > crotch[1] && i === 0) return f;
        const a =
          i <= outer ? lerp(a0, a1, i / outer) : lerp(a1, a0 + Math.PI * 2, (i - outer) / inner);
        return reach(c, [sign * Math.sin(a), 0, Math.cos(a)]);
      });
    });
    s.sheet(rows, {
      normal: (p) => t.normal(p),
      paint: (p) => {
        const a = Math.atan2(sign * (p[0] - core(p[1])[0]), p[2] - core(p[1])[2]);
        const v = (o.waist - p[1]) / (o.waist - hem);
        return typeof o.paint === 'function' ? o.paint(a / (Math.PI * 2), v, p, p) : o.paint;
      },
      look: CLOTH,
      rig: suitRig(st, o.top),
    });
  }
}

export function shoes(
  s: Sculptor,
  st: Stance,
  o: {
    len: number;
    wide: number;
    tall: number;
    upper: Paint;
    sole: Rgb;
    look: Look;
    turn: readonly [number, number];
    toe?: number;
  },
): void {
  for (const side of [0, 1] as const) {
    const f = st.foot[side];
    const dir: V3 = [Math.sin(o.turn[side]), 0, Math.cos(o.turn[side])];
    const at = (k: number, y: number): V3 => add([f[0], y, f[2]], dir, k * o.len);
    const toe = o.toe ?? 0.85;
    const width = (v: number): number =>
      o.wide * lerp(0.74, 1, smooth(0.1, 0.65, v)) * lerp(1, toe, smooth(0.75, 1, v));
    s.tube({
      path: [
        at(-0.32, o.tall * 0.62),
        at(0, o.tall * 0.6),
        at(0.32, o.tall * 0.42),
        at(0.68, o.tall * 0.36),
      ],
      ref: [0, 1, 0],
      nu: 9,
      nv: 7,
      caps: [true, true],
      r: (v) => [width(v), o.tall * lerp(0.62, 0.36, smooth(0.1, 0.7, v))],
      paint: o.upper,
      look: o.look,
      rig: st.walks ? BONE.shin[side] : BONE.root,
    });
    s.tube({
      path: [at(-0.34, 0.012), at(0.2, 0.012), at(0.7, 0.012)],
      ref: [0, 1, 0],
      nu: 9,
      nv: 6,
      caps: [true, true],
      r: (v) => [width(v) * 1.06, 0.0135],
      paint: o.sole,
      look: { rough: 0.8 },
      rig: st.walks ? BONE.shin[side] : BONE.root,
    });
  }
}

/** A collar turned down round the neck, open in front. */
export function collar(
  s: Sculptor,
  o: {
    r: number;
    y: number;
    /** How much lower it sits in front than at the nape. */
    dip: number;
    fall: number;
    flare: number;
    /** Half opening in front, in radians, and how much wider it gets towards the points. */
    gap: number;
    spread: number;
    point: number;
    z?: number;
    paint: Paint;
    look?: Look;
  },
): void {
  const thick = 0.0055;
  for (const k of [1, -1])
    s.surface({
      nu: 24,
      nv: 4,
      look: o.look ?? CLOTH,
      rig: BONE.chest,
      toward: (p) => [p[0] * k, 0.25 * k, (p[2] - (o.z ?? 0)) * k],
      paint: o.paint,
      at: (u, v) => {
        const gap = o.gap + o.spread * v;
        const a = lerp(gap, Math.PI * 2 - gap, u);
        const front = smooth(1.3, 0.2, Math.min(a, Math.PI * 2 - a));
        const e = Math.min(u * 6, (1 - u) * 6, 1.02 - v, v + 0.12);
        const r =
          o.r + o.flare * Math.pow(v, 1.3) + (k > 0 ? thick * Math.sqrt(smooth(0, 0.14, e)) : 0);
        return [
          Math.sin(a) * r * 1.07,
          o.y - o.dip * (0.5 + 0.5 * Math.cos(a)) - v * (o.fall + o.point * front * front),
          Math.cos(a) * r + (o.z ?? 0),
        ];
      },
    });
}

/** Neck from the trunk up into the head. */
export function neck(
  s: Sculptor,
  from: V3,
  to: V3,
  r: readonly [number, number],
  paint: Paint,
  look: Look = SKIN,
): void {
  s.tube({
    path: [from, mixed(from, to), to],
    nu: 11,
    nv: 5,
    ref: [0, 0, 1],
    r: (v) => lerp(r[0], r[1], smooth(0, 0.6, v)),
    paint,
    look,
    rig: (p) => {
      const t = clamp((p[1] - from[1]) / (to[1] - from[1]));
      return [
        [BONE.neck, 0],
        [BONE.chest, 1 - smooth(0, 0.4, t)],
        [BONE.head, smooth(0.45, 0.95, t)],
      ];
    },
  });
}
const mixed = (a: V3, b: V3): V3 => scale(add(a, b), 0.5);

/** Rough shape of the body, for shading the places that hide from the light. */
export function bodyDistance(
  st: Stance,
  headAt: V3,
  headSize: number,
  girth: number,
): (p: V3) => number {
  const e = elbows(st);
  const chest = add(st.chest, [0, 0.1, 0]);
  return (p) => {
    let d = stick(p, st.hips, chest, girth, girth * 1.05);
    d = Math.min(d, length(sub(p, headAt)) - headSize * 1.05);
    for (const i of [0, 1] as const) {
      const sign = i ? 1 : -1;
      d = Math.min(d, stick(p, st.shoulder[i], e[i], 0.036, 0.03));
      d = Math.min(d, stick(p, e[i], st.wrist[i], 0.03, 0.024));
      const hip: V3 = [st.hips[0] + sign * 0.08, st.hips[1] - 0.02, st.hips[2]];
      d = Math.min(d, stick(p, hip, [st.foot[i][0], 0.06, st.foot[i][2]], 0.06, 0.04));
    }
    return d;
  };
}
