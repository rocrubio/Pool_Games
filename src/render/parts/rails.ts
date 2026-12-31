import { BufferGeometry, CylinderGeometry, Shape, ShapeGeometry, Vector3 } from 'three';
import type { Table } from '../../physics/table';
import { v3 } from '../space';
import { grid, merge, paint, plank, type Shade } from './mesh';
import { arc, cuts } from './outline';

/** Where the lounge floor is, below the cloth. */
const FLOOR = -0.82;
const CORNER = 0.062;

type P2 = [number, number];

/** Outer edge of the wood, from the middle of one pocket to the next, `inset` from the outside. */
function edge(t: Table, i: number, inset: number): P2[] {
  const w = t.spec.cushionDepth + t.spec.railWidth;
  const [X, Y] = [t.halfL + w, t.halfW + w];
  const list = cuts(t);
  const [from, to] = [list[i]!, list[(i + 1) % 6]!];
  const r = Math.max(0.004, CORNER - inset);
  const corner = (c: (typeof list)[number]) => ({
    x: Math.sign(c.p.ox) * (X - CORNER),
    y: Math.sign(c.p.oy) * (Y - CORNER),
    r,
  });
  const out: P2[] = [];
  if (from.p.side) out.push([0, Math.sign(from.p.oy) * (Y - inset)]);
  else out.push(...arc(corner(from), from.out, from.out - Math.PI / 4, 6));
  if (to.p.side) out.push([0, Math.sign(to.p.oy) * (Y - inset)]);
  else out.push(...arc(corner(to), to.out + Math.PI / 4, to.out, 6));
  return out;
}

/** Rounded shoulder, face, bead and underside: inset from the outside and height. */
const PROFILE: readonly P2[] = [
  [0.02, 0],
  [0.0135, -0.0008],
  [0.0078, -0.0034],
  [0.0034, -0.0078],
  [0.0008, -0.0135],
  [0, -0.02],
  [0, -0.066],
  [0.0025, -0.071],
  [0.009, -0.0735],
  [0.0105, -0.079],
  [0.0065, -0.083],
  [0.0055, -0.088],
  [0.009, -0.093],
  [0.018, -0.096],
  [0.1, -0.096],
];
const PROFILE_LIGHT = [1, 1, 1, 1, 0.98, 0.92, 0.7, 0.5, 0.28, 0.32, 0.6, 0.5, 0.3, 0.16, 0.04];

/** One length of rail between two pockets, mitred at the corners. */
function rail(t: Table, i: number, top: number): BufferGeometry[] {
  const list = cuts(t);
  const [from, to] = [list[i]!, list[(i + 1) % 6]!];
  const alongX = i !== 2 && i !== 5;
  const shift = i * 0.283;
  const uv = (p: Vector3, across: number): [number, number] => [
    (alongX ? p.x : p.z) + shift,
    across + shift,
  ];
  const inner: P2[] = [...arc(from.p, from.out, from.a1, 14), ...arc(to.p, to.a0, to.out, 14)];
  const s = new Shape();
  const loop = [...inner, ...edge(t, i, PROFILE[0]![0]).reverse()];
  loop.forEach(([x, y], k) => (k ? s.lineTo(x, y) : s.moveTo(x, y)));
  const flat = new ShapeGeometry(s).rotateX(-Math.PI / 2).translate(0, top, 0);
  const pos = flat.getAttribute('position');
  const at = new Vector3();
  for (let k = 0; k < pos.count; k++) {
    at.fromBufferAttribute(pos, k);
    flat.getAttribute('uv').setXY(k, ...uv(at, alongX ? at.z : at.x));
  }
  let down = 0;
  const fall = PROFILE.map(([d, z], k) => {
    const q = PROFILE[k - 1];
    if (q) down += Math.hypot(d - q[0], z - q[1]);
    return down;
  });
  const side = grid(
    PROFILE.map(([d, z]) => edge(t, i, d).map(([x, y]) => v3(x, y, top + z))),
    { uv: (r, _, p) => uv(p, fall[r]! + 0.31), shade: (r) => PROFILE_LIGHT[r]!, flip: true },
  );
  const lip = grid(
    [0, -0.0022, -0.012].map((z) => inner.map(([x, y]) => v3(x, y, top + z))),
    { uv: (r, _, p) => uv(p, r * 0.01), shade: (r) => [0.5, 0.16, 0.05][r]! },
  );
  return [paint(flat, '#ffffff'), side, lip];
}

const under: Shade = (p) => 0.2 + 0.62 * Math.min(1, Math.max(0, (-0.07 - p.y) / 0.1));

