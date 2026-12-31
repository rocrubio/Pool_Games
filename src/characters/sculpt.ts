import { BufferAttribute, BufferGeometry } from 'three';
import {
  add,
  clamp,
  cross,
  curve,
  dot,
  length,
  mixV,
  scale,
  sub,
  unit,
  type Rgb,
  type V3,
} from './maths';

/** How a surface takes the light. `glow` below zero means velvet. */
export interface Look {
  rough: number;
  metal?: number;
  skin?: number;
  glow?: number;
}
export const SKIN: Look = { rough: 0.52, skin: 1 };
export const CLOTH: Look = { rough: 0.88 };
export const HAIR: Look = { rough: 0.5, skin: 0.25 };
export const GOLD: Look = { rough: 0.3, metal: 0.55, glow: 0.12 };

/** Up to four [bone, weight] pairs; what is missing from 1 goes to the first bone. */
export type Weights = readonly (readonly [bone: number, weight: number])[];
export type Rig = number | ((p: V3) => Weights);
export type Paint = Rgb | ((u: number, v: number, p: V3, n: V3) => Rgb);

export interface Surface {
  nu: number;
  nv: number;
  at: (u: number, v: number) => V3;
  paint: Paint;
  look: Look;
  rig: Rig;
  /** `u` runs all the way round. */
  closed?: boolean;
  /** Which way is outside, for open sheets. */
  toward?: V3 | ((p: V3) => V3);
  /** Exact values of v to use instead of even steps. */
  rows?: readonly number[];
  normal?: (u: number, v: number, p: V3) => V3;
  /** Use nu and nv as they are, whatever the quality. */
  exact?: boolean;
}

export interface Tube {
  path: readonly V3[];
  /** Radius along the way: sideways and, if given, towards `ref`. */
  r: (v: number) => number | readonly [number, number];
  /** Direction that the second radius points to. Without it the tube does not twist. */
  ref?: V3 | ((p: V3) => V3);
  nu?: number;
  nv?: number;
  paint: Paint;
  look: Look;
  rig: Rig;
  /** Round off the start and the end. */
  caps?: readonly [boolean, boolean];
  /** Extra outward shift, for folds and grooves. */
  bump?: (angle: number, v: number) => number;
}

const EPS = 2e-3;

/** Collects coloured, rigged surfaces into one geometry. */
export class Sculptor {
  private readonly pos: number[] = [];
  private readonly nor: number[] = [];
  private readonly col: number[] = [];
  private readonly surf: number[] = [];
  private readonly bone: number[] = [];
  private readonly weight: number[] = [];
  private readonly index: number[] = [];
  private origin: V3 = [0, 0, 0];
  private size = 1;

  /** `quality` 1 is for people in the room, more for close-ups. */
  constructor(readonly quality: number) {}

  /** Places everything that follows: local units times `size`, moved to `origin`. */
  place(origin: V3, size: number): void {
    this.origin = origin;
    this.size = size;
  }

  get count(): number {
    return this.pos.length / 3;
  }

  get triangles(): number {
    return this.index.length / 3;
  }

  steps(n: number, least = 2): number {
    return Math.max(least, Math.round(n * this.quality));
  }

  surface(s: Surface): void {
    const nu = s.exact ? s.nu : this.steps(s.nu, s.closed ? 4 : 1);
    const rows = s.rows ?? evenRows(s.exact ? s.nv : this.steps(s.nv, 1));
    const first = this.count;
    let outward = 0;
    for (const v of rows) {
      const ring: V3[] = [];
      const normals: V3[] = [];
      for (let i = 0; i <= nu; i++) {
        const u = i / nu;
        const p = s.at(u, v);
        ring.push(p);
        normals.push(s.normal ? s.normal(u, v, p) : slope(s, u, v));
      }
      const middle = scale(
        ring.reduce((a, b) => add(a, b), [0, 0, 0] as V3),
        1 / ring.length,
      );
      ring.forEach((p, i) => {
        const n = normals[i]!;
        const out = typeof s.toward === 'function' ? s.toward(p) : (s.toward ?? sub(p, middle));
        outward += dot(n, out);
        const c = typeof s.paint === 'function' ? s.paint(i / nu, v, p, n) : s.paint;
        this.vertex(p, n, c, s.look, s.rig);
      });
    }
    this.weave(first, nu, rows.length - 1, s);
    if (outward < 0) this.flip(first);
  }

