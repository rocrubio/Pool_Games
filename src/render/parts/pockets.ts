import {
  BoxGeometry,
  BufferGeometry,
  CircleGeometry,
  Color,
  CylinderGeometry,
  Float32BufferAttribute,
  LatheGeometry,
  Matrix4,
  Quaternion,
  RingGeometry,
  Vector2,
  Vector3,
} from 'three';
import type { Table } from '../../physics/table';
import { v3 } from '../space';
import { grid, merge, paint } from './mesh';
import { cuts, turn, type Cut } from './outline';

/** The leather collar across: distance from the edge of the hole and height above the rail. */
const COLLAR: readonly (readonly [number, number])[] = [
  [-0.0025, -0.05],
  [-0.004, -0.008],
  [-0.0045, 0.0008],
  [-0.003, 0.0046],
  [0.0008, 0.0068],
  [0.007, 0.0074],
  [0.0165, 0.007],
  [0.0205, 0.0058],
  [0.024, 0.0066],
  [0.0285, 0.0056],
  [0.0315, 0.0028],
  [0.0322, -0.0006],
];
const COLLAR_LIGHT = [0.02, 0.2, 0.55, 0.9, 1.1, 1, 1, 0.55, 0.95, 1, 0.75, 0.3];
const STITCH = 0.0258;

const spot = (c: Cut, a: number, r: number, z: number): Vector3 =>
  v3(c.p.x + Math.cos(a) * r, c.p.y + Math.sin(a) * r, z);

/** Angles of the collar: round the back of the hole and a little over the cushion ends. */
function span(c: Cut): { from: number; sweep: number } {
  const over = c.p.side ? 0.02 : 0.1;
  return { from: c.a1 - over, sweep: turn(c.a0 - c.a1) + 2 * over };
}

function collar(c: Cut, top: number): BufferGeometry {
  const { from, sweep } = span(c);
  const n = 44;
  const columns = Array.from({ length: n + 3 }, (_, k) => {
    const cap = k === 0 || k === n + 2;
    const a = from + (sweep * Math.min(n, Math.max(0, k - 1))) / n;
    const lean = cap ? (k ? 0.012 : -0.012) : 0;
    return COLLAR.map(([d, z]) =>
      spot(c, a + lean, c.p.r + d, top + (cap ? Math.min(z, 0) - 0.003 : z)),
    );
  });
  return grid(
    COLLAR.map((_, r) => columns.map((col) => col[r]!)),
    { colour: '#0d0908', shade: (r) => COLLAR_LIGHT[r]! },
  );
}

function stitches(c: Cut, top: number): BufferGeometry[] {
  const { from, sweep } = span(c);
  const r = c.p.r + STITCH;
  const n = Math.round((sweep * r) / 0.0105);
  const up = new Vector3(0, 1, 0);
  return Array.from({ length: n }, (_, i) => {
    const a = from + (sweep * (i + 0.5)) / n;
    const m = new Matrix4().compose(
      spot(c, a, r, top + 0.0064),
      new Quaternion().setFromAxisAngle(up, a + Math.PI / 2),
      new Vector3(1, 1, 1),
    );
    return paint(new BoxGeometry(0.0062, 0.0012, 0.0014).applyMatrix4(m), '#d9c8a6');
  });
}

