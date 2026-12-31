import { BufferGeometry, Float32BufferAttribute, Vector3 } from 'three';

/** Rounded stick from a to b, with its own radius at each end. */
export interface Stick {
  a: Vector3;
  b: Vector3;
  ra: number;
  rb: number;
}

/** Union that melts the two shapes together over a distance of `k`. */
function melt(a: number, b: number, k: number): number {
  const h = k - Math.abs(a - b);
  return (a < b ? a : b) - (h > 0 ? (h * h) / (4 * k) : 0);
}

const WIDTH = 10;
/** Widest melting distance: anything further behind the nearest stick has no say. */
const WIDEST = 13;

/**
 * Distance to a hand. Palm and arm melt into one body; fingers stay apart where they touch.
 * `focus` picks the few sticks that matter near a point, which makes `at` many times cheaper.
 */
export class HandField {
  private readonly data: Float64Array;
  private readonly count: number;
  private readonly near: Uint8Array;
  private readonly found: Float64Array;

  constructor(body: readonly Stick[], fingers: readonly (readonly Stick[])[]) {
    const rows = [body, ...fingers].flatMap((list, group) =>
      list.map(({ a, b, ra, rb }) => {
        const [x, y, z] = [b.x - a.x, b.y - a.y, b.z - a.z];
        return [a.x, a.y, a.z, x, y, z, 1 / (x * x + y * y + z * z || 1e-9), ra, rb - ra, group];
      }),
    );
    this.data = Float64Array.from(rows.flat());
    this.count = rows.length;
    this.near = new Uint8Array(rows.length);
    this.found = new Float64Array(rows.length);
  }

  private using = 0;

  /** Distance at a point; afterwards `at` is right within `reach` of it. */
  focus(x: number, y: number, z: number, reach: number): number {
    let least = Infinity;
    for (let i = 0; i < this.count; i++) {
      const d = this.stick(i, x, y, z);
      this.found[i] = d;
      if (d < least) least = d;
    }
    this.using = 0;
    const limit = least + 2 * reach + WIDEST;
    for (let i = 0; i < this.count; i++) if (this.found[i]! <= limit) this.near[this.using++] = i;
    return this.join(this.near, this.using, x, y, z);
  }

  at(x: number, y: number, z: number): number {
    return this.join(this.near, this.using, x, y, z);
  }

  private stick(i: number, x: number, y: number, z: number): number {
    const s = this.data;
    const o = i * WIDTH;
    const px = x - s[o]!;
    const py = y - s[o + 1]!;
    const pz = z - s[o + 2]!;
    const dx = s[o + 3]!;
    const dy = s[o + 4]!;
    const dz = s[o + 5]!;
    let t = (px * dx + py * dy + pz * dz) * s[o + 6]!;
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    const qx = px - dx * t;
    const qy = py - dy * t;
    const qz = pz - dz * t;
    return Math.sqrt(qx * qx + qy * qy + qz * qz) - (s[o + 7]! + s[o + 8]! * t);
  }

  private join(list: Uint8Array, n: number, x: number, y: number, z: number): number {
    let palm = 1e3;
    let rest = 1e3;
    let finger = 1e3;
    let group = 0;
    for (let k = 0; k < n; k++) {
      const i = list[k]!;
      const d = this.stick(i, x, y, z);
      const own = this.data[i * WIDTH + 9]!;
      if (own === 0) {
        palm = melt(palm, d, WIDEST);
        continue;
      }
      if (own !== group) {
        rest = melt(rest, finger, 1.6);
        finger = 1e3;
        group = own;
      }
      finger = melt(finger, d, 3.5);
    }
    return melt(palm, melt(rest, finger, 1.6), 8);
  }
}

/** Flat end of the arm: everything beyond `far` along `dir` from `from` is cut away. */
export interface Cut {
  from: Vector3;
  dir: Vector3;
  far: number;
}

export interface Skin {
  geometry: BufferGeometry;
  /** How much of the surroundings each point sees, from 0 to 1. */
  open: Float32Array;
}

/**
 * Skin over a hand (surface nets): one point per cell that the surface crosses, pulled onto the
 * surface afterwards. Blocks far from the surface are skipped.
 */
export function skin(f: HandField, cut: Cut, low: Vector3, high: Vector3, cell: number): Skin {
  const B = 4;
  const count = (v: number) => Math.ceil(v / cell / B) * B + 1;
  const nx = count(high.x - low.x);
  const ny = count(high.y - low.y);
  const nz = count(high.z - low.z);
  const values = new Float32Array(nx * ny * nz).fill(99);
  const sy = nx;
  const sz = nx * ny;
  const half = (B * cell) / 2;
  const reach = half * Math.sqrt(3) + 0.01;
  const { dir, far } = cut;
  const start = cut.from.dot(dir) + far;
  const beyond = (x: number, y: number, z: number) => x * dir.x + y * dir.y + z * dir.z - start;
  const cells: number[] = [];
  for (let k = 0; k < nz - 1; k += B) {
    for (let j = 0; j < ny - 1; j += B) {
      for (let i = 0; i < nx - 1; i += B) {
        const x = low.x + i * cell;
        const y = low.y + j * cell;
        const z = low.z + k * cell;
        const c = f.focus(x + half, y + half, z + half, reach);
        const d = Math.max(c, beyond(x + half, y + half, z + half));
        const skip = Math.abs(d) > reach + cell;
        // Faces between blocks belong to both, so a skipped block never overwrites exact values.
        for (let c2 = 0; c2 <= B; c2++) {
          for (let b = 0; b <= B; b++) {
            for (let a = 0; a <= B; a++) {
              const o = i + a + (j + b) * sy + (k + c2) * sz;
              if (skip) {
                if (values[o] === 99) values[o] = d;
                continue;
              }
              const [px, py, pz] = [x + a * cell, y + b * cell, z + c2 * cell];
              values[o] = Math.max(f.at(px, py, pz), beyond(px, py, pz));
            }
          }
        }
        if (skip) continue;
        for (let c2 = 0; c2 < B; c2++)
          for (let b = 0; b < B; b++)
            for (let a = 0; a < B; a++) cells.push(i + a + (j + b) * sy + (k + c2) * sz);
      }
    }
  }
  return stitch(f, values, cells, [nx, ny, nz], low, cell);
}