/** Framed panels along one side of the cabinet. The side faces +z before it is turned. */
function panels(length: number, top: number, bottom: number, count: number): BufferGeometry[] {
  const [h, mid] = [top - bottom, (top + bottom) / 2];
  const out = [
    plank([length, h, 0.03], [0, mid, -0.015], '#7a6a62', under),
    plank([length, 0.034, 0.014], [0, top - 0.017, 0.007], '#c9b8ae', under),
    plank([length, 0.044, 0.018], [0, bottom + 0.022, 0.009], '#c9b8ae', under),
    plank([length, 0.012, 0.026], [0, bottom + 0.05, 0.011], '#94857c', under),
  ];
  const step = length / count;
  for (let i = 0; i <= count; i++) {
    const x = Math.min(length / 2 - 0.03, Math.max(-length / 2 + 0.03, -length / 2 + i * step));
    out.push(plank([0.06, h - 0.07, 0.014], [x, mid + 0.005, 0.007], '#c9b8ae', under));
    if (i === count) continue;
    const [w, t0, b0] = [step - 0.1, top - 0.046, bottom + 0.068];
    const c = -length / 2 + (i + 0.5) * step;
    const ring = (inset: number, z: number) =>
      (
        [
          [-1, 1],
          [1, 1],
          [1, -1],
          [-1, -1],
          [-1, 1],
        ] as const
      ).map(
        ([sx, sy]) => new Vector3(c + sx * (w / 2 - inset), sy > 0 ? t0 - inset : b0 + inset, z),
      );
    const field = grid([ring(0, 0.0005), ring(0.018, 0.011), ring(0.0185, 0.0112)], {
      uv: (_, __, p) => [p.x, p.y],
      flip: true,
    }).toNonIndexed();
    field.computeVertexNormals();
    out.push(paint(field, '#a8968c', under));
    out.push(
      plank([w - 0.037, t0 - b0 - 0.037, 0.0008], [c, (t0 + b0) / 2, 0.0108], '#b8a69b', under),
    );
  }
  return out;
}

/** Leg from a list of half widths and heights: square with soft edges, or turned round. */
function leg(profile: readonly P2[], square: boolean): BufferGeometry {
  const n = square ? 24 : 28;
  const rows = profile.map(([r, y]) =>
    Array.from({ length: n + 1 }, (_, k) => {
      const a = ((k + 0.5) / n) * Math.PI * 2;
      const [c, s] = [Math.cos(a), Math.sin(a)];
      const q = square ? r / (Math.abs(c) ** 12 + Math.abs(s) ** 12) ** (1 / 12) : r;
      return new Vector3(c * q, y, s * q);
    }),
  );
  // Sharp mouldings need their own normals on both sides, so rows are doubled.
  const sharp = rows.flatMap((r, i) => (i && i < rows.length - 1 ? [r, r] : [r]));
  const g = grid(sharp, {
    closed: true,
    flip: true,
    uv: (r, k) => [profile[(r + 1) >> 1]![1], (k / n) * 0.3],
    shade: (r) => 0.42 + 0.3 * Math.min(1, Math.max(0, (profile[(r + 1) >> 1]![1] + 0.8) / 0.5)),
  });
  return g;
}

const SQUARE: readonly P2[] = [
  [0.088, -0.1],
  [0.088, -0.31],
  [0.094, -0.316],
  [0.094, -0.332],
  [0.084, -0.342],
  [0.075, -0.36],
  [0.047, -0.716],
  [0.05, -0.722],
  [0.062, -0.728],
  [0.062, -0.782],
  [0.056, -0.79],
  [0, -0.79],
];
const TURNED: readonly P2[] = [
  [0.082, -0.1],
  [0.082, -0.27],
  [0.074, -0.278],
  [0.056, -0.285],
  [0.064, -0.292],
  [0.066, -0.302],
  [0.058, -0.312],
  [0.05, -0.32],
  [0.062, -0.345],
  [0.077, -0.39],
  [0.081, -0.43],
  [0.074, -0.48],
  [0.056, -0.55],
  [0.044, -0.62],
  [0.042, -0.655],
  [0.054, -0.662],
  [0.058, -0.674],
  [0.05, -0.684],
  [0.046, -0.7],
  [0.058, -0.73],
  [0.064, -0.755],
  [0.056, -0.782],
  [0.048, -0.79],
  [0, -0.79],
];

/** All the varnished wood: rails, cabinet and legs. */
export function woodGeometry(t: Table, top: number): BufferGeometry {
  const snooker = t.spec.kind === 'snooker';
  const w = t.spec.cushionDepth + t.spec.railWidth;
  // Snooker nets hang free outside the frame.
  const inset = snooker ? 0.19 : 0.06;
  const [X, Y] = [t.halfL + w - inset, t.halfW + w - inset];
  const [high, low] = [top - 0.09, snooker ? -0.25 : -0.3];
  const parts = t.pockets.flatMap((_, i) => rail(t, i, top));
  for (const [length, away, angle, count] of [
    [2 * X, Y, 0, snooker ? 6 : 4],
    [2 * Y, X, Math.PI / 2, snooker ? 3 : 2],
    [2 * X, Y, Math.PI, snooker ? 6 : 4],
    [2 * Y, X, -Math.PI / 2, snooker ? 3 : 2],
  ] as const) {
    for (const g of panels(length, high, low, count)) {
      parts.push(g.translate(0, 0, away).rotateY(angle));
    }
  }
  for (const [x, y] of legPlaces(t)) {
    const g = leg(snooker ? TURNED : SQUARE, !snooker);
    parts.push(g.translate(x, 0, y));
  }
  return merge(parts);
}

function legPlaces(t: Table): P2[] {
  const snooker = t.spec.kind === 'snooker';
  const w = t.spec.cushionDepth + t.spec.railWidth;
  const [X, Y] = [t.halfL + w - (snooker ? 0.26 : 0.14), t.halfW + w - (snooker ? 0.26 : 0.14)];
  return (snooker ? [-1, 0, 1] : [-1, 1]).flatMap((sx) =>
    [-1, 1].map((sy): P2 => [sx * X, sy * Y]),
  );
}

/** Brass feet that level the table. */
export function feet(t: Table): BufferGeometry[] {
  return legPlaces(t).flatMap(([x, y]) => [
    new CylinderGeometry(0.03, 0.034, 0.016, 20).translate(x, FLOOR + 0.008, y),
    new CylinderGeometry(0.012, 0.012, 0.02, 10).translate(x, FLOOR + 0.024, y),
  ]);
}