/** Leather bucket: lit at the rim, black at the bottom. */
function well(c: Cut, top: number, net: boolean): BufferGeometry[] {
  const wall = [
    [1.0, top - 0.004, 0.34],
    [1.0, 0, 0.16],
    [0.985, -0.03, 0.075],
    [0.95, -0.065, 0.03],
    [0.86, -0.11, 0.008],
    [0.74, -0.16, 0],
  ] as const;
  const n = 48;
  // The front half only starts below the cloth.
  const front = turn(c.a1 - c.a0);
  const rows = wall.map(([k, z]) =>
    Array.from({ length: n + 1 }, (_, i) => {
      const a = (i / n) * Math.PI * 2;
      const open = turn(a - c.a0) < front;
      return spot(c, a, c.p.r * k - (z < 0 ? 0.003 : -0.001), open ? Math.min(z, -0.026) : z);
    }),
  );
  const g = grid(rows, {
    colour: net ? '#6b4a32' : '#80523a',
    closed: true,
    flip: true,
    shade: (r, i) => wall[r]![2] * (i % 6 < 1 ? 0.45 : 1),
  });
  const floor = new CircleGeometry(c.p.r * 0.76, 24).rotateX(-Math.PI / 2);
  floor.translate(c.p.x, -0.158, -c.p.y);
  return [g, paint(floor, '#000000')];
}

/** Pearl diamond let into the wood, long way across the rail. */
function sight(x: number, y: number, z: number, across: boolean): BufferGeometry[] {
  const rhomb = (k: number, h: number, colour: string) => {
    const g = new CircleGeometry(1, 4).rotateX(-Math.PI / 2);
    g.scale(across ? 0.0052 * k : 0.0098 * k, 1, across ? 0.0098 * k : 0.0052 * k);
    return paint(g.translate(x, z + h, -y), colour);
  };
  return [rhomb(1.28, 0.0003, '#140805'), rhomb(1, 0.0006, '#efe4cc')];
}

function sights(t: Table, top: number): BufferGeometry[] {
  if (t.spec.kind !== 'pool') return [];
  const out: BufferGeometry[] = [];
  const off = t.spec.cushionDepth + t.spec.railWidth * 0.46;
  for (const s of [-1, 1]) {
    for (let i = 1; i < 8; i++) {
      if (i !== 4) out.push(...sight(-t.halfL + (i * t.halfL) / 4, s * (t.halfW + off), top, true));
    }
    for (let i = 1; i < 4; i++) {
      out.push(...sight(s * (t.halfL + off), -t.halfW + (i * t.halfW) / 2, top, false));
    }
  }
  return out;
}

/** A cube with a paper label and a hollow worn into its top. */
function chalk(x: number, y: number, top: number, angle: number): BufferGeometry[] {
  const h = 0.0215;
  const dish = new LatheGeometry(
    [
      [0.0082, h],
      [0.0066, h - 0.0018],
      [0.0035, h - 0.0045],
      [0, h - 0.0052],
    ].map(([r, z]) => new Vector2(r, z)),
    20,
  );
  const lid = new RingGeometry(0.0081, 0.0155, 20, 1).rotateX(-Math.PI / 2).translate(0, h, 0);
  // Pull the round lid out to the square of the cube.
  const pos = lid.getAttribute('position');
  for (let i = 0; i < pos.count; i++) {
    const m = Math.max(Math.abs(pos.getX(i)), Math.abs(pos.getZ(i)));
    const r = Math.hypot(pos.getX(i), pos.getZ(i));
    if (r > 0.012) pos.setXYZ(i, (pos.getX(i) * 0.011) / m, h, (pos.getZ(i) * 0.011) / m);
  }
  const wall = (half: number, from: number, to: number) =>
    grid(
      [to, from].map((z) =>
        (
          [
            [-1, -1],
            [1, -1],
            [1, 1],
            [-1, 1],
            [-1, -1],
          ] as const
        ).map(([a, b]) => new Vector3(a * half, z, b * half)),
      ),
      { flip: true },
    ).toNonIndexed();
  const sides = [
    paint(wall(0.011, 0.0145, h), '#6fb2ee'),
    paint(wall(0.0112, 0, 0.0145), '#2a63b0'),
    paint(wall(0.0113, 0.0055, 0.0085), '#f0e6cf'),
  ];
  for (const g of sides) g.computeVertexNormals();
  return [
    ...sides,
    paint(lid, '#7dbdf5'),
    paint(dish, '#5a9fe0', (p) => 0.55 + ((p.y - h + 0.0052) / 0.0052) * 0.45),
  ].map((g) => g.rotateY(angle).translate(x, top, -y));
}

