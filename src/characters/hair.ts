import {
  add,
  clamp,
  dim,
  dot,
  lerp,
  mix,
  noise,
  scale,
  smooth,
  sub,
  unit,
  type Rgb,
  type V3,
} from './maths';
import { HUB, type Head } from './head';
import { BONE } from './rig';
import { HAIR, type Look, type Rig, type Sculptor } from './sculpt';

export interface Lock {
  path: readonly V3[];
  width: number;
  thick: number;
  root: Rgb;
  tip: Rgb;
  /** Width at the start and at the end, compared with the middle. */
  ends?: readonly [number, number];
  /** Grooves along the lock. */
  strands?: number;
  nu?: number;
  nv?: number;
  rig?: Rig;
  look?: Look;
}

/** One chunky lock: a flattened, tapered tube with strands pressed into it. */
export function lock(s: Sculptor, l: Lock, out: (p: V3) => V3 = away): void {
  const [e0, e1] = l.ends ?? [0.5, 0.06];
  const width = (v: number): number =>
    v < 0.35 ? lerp(e0, 1, smooth(0, 0.35, v)) : lerp(1, e1, Math.pow((v - 0.35) / 0.65, 1.7));
  const strands = l.strands ?? 5;
  s.tube({
    path: l.path,
    nu: l.nu ?? 7,
    nv: l.nv ?? 6,
    ref: out,
    caps: [false, true],
    r: (v) => [l.width * width(v), l.thick * Math.sqrt(width(v))],
    bump: (a, v) => l.thick * 0.16 * Math.cos(a * strands) * smooth(1, 0.7, v),
    paint: (u, v) => {
      const groove = 0.8 + 0.2 * Math.cos(u * Math.PI * 2 * strands);
      const under = Math.sin(u * Math.PI * 2) < 0 ? 0.72 : 1;
      return dim(mix(l.root, l.tip, smooth(0, 1, v)), groove * under);
    },
    look: l.look ?? HAIR,
    rig: l.rig ?? BONE.head,
  });
}

export const away = (p: V3): V3 => unit(sub(p, HUB));

/** A mass of hair round the skull: `thick` says how far it stands off the skin (below 0: none). */
export function mass(
  s: Sculptor,
  h: Head,
  o: {
    thick: (dir: V3, skin: V3) => number;
    paint: (p: V3, n: V3) => Rgb;
    nu?: number;
    nv?: number;
    /** From the crown (0) down to here (1 is straight down). */
    to?: number;
    look?: Look;
    rig?: Rig;
  },
): void {
  const to = o.to ?? 0.85;
  s.surface({
    nu: o.nu ?? 26,
    nv: o.nv ?? 14,
    closed: true,
    look: o.look ?? HAIR,
    rig: o.rig ?? BONE.head,
    toward: away,
    at: (u, v) => {
      const a = u * Math.PI * 2;
      const b = clamp(v * to, 0.0002, 0.997) * Math.PI;
      const dir: V3 = [Math.sin(a) * Math.sin(b), Math.cos(b), -Math.cos(a) * Math.sin(b)];
      const r = h.reach(dir);
      const skin = add(HUB, dir, r);
      // Bare skin: well under it, clear of the eyes.
      const k = o.thick(dir, skin);
      return add(skin, dir, k > -0.04 ? k : Math.max(-0.35, k * 5 + 0.16));
    },
    paint: (_u, _v, p, n) => o.paint(p, n),
  });
}

/** Points spread evenly over the head, most distant first, kept where `keep` says so. */
export function scatter(n: number, keep: (dir: V3) => boolean, turn = 0): V3[] {
  const all: V3[] = [];
  const total = n * 4;
  for (let i = 0; i < total; i++) {
    const y = 1 - (2 * (i + 0.5)) / total;
    const a = i * 2.399963 + turn;
    const r = Math.sqrt(1 - y * y);
    const d: V3 = [Math.sin(a) * r, y, Math.cos(a) * r];
    if (keep(d)) all.push(d);
  }
  const out: V3[] = [];
  const far = all.map(() => 9);
  let k = 0;
  while (out.length < n && out.length < all.length) {
    const p = all[k]!;
    out.push(p);
    let best = -1;
    all.forEach((q, i) => {
      far[i] = Math.min(far[i]!, 1 - dot(p, q));
      if (far[i]! > best) {
        best = far[i]!;
        k = i;
      }
    });
  }
  return out;
}