  /** A ready-made grid of points, wound so that it faces along its normals. */
  sheet(
    rows: readonly (readonly V3[])[],
    o: { normal: (p: V3) => V3; paint: (p: V3) => Rgb; look: Look; rig: Rig },
  ): void {
    const first = this.count;
    const wide = rows[0]!.length;
    for (const p of rows.flat()) this.vertex(p, o.normal(p), o.paint(p), o.look, o.rig);
    for (let j = 0; j + 1 < rows.length; j++)
      for (let i = 0; i + 1 < wide; i++) {
        const a = first + j * wide + i;
        const [p, q, r, z] = [
          rows[j]![i]!,
          rows[j]![i + 1]!,
          rows[j + 1]![i]!,
          rows[j + 1]![i + 1]!,
        ];
        const face = cross(sub(z, p), sub(r, q));
        const c = a + wide;
        if (dot(face, o.normal(scale(add(p, z), 0.5))) >= 0)
          this.index.push(a, a + 1, c, a + 1, c + 1, c);
        else this.index.push(a, c, a + 1, a + 1, c, c + 1);
      }
  }

  private weave(first: number, nu: number, nv: number, s: Surface): void {
    const du = sub(s.at(0.5 + EPS, 0.5), s.at(0.5, 0.5));
    const dv = sub(s.at(0.5, 0.5 + EPS), s.at(0.5, 0.5));
    const n = s.normal ? s.normal(0.5, 0.5, s.at(0.5, 0.5)) : slope(s, 0.5, 0.5);
    const right = dot(cross(du, dv), n) >= 0;
    for (let j = 0; j < nv; j++)
      for (let i = 0; i < nu; i++) {
        const a = first + j * (nu + 1) + i;
        const c = a + nu + 1;
        if (right) this.index.push(a, a + 1, c, a + 1, c + 1, c);
        else this.index.push(a, c, a + 1, a + 1, c, c + 1);
      }
  }

  private flip(first: number): void {
    for (let i = first * 3; i < this.nor.length; i++) this.nor[i] = -this.nor[i]!;
    let k = this.index.length;
    while (k > 0 && this.index[k - 1]! >= first) k--;
    for (; k < this.index.length; k += 3) {
      const b = this.index[k + 1]!;
      this.index[k + 1] = this.index[k + 2]!;
      this.index[k + 2] = b;
    }
  }

  private vertex(p: V3, n: V3, c: Rgb, look: Look, rig: Rig): void {
    const { origin: o, size } = this;
    this.pos.push(p[0] * size + o[0], p[1] * size + o[1], p[2] * size + o[2]);
    this.nor.push(n[0], n[1], n[2]);
    this.col.push(c[0], c[1], c[2]);
    this.surf.push(look.rough, look.metal ?? 0, look.skin ?? 0, look.glow ?? 0);
    if (typeof rig === 'number') {
      this.bone.push(rig, 0, 0, 0);
      this.weight.push(1, 0, 0, 0);
      return;
    }
    const w = rig(p);
    let rest = 1;
    for (let i = 1; i < w.length; i++) rest -= w[i]![1];
    for (let i = 0; i < 4; i++) {
      this.bone.push(w[i]?.[0] ?? 0);
      this.weight.push(i === 0 ? Math.max(0, rest) : (w[i]?.[1] ?? 0));
    }
  }