export const chalkPlaces = (t: Table): [number, number, number][] => {
  const rail = t.halfW + t.spec.cushionDepth + t.spec.railWidth * 0.72;
  return [
    [-t.halfL * 0.63, -rail, 0.4],
    [t.halfL * 0.36, rail, -0.3],
  ];
};

/** Everything small and dull: leather, thread, pearl and chalk. */
export function trimGeometry(t: Table, top: number): BufferGeometry {
  return merge([
    ...cuts(t).flatMap((c) => [collar(c, top), ...stitches(c, top)]),
    ...sights(t, top),
    ...chalkPlaces(t).flatMap(([x, y, a]) => chalk(x, y, top, a)),
  ]);
}

export const wellGeometry = (t: Table, top: number): BufferGeometry =>
  merge(cuts(t).flatMap((c) => well(c, top, t.spec.kind === 'snooker')));

/** Snooker nets, seen from outside under the rail. */
export function netGeometry(t: Table, top: number): BufferGeometry {
  return merge(
    cuts(t).map((c) => {
      const profile = [
        [1.02, top - 0.08],
        [1.04, -0.09],
        [0.98, -0.14],
        [0.72, -0.19],
        [0.3, -0.215],
      ].map(([k, y]) => new Vector2(c.p.r * k!, y));
      return new LatheGeometry(profile, 28).translate(c.p.x, 0, -c.p.y);
    }),
  );
}

/** Rails that carry potted snooker balls away from each net. */
export function ballRails(t: Table): BufferGeometry[] {
  return cuts(t).flatMap(({ p }) => {
    const dir = v3(p.side ? 1 : -Math.sign(p.ox), 0, -0.12).normalize();
    const start = v3(p.x, p.y, -0.17);
    const across = v3(0, 1);
    const turnTo = new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), dir);
    const hoop = new RingGeometry(p.r * 1.01, p.r * 1.09, 28, 1).rotateX(-Math.PI / 2);
    return [
      hoop.translate(p.x, -0.052, -p.y),
      ...[-0.017, 0.017].map((o) => {
        const g = new CylinderGeometry(0.0035, 0.0035, 0.42, 8).applyQuaternion(turnTo);
        const at = start.clone().addScaledVector(dir, 0.22).addScaledVector(across, o);
        return g.translate(at.x, at.y, at.z);
      }),
    ];
  });
}

/** Soft ring of light round one hole. Black adds nothing, so the edges fade. */
export function glowGeometry(t: Table, i: number, top: number): BufferGeometry {
  const c = cuts(t)[i]!;
  const back = turn(c.a0 - c.a1);
  const ring = (
    [
      [-0.013, 0],
      [-0.005, 0.22],
      [-0.0015, 1],
      [0.0025, 1],
      [0.006, 0.26],
      [0.017, 0.07],
      [0.034, 0],
    ] as const
  ).map(([d, k]) => ({ d, k }));
  const strip = (from: number, sweep: number, z: number) => {
    const n = 40;
    return ring.map(({ d }) =>
      Array.from({ length: n + 1 }, (_, k) => spot(c, from + (sweep * k) / n, c.p.r + d, z)),
    );
  };
  const tint = new Color('#ffb54a');
  const g = merge([
    grid(strip(c.a1, back, top + 0.009), { shade: (r) => ring[r]!.k }),
    grid(strip(c.a0, turn(c.a1 - c.a0), 0.0025), { shade: (r) => ring[r]!.k }),
  ]);
  const col = g.getAttribute('color');
  const out: number[] = [];
  for (let k = 0; k < col.count; k++) {
    const v = col.getX(k);
    out.push(tint.r * v, tint.g * v, tint.b * v);
  }
  g.setAttribute('color', new Float32BufferAttribute(out, 3));
  return g;
}