/** Thick brows made of a few overlapping strokes. */
export function brows(
  s: Sculptor,
  h: Head,
  o: {
    /** Inner end, peak and outer end as offsets from the eye, in eye radii (x is outwards). */
    points: readonly (readonly [number, number])[];
    thick: number;
    deep: number;
    root: Rgb;
    tip: Rgb;
    /** Lifts the brow on their left. */
    skew?: number;
    strokes?: number;
  },
): void {
  const { eye } = h.face;
  for (const side of [0, 1] as const) {
    const sign = side ? 1 : -1;
    const path = o.points.map(([x, y]) => {
      const lift = side ? (o.skew ?? 0) : 0;
      const p = h.front(sign * (eye.x + x * eye.r), eye.y + (y + lift) * eye.r);
      return add(p, [0, 0, 1], o.deep * 0.35);
    });
    s.tube({
      path,
      ref: [0, 0.1, 1],
      nu: 7,
      nv: 9,
      caps: [true, true],
      r: (v) => {
        const k = lerp(0.8, 1, smooth(0, 0.3, v)) * lerp(1, 0.28, smooth(0.45, 1, v));
        return [o.thick * k, o.deep * (0.5 + 0.5 * k)];
      },
      bump: (a, v) => o.thick * 0.07 * Math.cos(v * 95 + a * 3 + 2 * Math.sin(v * 21)),
      paint: (u, v) =>
        dim(mix(o.root, o.tip, v), 0.85 + 0.2 * Math.cos(v * 95 + u * 19 + 2 * Math.sin(v * 21))),
      look: HAIR,
      rig: BONE.brow[side],
    });
  }
}

/** Tight curls: small bumps for short hair and beards. */
export const crinkle = (p: V3, size: number): number =>
  0.5 * noise(p[0] / size, p[1] / size, p[2] / size) +
  0.5 * noise((p[0] / size) * 2.1 + 5, (p[1] / size) * 2.1, (p[2] / size) * 2.1);

/** A curl that starts on the skin and winds outwards and down. */
export function curl(
  s: Sculptor,
  start: V3,
  dir: V3,
  o: {
    length: number;
    radius: number;
    wire: number;
    turns: number;
    phase: number;
    droop: number;
    /** Width of the tip compared with the middle. */
    end?: number;
    root: Rgb;
    tip: Rgb;
  },
): void {
  const axis = unit(add(dir, [0, -1, 0], o.droop));
  const side = unit([axis[2], 0.001, -axis[0]]);
  const up = unit([
    axis[1] * side[2] - axis[2] * side[1],
    axis[2] * side[0] - axis[0] * side[2],
    axis[0] * side[1] - axis[1] * side[0],
  ]);
  const n = Math.max(5, Math.round(o.turns * 5));
  const path: V3[] = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const a = o.phase + t * o.turns * Math.PI * 2;
    const r = o.radius * smooth(-0.1, 0.35, t) * (1 - 0.35 * t);
    const p = add(start, axis, o.length * t);
    path.push(add(add(p, side, Math.cos(a) * r), up, Math.sin(a) * r));
  }
  const strand = (v: number): number =>
    lerp(0.65, 1, smooth(0, 0.3, v)) * lerp(1, o.end ?? 0.18, Math.pow(smooth(0.45, 1, v), 1.4));
  s.tube({
    path,
    nu: s.quality > 1 ? 4.6 : 5,
    nv: s.quality > 1 ? n * 0.85 : n * 1.2,
    // A flat ribbon wound round its axis, the way a ringlet falls.
    ref: (p) => {
      const q = sub(p, start);
      return add(sub(q, scale(axis, dot(q, axis))), up, 0.001);
    },
    caps: [false, true],
    r: (v) => [o.wire * 1.45 * strand(v), o.wire * 0.62 * Math.sqrt(strand(v))],
    bump: (a, v) => o.wire * 0.1 * Math.cos(a * 6) * strand(v),
    paint: (u, v) => {
      const a = u * Math.PI * 2;
      const outer = 0.5 + 0.5 * Math.sin(a);
      return dim(mix(o.root, o.tip, v * 0.55 + 0.45 * outer), 0.8 + 0.2 * Math.cos(a * 6));
    },
    look: HAIR,
    rig: BONE.head,
  });
}

export const lift = (h: Head, dir: V3, k: number): V3 => add(HUB, dir, h.reach(unit(dir)) + k);
export const onSkin = (h: Head, x: number, y: number, k: number): V3 =>
  add(h.front(x, y), scale([0, 0, 1], k));

/**
 * How far inside the hair a direction from `HUB` lies (below 0: bare skin). The line runs across
 * the forehead at height `top`, drops at the temples and ends low behind the ears.
 */
export function hairline(dir: V3, top: number, temple: number, low: number): number {
  const a = Math.atan2(Math.abs(dir[0]), dir[2]);
  return dir[1] - lerp(top, low, smooth(temple - 0.3, temple + 0.3, a));
}