  tube(t: Tube): void {
    const nv = this.steps(t.nv ?? 6, 2);
    const total = pathLength(t.path);
    const wide = (v: number): number => {
      const r = t.r(v);
      return typeof r === 'number' ? r : Math.max(r[0], r[1]);
    };
    const [c0, c1] = t.caps ?? [false, false];
    const cap0 = c0 ? Math.min(0.4, wide(0.02) / total) : 0;
    const cap1 = c1 ? Math.min(0.4, wide(0.98) / total) : 0;
    const rows: number[] = [];
    const fine = this.quality > 1;
    if (c0) rows.push(0.0004, ...(fine ? [cap0 * 0.13, cap0 * 0.5] : [cap0 * 0.35]));
    for (let i = 0; i <= nv; i++) rows.push(cap0 + (1 - cap0 - cap1) * (i / nv));
    if (c1) rows.push(...(fine ? [1 - cap1 * 0.5, 1 - cap1 * 0.13] : [1 - cap1 * 0.35]), 0.9996);
    const round = (v: number): number => {
      const a = c0 && v < cap0 ? 1 - v / cap0 : 0;
      const b = c1 && v > 1 - cap1 ? 1 - (1 - v) / cap1 : 0;
      return Math.sqrt(Math.max(0, 1 - Math.max(a, b) ** 2));
    };
    const { ref } = t;
    const still = ref ? undefined : steady(t.path);
    this.surface({
      nu: t.nu ?? 8,
      nv,
      rows,
      closed: true,
      paint: t.paint,
      look: t.look,
      rig: t.rig,
      at: (u, v) => {
        const p = curve(t.path, v);
        const tan = sub(curve(t.path, v + 0.01), curve(t.path, v - 0.01));
        const { side, up } = frame(
          tan,
          still ? still(v) : typeof ref === 'function' ? ref(p) : ref!,
        );
        const r = t.r(v);
        const [rs, rn] = typeof r === 'number' ? [r, r] : r;
        const a = u * Math.PI * 2;
        const b = t.bump ? t.bump(a, v) : 0;
        const k = round(v);
        return add(add(p, side, Math.cos(a) * (rs + b) * k), up, Math.sin(a) * (rn + b) * k);
      },
    });
  }

  ball(c: V3, r: number | V3, paint: Paint, look: Look, rig: Rig, nu = 8, nv = 6): void {
    const [rx, ry, rz] = typeof r === 'number' ? [r, r, r] : r;
    this.surface({
      nu,
      nv,
      closed: true,
      paint,
      look,
      rig,
      at: (u, v) => {
        const a = u * Math.PI * 2;
        const s = Math.sin(v * Math.PI);
        return [
          c[0] + rx * s * Math.sin(a),
          c[1] + ry * Math.cos(v * Math.PI),
          c[2] + rz * s * Math.cos(a),
        ];
      },
      normal: (u, v) => {
        const a = u * Math.PI * 2;
        const s = Math.sin(v * Math.PI);
        return unit([(s * Math.sin(a)) / rx, Math.cos(v * Math.PI) / ry, (s * Math.cos(a)) / rz]);
      },
    });
  }

  /** A shape turned round `axis`: pairs of [radius, height]. */
  lathe(
    base: V3,
    axis: V3,
    profile: readonly (readonly [number, number])[],
    paint: Paint,
    look: Look,
    rig: Rig,
    nu = 10,
  ): void {
    const { side, up } = frame(axis, Math.abs(unit(axis)[1]) > 0.9 ? [0, 0, 1] : [0, 1, 0]);
    const dir = unit(axis);
    const n = profile.length - 1;
    this.surface({
      nu: this.steps(nu, 5),
      nv: n,
      exact: true,
      closed: true,
      paint,
      look,
      rig,
      at: (u, v) => {
        const i = Math.min(n - 1, Math.floor(v * n));
        const f = v * n - i;
        const r = profile[i]![0] * (1 - f) + profile[i + 1]![0] * f;
        const h = profile[i]![1] * (1 - f) + profile[i + 1]![1] * f;
        const a = u * Math.PI * 2;
        return add(add(add(base, dir, h), side, Math.cos(a) * r), up, Math.sin(a) * r);
      },
    });
  }

