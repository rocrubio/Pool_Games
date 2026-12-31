import {
  BoxGeometry,
  BufferGeometry,
  Color,
  Float32BufferAttribute,
  Vector3,
  type ColorRepresentation,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export type Shade = (p: Vector3) => number;

/** Gives every vertex one colour, darkened by `shade` where it is less than 1. */
export function paint(g: BufferGeometry, colour: ColorRepresentation, shade?: Shade) {
  const c = new Color(colour);
  const pos = g.getAttribute('position');
  const out = new Float32Array(pos.count * 3);
  const p = new Vector3();
  for (let i = 0; i < pos.count; i++) {
    const k = shade ? shade(p.fromBufferAttribute(pos, i)) : 1;
    out.set([c.r * k, c.g * k, c.b * k], i * 3);
  }
  g.setAttribute('color', new Float32BufferAttribute(out, 3));
  return g;
}

export interface GridOptions {
  /** The last column meets the first. */
  closed?: boolean;
  /** Turns the faces round. */
  flip?: boolean;
  uv?: (row: number, column: number, p: Vector3) => [number, number];
  shade?: (row: number, column: number) => number;
  colour?: ColorRepresentation;
}

/** Skin over rows of points. All rows have the same number of points. */
export function grid(rows: readonly (readonly Vector3[])[], o: GridOptions = {}): BufferGeometry {
  const n = rows[0]!.length;
  const pos: number[] = [];
  const uv: number[] = [];
  const col: number[] = [];
  const index: number[] = [];
  const c = new Color(o.colour ?? '#ffffff');
  rows.forEach((row, r) =>
    row.forEach((p, k) => {
      pos.push(p.x, p.y, p.z);
      uv.push(...(o.uv?.(r, k, p) ?? [k / (n - 1), r / (rows.length - 1)]));
      const s = o.shade?.(r, k) ?? 1;
      col.push(c.r * s, c.g * s, c.b * s);
      if (r === 0 || k === 0) return;
      const [a, b, d, e] = [(r - 1) * n + k - 1, (r - 1) * n + k, r * n + k - 1, r * n + k];
      if (o.flip) index.push(a, b, d, b, e, d);
      else index.push(a, d, b, b, d, e);
    }),
  );
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new Float32BufferAttribute(uv, 2));
  g.setAttribute('color', new Float32BufferAttribute(col, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  if (o.closed) {
    const normal = g.getAttribute('normal');
    const a = new Vector3();
    const b = new Vector3();
    for (let r = 0; r < rows.length; r++) {
      const [i, j] = [r * n, r * n + n - 1];
      a.fromBufferAttribute(normal, i).add(b.fromBufferAttribute(normal, j)).normalize();
      normal.setXYZ(i, a.x, a.y, a.z);
      normal.setXYZ(j, a.x, a.y, a.z);
    }
  }
  return g;
}

/** Box with its texture in metres, grain along its longest side. */
export function plank(
  size: readonly [number, number, number],
  at: readonly [number, number, number],
  colour: ColorRepresentation,
  shade?: Shade,
): BufferGeometry {
  const g = new BoxGeometry(...size).translate(...at);
  const pos = g.getAttribute('position');
  const normal = g.getAttribute('normal');
  const uv = g.getAttribute('uv');
  const long = size.indexOf(Math.max(...size));
  for (let i = 0; i < pos.count; i++) {
    const p = [pos.getX(i), pos.getY(i), pos.getZ(i)];
    const n = [normal.getX(i), normal.getY(i), normal.getZ(i)].map(Math.abs);
    const rest = [0, 1, 2].filter((k) => k !== long);
    const other = n[rest[0]!]! > 0.5 ? rest[1]! : rest[0]!;
    uv.setXY(i, p[long]!, p[other]! + at[rest[0]!] * 0.37);
  }
  return paint(g, colour, shade);
}

/** Joins shapes into one, keeping only what the table materials use. */
export function merge(list: BufferGeometry[]): BufferGeometry {
  const keep = ['position', 'normal', 'uv', 'color'];
  for (const g of list) {
    for (const name of Object.keys(g.attributes)) if (!keep.includes(name)) g.deleteAttribute(name);
    if (!g.getAttribute('color')) paint(g, '#ffffff');
    if (!g.index) g.setIndex(Array.from({ length: g.getAttribute('position').count }, (_, i) => i));
  }
  const out = mergeGeometries(list);
  for (const g of list) g.dispose();
  return out;
}