/** The twelve edges of a cell: first corner, then the axis they run along. */
const EDGES = [0, 1, 2].flatMap((axis) =>
  [0, 1, 2, 3].map((e) => {
    const q = [0, 0, 0];
    q[(axis + 1) % 3] = e & 1;
    q[(axis + 2) % 3] = e >> 1;
    return [q[0]!, q[1]!, q[2]!, axis] as const;
  }),
);

function stitch(
  f: HandField,
  values: Float32Array,
  cells: readonly number[],
  [nx, ny, nz]: readonly [number, number, number],
  low: Vector3,
  cell: number,
): Skin {
  const step = [1, nx, nx * ny] as const;
  const ids = new Int32Array(values.length).fill(-1);
  const pos: number[] = [];
  const normal: number[] = [];
  const open: number[] = [];
  const edges = EDGES.map(([x, y, z, axis]) => ({ x, y, z, axis, o: x + y * nx + z * nx * ny }));
  const sum = [0, 0, 0];
  const grid = (x: number, y: number, z: number): number => {
    const i = Math.min(nx - 2, Math.max(0, (x - low.x) / cell));
    const j = Math.min(ny - 2, Math.max(0, (y - low.y) / cell));
    const k = Math.min(nz - 2, Math.max(0, (z - low.z) / cell));
    const [a, b, c] = [Math.floor(i), Math.floor(j), Math.floor(k)];
    const [u, v, w] = [i - a, j - b, k - c];
    const o = a + b * nx + c * nx * ny;
    const line = (p: number) => values[p]! * (1 - u) + values[p + 1]! * u;
    const face = (p: number) => line(p) * (1 - v) + line(p + nx) * v;
    return face(o) * (1 - w) + face(o + step[2]) * w;
  };
  const used: number[] = [];
  for (const o of cells) {
    let n = 0;
    sum[0] = sum[1] = sum[2] = 0;
    for (const e of edges) {
      const a = values[o + e.o]!;
      const b = values[o + e.o + step[e.axis]!]!;
      if (a < 0 === b < 0) continue;
      sum[0] += e.x;
      sum[1] += e.y;
      sum[2] += e.z;
      sum[e.axis]! += a / (a - b);
      n++;
    }
    if (!n) continue;
    const k = Math.floor(o / step[2]);
    const j = Math.floor((o - k * step[2]) / nx);
    const x = low.x + (o - k * step[2] - j * nx + sum[0] / n) * cell;
    const y = low.y + (j + sum[1] / n) * cell;
    const z = low.z + (k + sum[2] / n) * cell;
    const d = f.focus(x, y, z, 1.2);
    // Four probes in a tetrahedron give the slope.
    const e = 0.5;
    const p = f.at(x + e, y - e, z - e);
    const q = f.at(x - e, y - e, z + e);
    const r = f.at(x - e, y + e, z - e);
    const s = f.at(x + e, y + e, z + e);
    let [gx, gy, gz] = [p - q - r + s, -p - q + r + s, -p + q - r + s];
    const l = Math.hypot(gx, gy, gz) || 1;
    gx /= l;
    gy /= l;
    gz /= l;
    // At the flat end of the arm the hand itself is further away: leave those points alone.
    const pull = Math.abs(d) < cell ? d : 0;
    ids[o] = pos.length / 3;
    used.push(o);
    pos.push(x - gx * pull, y - gy * pull, z - gz * pull);
    normal.push(gx, gy, gz);
    const see = (t: number) =>
      Math.min(1, Math.max(0, grid(x + gx * t, y + gy * t, z + gz * t) / t));
    open.push((see(3.5) + see(9)) / 2);
  }
  const index: number[] = [];
  for (const o of used) {
    for (let axis = 0; axis < 3; axis++) {
      const inside = values[o]! < 0;
      if (inside === values[o + step[axis]!]! < 0) continue;
      const u = step[(axis + 1) % 3]!;
      const v = step[(axis + 2) % 3]!;
      const a = ids[o]!;
      const b = ids[o - u] ?? -1;
      const c = ids[o - u - v] ?? -1;
      const d = ids[o - v] ?? -1;
      if (b < 0 || c < 0 || d < 0) continue;
      if (inside) index.push(a, b, c, a, c, d);
      else index.push(a, c, b, a, d, c);
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new Float32BufferAttribute(normal, 3));
  g.setIndex(index);
  return { geometry: g, open: Float32Array.from(open) };
}