  /** Moves the vertices from `from` on, and turns their normals. */
  bend(from: number, f: (p: V3, n: V3) => readonly [V3, V3]): void {
    for (let k = from * 3; k < this.pos.length; k += 3) {
      const [p, n] = f(
        [this.pos[k]!, this.pos[k + 1]!, this.pos[k + 2]!],
        [this.nor[k]!, this.nor[k + 1]!, this.nor[k + 2]!],
      );
      for (const i of [0, 1, 2] as const) {
        this.pos[k + i] = p[i];
        this.nor[k + i] = n[i];
      }
    }
  }

  /** Darkens what is tucked away. `open` gives 0 (hidden) to 1 for a point and its normal. */
  shade(open: (p: V3, n: V3) => number, from = 0): void {
    for (let i = from; i < this.count; i++) {
      const k = i * 3;
      const p: V3 = [this.pos[k]!, this.pos[k + 1]!, this.pos[k + 2]!];
      const n: V3 = [this.nor[k]!, this.nor[k + 1]!, this.nor[k + 2]!];
      const o = open(p, n);
      const skin = this.surf[i * 4 + 2]!;
      this.col[k] = this.col[k]! * Math.pow(o, 1 - 0.5 * skin);
      this.col[k + 1] = this.col[k + 1]! * o;
      this.col[k + 2] = this.col[k + 2]! * o;
    }
  }

  build(): BufferGeometry {
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(this.pos), 3));
    g.setAttribute('normal', new BufferAttribute(new Float32Array(this.nor), 3));
    g.setAttribute('color', new BufferAttribute(new Float32Array(this.col), 3));
    g.setAttribute('surf', new BufferAttribute(new Float32Array(this.surf), 4));
    g.setAttribute('skinIndex', new BufferAttribute(new Uint8Array(this.bone), 4));
    g.setAttribute('skinWeight', new BufferAttribute(new Float32Array(this.weight), 4));
    g.setIndex(this.index);
    return g;
  }
}

const evenRows = (n: number): number[] => Array.from({ length: n + 1 }, (_, i) => i / n);

/** Two directions square to `tan`; `up` leans towards `ref`. */
export function frame(tan: V3, ref: V3): { side: V3; up: V3 } {
  const t = unit(tan);
  let up = sub(ref, scale(t, dot(ref, t)));
  if (length(up) < 1e-4) up = Math.abs(t[0]) < 0.9 ? cross(t, [1, 0, 0]) : cross(t, [0, 1, 0]);
  up = unit(up);
  return { side: cross(up, t), up };
}

export function pathLength(path: readonly V3[]): number {
  let sum = 0;
  let last = path[0]!;
  for (let i = 1; i <= 12; i++) {
    const p = curve(path, i / 12);
    sum += length(sub(p, last));
    last = p;
  }
  return sum;
}

function slope(s: Surface, u: number, v: number): V3 {
  const wrap = (x: number): number => (s.closed ? (x + 1) % 1 : clamp(x));
  const vv = clamp(v, 0.012, 0.988);
  const du = sub(s.at(wrap(u + EPS), vv), s.at(wrap(u - EPS), vv));
  const dv = sub(s.at(u, clamp(vv + EPS)), s.at(u, clamp(vv - EPS)));
  const n = cross(unit(du), unit(dv));
  return length(n) > 1e-6 ? unit(n) : [0, 1, 0];
}

/** A sideways direction carried along a path without twisting. */
function steady(path: readonly V3[]): (v: number) => V3 {
  const n = 24;
  const ups: V3[] = [];
  let up: V3 = [0, 0.02, 1];
  for (let i = 0; i <= n; i++) {
    const v = i / n;
    up = frame(sub(curve(path, v + 0.01), curve(path, v - 0.01)), up).up;
    ups.push(up);
  }
  return (v) => {
    const s = clamp(v) * n;
    const i = Math.min(n - 1, Math.floor(s));
    return mixV(ups[i]!, ups[i + 1]!, s - i);
  };
}
