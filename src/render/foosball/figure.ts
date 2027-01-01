/*
 * One cast-metal player, painted by hand. Its own space: the bar's axis at the origin, +x towards
 * the other goal, y up, hanging straight. Feet and legs follow the capsules of the physics; above
 * them the figure stays inside the shape the ball hits.
 */
import { BufferGeometry, Color, Float32BufferAttribute, Vector3 } from 'three';
import { PLAYER } from '../../foosball/geometry';
import { createRng } from '../../physics/dmath';

export interface Kit {
  /** One colour, or two for vertical stripes. */
  shirt: readonly string[];
  shorts: string;
  socks: string;
  /** Collar, and the turnover of the socks. */
  trim: string;
  /** Cuffs and hems. */
  second: string;
}

export const KITS: readonly [Kit, Kit] = [
  {
    shirt: ['#1d3f8f', '#8a1622'],
    shorts: '#151f4a',
    socks: '#151f4a',
    trim: '#8a1622',
    second: '#1d3f8f',
  },
  { shirt: ['#e6e0d0'], shorts: '#ddd7c6', socks: '#e2dccb', trim: '#b99338', second: '#17234a' },
];

/** `near` is at most 2500 triangles a figure, `far` about 400. */
export type Detail = 'near' | 'far';

const SKIN = ['#dcae90', '#cf9d7c', '#e4bb9d', '#c28f6e'];
const HAIR = ['#1d120d', '#43240f', '#0e0b0a', '#6a421f', '#7d766c'];
const LEATHER = '#1c120d';
const SOLE = '#8c6538';
const METAL = '#9a958b';

const bell = (x: number): number => Math.exp(-x * x);
const smooth = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const v = (x: number, y: number, z: number): Vector3 => new Vector3(x, y, z);

/** A grid of points, `rows` by `cols`, faces outward when columns turn about the row direction. */
interface Grid {
  rows: number;
  cols: number;
  at: (row: number, col: number) => Vector3;
  /** Colour of the cell between rows `row`, `row + 1` and columns `col`, `col + 1`. */
  colour: (row: number, col: number) => string;
  /** The last column meets the first. */
  closed?: boolean;
  /** A point well inside, to turn the faces outwards if they look in. */
  inside?: Vector3;
}

function finished(pos: number[], normal: number[], colour: number[]): BufferGeometry {
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new Float32BufferAttribute(normal, 3));
  g.setAttribute('uv', new Float32BufferAttribute(new Float32Array((pos.length / 3) * 2), 2));
  g.setAttribute('color', new Float32BufferAttribute(colour, 3));
  return g;
}

/** Smoothly shaded, but one colour per cell, so that painted edges are crisp. */
function skin({ rows, cols, at, colour, closed = true, inside }: Grid): BufferGeometry {
  const wide = closed ? cols : cols + 1;
  const points = Array.from({ length: rows * wide }, (_, i) => at(Math.floor(i / wide), i % wide));
  const faces: [number, number, number, number, number][] = [];
  for (let r = 0; r + 1 < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const a = r * wide + c;
      const b = r * wide + ((c + 1) % wide);
      faces.push([a, b, b + wide, r, c], [a, b + wide, a + wide, r, c]);
    }
  }
  const normals = points.map(() => v(0, 0, 0));
  const cross = new Vector3();
  const edge = new Vector3();
  let outward = 0;
  for (const [a, b, c] of faces) {
    cross.subVectors(points[c]!, points[b]!).cross(edge.subVectors(points[a]!, points[b]!));
    for (const i of [a, b, c]) normals[i]!.add(cross);
    if (inside) outward += cross.dot(edge.subVectors(points[a]!, inside));
  }
  const flip = outward < 0;
  const pos: number[] = [];
  const nor: number[] = [];
  const col: number[] = [];
  const paint = new Color();
  for (const [a, b, c, r, k] of faces) {
    // Cells that have shrunk to a point need no second triangle.
    if (points[a]!.distanceToSquared(points[b]!) < 1e-12) continue;
    if (points[b]!.distanceToSquared(points[c]!) < 1e-12) continue;
    if (points[a]!.distanceToSquared(points[c]!) < 1e-12) continue;
    paint.set(colour(r, k));
    for (const i of flip ? [a, c, b] : [a, b, c]) {
      const p = points[i]!;
      const n = normals[i]!.clone().normalize();
      if (flip) n.negate();
      pos.push(p.x, p.y, p.z);
      nor.push(n.x, n.y, n.z);
      col.push(paint.r, paint.g, paint.b);
    }
  }
  return finished(pos, nor, col);
}

/** A surface over two measures, for laying dabs of paint on. */
type Surface = (a: number, b: number) => Vector3;

/** A flat patch of paint with a ragged or shaped outline, lying just over a surface. */
function dab(
  on: Surface,
  outline: readonly (readonly [number, number])[],
  colour: string,
  inside: Vector3,
  lift = 0.00018,
): BufferGeometry {
  const mid = outline.reduce(
    (s, [a, b]) => [s[0] + a / outline.length, s[1] + b / outline.length] as [number, number],
    [0, 0] as [number, number],
  );
  const raised = ([a, b]: readonly [number, number]): { p: Vector3; n: Vector3 } => {
    const p = on(a, b);
    const n = on(a + 1e-4, b)
      .sub(p)
      .cross(on(a, b + 1e-4).sub(p))
      .normalize();
    if (n.dot(p.clone().sub(inside)) < 0) n.negate();
    return { p: p.addScaledVector(n, lift), n };
  };
  const centre = raised(mid);
  const ring = outline.map(raised);
  const paint = new Color(colour);
  const pos: number[] = [];
  const nor: number[] = [];
  const col: number[] = [];
  ring.forEach((a, i) => {
    const b = ring[(i + 1) % ring.length]!;
    const face = a.p.clone().sub(centre.p).cross(b.p.clone().sub(centre.p));
    for (const q of face.dot(centre.n) >= 0 ? [centre, a, b] : [centre, b, a]) {
      pos.push(q.p.x, q.p.y, q.p.z);
      nor.push(q.n.x, q.n.y, q.n.z);
      col.push(paint.r, paint.g, paint.b);
    }
  });
  return finished(pos, nor, col);
}

/** One flat triangle, turned to look away from `inside`. */
function facet(
  a: Vector3,
  b: Vector3,
  c: Vector3,
  colour: string,
  inside: Vector3,
): BufferGeometry {
  const n = b.clone().sub(a).cross(c.clone().sub(a)).normalize();
  const flip = n.dot(a.clone().sub(inside)) < 0;
  if (flip) n.negate();
  const paint = new Color(colour);
  const corners = flip ? [a, c, b] : [a, b, c];
  return finished(
    corners.flatMap((p) => [p.x, p.y, p.z]),
    corners.flatMap(() => [n.x, n.y, n.z]),
    corners.flatMap(() => [paint.r, paint.g, paint.b]),
  );
}

/** Superellipse: rounder than a box, broader than a circle. */
const round = (t: number, power: number): number => Math.sign(t) * Math.abs(t) ** (2 / power);

/** Between the values given at some heights. */
function along(table: readonly (readonly number[])[], y: number, k: number): number {
  let i = 0;
  while (i + 2 < table.length && y > table[i + 1]![0]!) i++;
  const [a, b] = [table[i]!, table[i + 1]!];
  const t = Math.min(1, Math.max(0, (y - a[0]!) / (b[0]! - a[0]!)));
  return a[k]! + (b[k]! - a[k]!) * t;
}

/** Height, half depth, half width of the shirt. */
const TORSO = [
  [-0.0236, 0.0099, 0.0124],
  [-0.021, 0.0091, 0.0112],
  [-0.0135, 0.0084, 0.0101],
  [-0.006, 0.0099, 0.0114],
  [0.002, 0.012, 0.0136],
  [0.009, 0.0122, 0.015],
  [0.0142, 0.0103, 0.0142],
  [0.018, 0.0074, 0.0096],
  [0.0203, 0.0058, 0.0066],
] as const;

const HEAD_Y = 0.0336;
const HEAD: Vector3 = v(0, HEAD_Y, 0);

/** The skull and face: `az` 0 is straight ahead, `el` up. Brow, sockets, cheeks and chin. */
function headAt(az: number, el: number, jaw: number): Vector3 {
  const s = Math.sin(el);
  const c = Math.cos(el);
  const low = smooth(0, 0.95, -s);
  const front = bell(az / 0.9);
  let depth = 0.0091;
  depth += 0.0009 * bell(az / 0.75) * bell((s - 0.25) / 0.11);
  depth -= 0.0011 * bell((Math.abs(az) - 0.42) / 0.23) * bell((s - 0.04) / 0.13);
  depth += 0.0013 * bell(az / 0.42) * bell((s + 0.8) / 0.17);
  depth += 0.0005 * bell((Math.abs(az) - 0.75) / 0.3) * bell((s + 0.15) / 0.2);
  depth -= 0.0009 * low * (1 - front);
  const width = 0.0084 * (1 - (0.3 - 0.16 * jaw) * low);
  return v(depth * c * Math.cos(az), HEAD_Y + 0.0108 * s, -width * c * Math.sin(az));
}

/** Where the hair stops, in elevation, all the way round. */
function hairline(az: number, style: number): number {
  const a = Math.abs(az);
  const front = style === 3 ? 0.82 : style === 2 ? 0.66 : 0.56;
  const temple = style === 3 ? 0.5 : 0.36;
  if (a < 0.9) return front + (temple - front) * smooth(0.35, 0.9, a);
  // Down in front of the ear, over it, and low at the nape.
  if (a < 1.9) return temple - (temple - 0.06) * smooth(0.9, 1.45, a);
  return 0.06 - 0.62 * smooth(1.9, 2.6, a);
}

const grain = (p: Vector3, f: number): number =>
  Math.sin(p.x * f + Math.sin(p.y * f * 1.31) * 2) * Math.sin(p.z * f * 0.87 + p.y * f * 0.53);

/** Grime settles where brushes and rags do not reach; old enamel is never even. */
function weather(parts: readonly BufferGeometry[], tone: number): void {
  const p = new Vector3();
  for (const g of parts) {
    const pos = g.getAttribute('position');
    const col = g.getAttribute('color');
    for (let i = 0; i < pos.count; i++) {
      p.fromBufferAttribute(pos, i);
      const crease =
        0.42 * bell((p.y - 0.0198) / 0.0016) * smooth(0.011, 0.005, Math.abs(p.z)) +
        0.3 * bell((p.y + 0.0222) / 0.0022) +
        0.34 * bell((p.y + 0.039) / 0.003) * smooth(0.007, 0.002, Math.abs(p.z)) +
        0.3 * bell((p.y + 0.0478) / 0.0014) +
        0.28 * bell((p.y + 0.0563) / 0.0014) +
        0.3 * bell((p.y + 0.0636) / 0.0016) +
        0.22 * bell((p.y - 0.002) / 0.008) * bell((Math.abs(p.z) - 0.012) / 0.0016) +
        0.16 * bell((p.y - 0.0292) / 0.002);
      const folds =
        p.y > -0.019 && p.y < -0.004
          ? 0.13 * Math.max(0, Math.sin(p.z * 820 + p.y * 640 + p.x * 300)) ** 2
          : 0;
      const mottle = 1 + 0.07 * grain(p, 900) + 0.05 * grain(p, 2600);
      const k = tone * mottle * (1 - Math.min(0.55, crease + folds));
      // Old varnish yellows.
      col.setXYZ(i, col.getX(i) * k, col.getY(i) * k * 0.985, col.getZ(i) * k * 0.95);
    }
  }
}

/** The parts of one figure, each with position, normal, uv and colour, none indexed. */
export function figureParts(team: 0 | 1, seed: number, detail: Detail = 'near'): BufferGeometry[] {
  const rng = createRng(1000 + seed * 7919);
  const near = detail === 'near';
  const kit = KITS[team];
  const flesh = SKIN[Math.floor(rng() * SKIN.length)]!;
  const hair = HAIR[Math.floor(rng() * HAIR.length)]!;
  const style = seed % 4;
  const moustache = rng() < 0.35;
  const jaw = rng();
  const tone = 0.9 + rng() * 0.16;
  const out: BufferGeometry[] = [];
  const striped = kit.shirt.length > 1;
  /** A brush held by hand never quite draws a straight edge. */
  const wobble = (a: number, b: number): number =>
    Math.sin(a * 12.9 + b * 78.2 + seed * 3.1) * Math.sin(a * 4.7 + b * 11.3 + seed);

  // --- the shirt -------------------------------------------------------------------------------
  const around = near ? 24 : 10;
  const heights = near
    ? TORSO.map((r) => r[0])
    : [-0.0236, -0.0135, 0.002, 0.0142, 0.0203].map(Number);
  const torso: Surface = (az, y) => {
    const low = smooth(-0.004, -0.019, y);
    // Cloth gathered above the waist.
    const fold = 1 + 0.07 * low * Math.sin(az * 7 + y * 520 + seed) * smooth(-0.0236, -0.021, y);
    return v(
      along(TORSO, y, 1) * fold * round(Math.cos(az), 2.4),
      y,
      -along(TORSO, y, 2) * fold * round(Math.sin(az), 2.4),
    );
  };
  out.push(
    skin({
      rows: heights.length,
      cols: around,
      at: (r, c) => {
        const az = (c / around) * Math.PI * 2;
        const edge = striped ? 0.045 * wobble(r, c) : 0;
        return torso(az + edge, heights[r]!);
      },
      colour: (_r, c) => {
        if (!striped) return kit.shirt[0]!;
        return kit.shirt[Math.floor((c * 12) / around + (near ? 0.5 : 0)) % 2]!;
      },
    }),
  );

  // --- the shorts: a seat, and two short legs with a hem ---------------------------------------
  const seat = near
    ? [
        [-0.0338, 0.0045, 0.0065],
        [-0.0318, 0.0076, 0.012],
        [-0.0275, 0.0085, 0.0129],
        [-0.022, 0.0086, 0.0111],
      ]
    : [
        [-0.034, 0.006, 0.007],
        [-0.03, 0.0084, 0.0126],
        [-0.022, 0.0088, 0.0111],
      ];
  const hips = near ? 14 : 7;
  out.push(
    skin({
      rows: seat.length,
      cols: hips,
      at: (r, c) => {
        const az = (c / hips) * Math.PI * 2;
        return v(
          seat[r]![1]! * round(Math.cos(az), 2.3),
          seat[r]![0]!,
          -seat[r]![2]! * round(Math.sin(az), 2.3),
        );
      },
      colour: () => kit.shorts,
    }),
  );

  const legPart = PLAYER.filter((p) => p.name === 'leg');
  for (const leg of legPart) {
    const side = Math.sign(-leg.y0);
    /** The leg's own line, from the hip to the ankle. */
    const zAt = (y: number): number =>
      side * (Math.abs(leg.y0) + (Math.abs(leg.y1 - leg.y0) * (-leg.d0 - y)) / (leg.d1 - leg.d0));

    // The trouser leg.
    const hem: readonly (readonly [number, number, number])[] = near
      ? [
          [-0.0472, 0.0075, 0],
          [-0.0456, 0.0076, 0],
          [-0.0452, 0.0071, 0],
          [-0.038, 0.0076, 0.15],
          [-0.0285, 0.0064, 1.3],
        ]
      : [
          [-0.0472, 0.0075, 0],
          [-0.0295, 0.0068, 1.2],
        ];
    const thigh = near ? 10 : 5;
    out.push(
      skin({
        rows: hem.length,
        cols: thigh,
        inside: v(0, -0.038, zAt(-0.038)),
        at: (r, c) => {
          const [y, radius, inwards] = hem[r]!;
          const az = (c / thigh) * Math.PI * 2;
          const fold = 1 + (near && r === 3 ? 0.09 * Math.sin(az * 3 + side) : 0);
          const z = zAt(y) * (1 - inwards * 0.35);
          return v(
            radius * fold * Math.cos(az),
            y + (r < 2 ? 0.0007 * Math.cos(az * 2 + side) : 0),
            z - radius * fold * Math.sin(az),
          );
        },
        colour: (r) => (near && r === 0 ? kit.second : kit.shorts),
      }),
    );

    // Bare knee, sock with its turnover, and the ankle into the boot.
    const limb: readonly (readonly [number, number, number, string])[] = near
      ? [
          // height, radius, how far back the muscle swells, colour of the band above
          [-0.0648, 0.0049, 0, kit.socks],
          [-0.0598, 0.0055, 0.0002, kit.socks],
          [-0.0562, 0.0064, 0.0006, kit.socks],
          [-0.0558, 0.0071, 0.0004, kit.trim],
          [-0.0528, 0.0072, 0.0004, kit.socks],
          [-0.0521, 0.006, 0.0004, flesh],
          [-0.0488, 0.0055, -0.0004, flesh],
          [-0.044, 0.0062, 0, flesh],
          [-0.04, 0.0055, 0, flesh],
        ]
      : [
          [-0.0648, 0.0052, 0, kit.socks],
          [-0.0555, 0.0069, 0.0004, kit.trim],
          [-0.052, 0.0062, 0, flesh],
          [-0.047, 0.0062, 0, flesh],
        ];
    const calf = near ? 8 : 5;
    const legAt: Surface = (az, y) => {
      let i = 0;
      while (i + 2 < limb.length && y > limb[i + 1]![0]) i++;
      const [a, b] = [limb[i]!, limb[i + 1]!];
      const t = Math.min(1, Math.max(0, (y - a[0]) / (b[0] - a[0])));
      const radius = a[1] + (b[1] - a[1]) * t;
      const back = a[2] + (b[2] - a[2]) * t;
      return v(radius * Math.cos(az) - back, y, zAt(y) - radius * Math.sin(az));
    };
    out.push(
      skin({
        rows: limb.length,
        cols: calf,
        inside: v(0, -0.052, zAt(-0.052)),
        at: (r, c) => {
          const y = limb[r]![0] + (r > 2 && r < 7 ? 0.00045 * wobble(r, c + side) : 0);
          return legAt((c / calf) * Math.PI * 2, y);
        },
        colour: (r) => limb[r]![3],
      }),
    );
    if (near && rng() < 0.75) {
      // The knee, knocked to the metal.
      const y = -0.049 + rng() * 0.0015;
      out.push(
        dab(
          legAt,
          [
            [-0.3, y - 0.0009],
            [0.05, y - 0.0015],
            [0.35, y],
            [0.1, y + 0.0011],
            [-0.22, y + 0.0005],
          ],
          METAL,
          v(0, y, zAt(y)),
        ),
      );
    }
  }

  // --- heavy boots -----------------------------------------------------------------------------
  for (const boot of PLAYER.filter((p) => p.name === 'boot')) {
    const z0 = -boot.y0;
    const axis = -boot.d0;
    /** Half width and height above the axis, from under the sole round to the top. */
    const half: readonly (readonly [number, number, string])[] = near
      ? [
          [0.0047, -0.007, SOLE],
          [0.0067, -0.005, SOLE],
          [0.0069, -0.0036, SOLE],
          [0.0063, -0.0033, LEATHER],
          [0.0068, 0.0004, LEATHER],
          [0.0052, 0.0047, LEATHER],
          [0, 0.0062, LEATHER],
        ]
      : [
          [0.0047, -0.007, SOLE],
          [0.0071, -0.0015, LEATHER],
          [0, 0.006, LEATHER],
        ];
    const profile = [
      ...half,
      ...half
        .slice(0, -1)
        .reverse()
        .map(([w, h, c]) => [-w, h, c] as const),
    ];
    const stations: readonly (readonly [number, number])[] = near
      ? [
          [-0.0113, 0.12],
          [-0.0095, 0.68],
          [-0.004, 1],
          [0.002, 0.95],
          [0.0085, 1],
          [0.013, 0.72],
          [0.0153, 0.15],
        ]
      : [
          [-0.0112, 0.2],
          [-0.005, 0.98],
          [0.009, 0.98],
          [0.015, 0.2],
        ];
    const inside = v(0.002, axis, z0);
    const at = (r: number, c: number): Vector3 => {
      const [x, k] = stations[r]!;
      const [w, h] = profile[c]!;
      return v(x, axis + h * (h < -0.002 ? Math.min(1, k + 0.08) : k), z0 + w * k);
    };
    out.push(
      skin({
        rows: stations.length,
        cols: profile.length - 1,
        closed: false,
        inside,
        at,
        colour: (_r, c) => profile[c < half.length - 1 ? c : c + 1]![2],
      }),
      // The flat of the sole.
      skin({
        rows: stations.length,
        cols: 1,
        closed: false,
        inside,
        at: (r, c) => at(r, c ? profile.length - 1 : 0),
        colour: () => SOLE,
      }),
    );
    if (near) {
      // Toe caps rubbed to grey metal, and here and there the side.
      const toe: Surface = (t, u) => {
        const r = Math.min(stations.length - 2, Math.max(0, Math.floor(t)));
        const c = Math.min(profile.length - 2, Math.max(0, Math.floor(u)));
        const [s, q] = [t - r, u - c];
        return at(r, c)
          .multiplyScalar((1 - s) * (1 - q))
          .addScaledVector(at(r + 1, c), s * (1 - q))
          .addScaledVector(at(r, c + 1), (1 - s) * q)
          .addScaledVector(at(r + 1, c + 1), s * q);
      };
      const patch = (t: number, u: number, a: number, b: number): BufferGeometry =>
        dab(
          toe,
          [
            [t - a, u],
            [t - a * 0.2, u - b],
            [t + a * 0.8, u - b * 0.4],
            [t + a * 0.5, u + b * 0.9],
            [t - a * 0.4, u + b * 0.6],
          ],
          METAL,
          inside,
        );
      out.push(patch(4.9 + rng() * 0.3, 4.2 + rng() * 3.5, 0.45, 0.7));
      if (rng() < 0.6) out.push(patch(1.5 + rng() * 2, rng() < 0.5 ? 1.6 : 10.3, 0.5, 0.45));
    }
  }

  // --- arms along the body, with hands ---------------------------------------------------------
  const tube = (
    from: Vector3,
    to: Vector3,
    radii: readonly (readonly [number, number, string])[],
    sides: number,
  ): BufferGeometry => {
    const dir = to.clone().sub(from).normalize();
    const u = v(1, 0, 0).addScaledVector(dir, -dir.x).normalize();
    const w = dir.clone().cross(u);
    return skin({
      rows: radii.length,
      cols: sides,
      inside: from.clone().lerp(to, 0.5),
      at: (r, c) => {
        const [t, radius] = radii[r]!;
        const az = (c / sides) * Math.PI * 2;
        return from
          .clone()
          .lerp(to, t)
          .addScaledVector(u, Math.cos(az) * radius)
          .addScaledVector(w, Math.sin(az) * radius);
      },
      colour: (r) => radii[r]![2],
    });
  };
  for (const s of [-1, 1]) {
    const sleeve = kit.shirt[striped && s > 0 ? 1 : 0]!;
    const shoulder = v(0, 0.012, s * 0.0127);
    const elbow = v(-0.0009, -0.006, s * 0.016);
    const wrist = v(0.0022, -0.021, s * 0.0152);
    const hand = v(0.003, -0.0283, s * 0.0146);
    out.push(
      tube(
        shoulder,
        elbow,
        near
          ? [
              [-0.08, 0.0004, sleeve],
              [0.08, 0.0033, sleeve],
              [0.35, 0.004, sleeve],
              [0.74, 0.0034, kit.second],
              [0.9, 0.0033, flesh],
              [1.05, 0.0029, flesh],
            ]
          : [
              [-0.06, 0.001, sleeve],
              [0.3, 0.004, sleeve],
              [1.05, 0.003, flesh],
            ],
        near ? 7 : 4,
      ),
      tube(
        elbow,
        wrist,
        near
          ? [
              [-0.02, 0.0029, flesh],
              [0.35, 0.0031, flesh],
              [1, 0.0021, flesh],
            ]
          : [
              [0, 0.003, flesh],
              [1, 0.0022, flesh],
            ],
        near ? 6 : 4,
      ),
    );
    if (near) {
      out.push(
        tube(
          wrist,
          hand,
          [
            [0, 0.002, flesh],
            [0.4, 0.0028, flesh],
            [0.85, 0.0026, flesh],
            [1.1, 0.0003, flesh],
          ],
          7,
        ),
        tube(
          v(0.004, -0.023, s * 0.0147),
          v(0.0062, -0.0268, s * 0.0138),
          [
            [0, 0.0011, flesh],
            [0.7, 0.001, flesh],
            [1.1, 0.0002, flesh],
          ],
          5,
        ),
      );
    }
  }

  // --- neck and collar -------------------------------------------------------------------------
  out.push(
    tube(
      v(0, 0.016, 0),
      v(0.0004, 0.029, 0),
      [
        [0, 0.0068, flesh],
        [0.35, 0.0058, flesh],
        [1, 0.006, flesh],
      ],
      near ? 8 : 5,
    ),
  );
  if (near) {
    out.push(
      tube(
        v(0, 0.0182, 0),
        v(0.0002, 0.0222, 0),
        [
          [0, 0.0072, kit.trim],
          [0.6, 0.0068, kit.trim],
          [1, 0.006, kit.trim],
        ],
        10,
      ),
    );
    const chest = v(0, 0, 0);
    // Two pointed collar flaps and a buttoned front.
    for (const s of [-1, 1]) {
      out.push(
        dab(
          torso,
          [
            [s * 0.04, 0.0186],
            [s * 0.55, 0.0192],
            [s * 0.5, 0.0128],
            [s * 0.12, 0.0156],
          ],
          kit.trim,
          chest,
          0.0006,
        ),
      );
    }
    for (const y of [0.0128, 0.0082]) {
      out.push(
        dab(
          torso,
          [
            [-0.035, y - 0.0003],
            [0, y - 0.0006],
            [0.035, y - 0.0003],
            [0.035, y + 0.0003],
            [0, y + 0.0006],
            [-0.035, y + 0.0003],
          ],
          striped ? '#c9bfa8' : kit.trim,
          chest,
          0.0004,
        ),
      );
    }
    out.push(
      // A line of paint above the hem.
      skin({
        rows: 2,
        cols: around,
        at: (r, c) => {
          const y = r ? -0.0204 : -0.0224;
          const p = torso((c / around) * Math.PI * 2, y + 0.0003 * wobble(c, 2));
          return p.multiply(v(1.025, 1, 1.025));
        },
        colour: () => kit.second,
      }),
    );
  }

  // --- the head --------------------------------------------------------------------------------
  const cols = near ? 18 : 8;
  const rows = near ? 14 : 6;
  /** More columns on the face than at the back. */
  const turn = (c: number): number => {
    const u = (c / cols) * 2 - 1;
    return Math.PI * Math.sign(u) * Math.abs(u) ** (near ? 1.4 : 1);
  };
  const face: Surface = (az, el) => headAt(az, el, jaw);
  out.push(
    skin({
      rows,
      cols,
      inside: HEAD,
      at: (r, c) => face(turn(c), (r / (rows - 1) - 0.5) * Math.PI),
      colour: () => flesh,
    }),
  );
  // Moulded hair: a shell over the skull with strands, and a parting or a wave.
  const part = style === 0 ? 0.42 : style === 1 ? 0 : undefined;
  const locks: Surface = (az, t) => {
    const line = hairline(az, style) + (near ? 0.035 * wobble(az * 3, style) : 0);
    const el = Math.PI / 2 - t * (Math.PI / 2 - line);
    const p = face(az, el);
    let thick = style === 3 ? 0.00055 : 0.0012;
    // So few facets need more room to clear the skull.
    if (!near) thick += 0.0016;
    thick += 0.00032 * Math.sin(az * 11 + el * (style === 2 ? 2 : 6) + seed) * (near ? 1 : 0);
    if (style === 2) thick += 0.0021 * bell(az / 0.75) * bell((el - 0.9) / 0.32);
    if (style === 1) thick += 0.0006 * bell((Math.abs(az) - 1.5) / 0.6) * smooth(0.3, 0.8, t);
    if (part !== undefined && el > 0.45) {
      thick -= 0.0011 * bell((p.z - part * 0.007) / 0.00075) * smooth(-0.002, 0.003, p.x);
    }
    const edge = t > 0.999 ? 0.08 : 1;
    const n = p.clone().sub(HEAD).normalize();
    return p.addScaledVector(n, Math.max(0.0001, thick) * edge);
  };
  const strands = near ? 20 : 8;
  const down = near ? [0, 0.17, 0.38, 0.6, 0.82, 0.96, 1] : [0, 0.5, 1];
  out.push(
    skin({
      rows: down.length,
      cols: strands,
      inside: HEAD,
      at: (r, c) => locks((c / strands) * Math.PI * 2 - Math.PI, down[r]!),
      colour: () => hair,
    }),
  );

  if (near) {
    const paint = (
      outline: readonly (readonly [number, number])[],
      colour: string,
      lift = 0.00015,
    ): void => {
      out.push(dab(face, outline, colour, HEAD, lift));
    };
    for (const s of [-1, 1]) {
      const at = (a: number, e: number): [number, number] => [s * a, e];
      paint(
        [at(0.2, 0.04), at(0.34, 0.15), at(0.52, 0.14), at(0.62, 0.06), at(0.42, -0.03)],
        '#e4d9c6',
      );
      paint(
        [at(0.33, 0.05), at(0.37, 0.13), at(0.46, 0.12), at(0.47, 0.02), at(0.39, -0.01)],
        '#241710',
        0.0003,
      );
      // Upper lid, and a brow laid on with one stroke.
      paint([at(0.17, 0.06), at(0.34, 0.17), at(0.66, 0.08), at(0.4, 0.2)], '#5a3526', 0.00045);
      paint(
        [at(0.1, 0.25), at(0.36, 0.38), at(0.7, 0.27), at(0.68, 0.22), at(0.36, 0.28)],
        hair,
        0.0004,
      );
      paint(
        [
          at(0.55, -0.22),
          at(0.66, -0.17),
          at(0.78, -0.19),
          at(0.84, -0.27),
          at(0.74, -0.34),
          at(0.6, -0.31),
        ],
        '#c98470',
        0.0001,
      );
    }
    paint(
      [
        [-0.34, -0.5],
        [-0.12, -0.455],
        [0, -0.47],
        [0.12, -0.455],
        [0.34, -0.5],
        [0, -0.53],
      ],
      '#7c2f2a',
      0.0003,
    );
    paint(
      [
        [-0.24, -0.54],
        [0, -0.545],
        [0.24, -0.54],
        [0.1, -0.62],
        [-0.1, -0.62],
      ],
      '#a85a4c',
      0.0003,
    );
    if (moustache) {
      for (const s of [-1, 1]) {
        paint(
          [
            [0, -0.36],
            [s * 0.22, -0.37],
            [s * 0.48, -0.53],
            [s * 0.22, -0.46],
            [0, -0.44],
          ],
          hair,
          0.0008,
        );
      }
    }
    // The nose: a ridge from between the brows to a round tip.
    const bridge = face(0, 0.18);
    const tip = face(0, -0.22).add(v(0.0018, 0, 0));
    const under = face(0, -0.34);
    for (const s of [-1, 1]) {
      const wing = face(s * 0.27, -0.27).add(v(0.0002, 0, 0));
      out.push(facet(bridge, tip, wing, flesh, HEAD), facet(under, tip, wing, flesh, HEAD));
    }
    // Paint gone from the tip of the nose.
    if (rng() < 0.65) {
      const chip = (a: number, b: number): Vector3 =>
        tip.clone().add(v(0.0002 - 40 * (a * a + b * b), a, b));
      out.push(
        dab(
          chip,
          [
            [-0.0007, -0.0002],
            [-0.0001, -0.0008],
            [0.0007, -0.0001],
            [0.0003, 0.0007],
            [-0.0005, 0.0005],
          ],
          METAL,
          HEAD,
          0.0001,
        ),
      );
    }
  }
  if (!near) {
    // From further off an eye and its brow are one dark stroke.
    for (const s of [-1, 1]) {
      const at = (a: number, e: number): Vector3 => face(s * a, e).add(v(0.0009, 0, 0));
      out.push(facet(at(0.12, 0.1), at(0.6, 0.18), at(0.4, -0.04), '#33201a', HEAD));
    }
  }
  // Ears: a rim with a shadow in it.
  for (const s of [-1, 1]) {
    const root = headAt(s * 1.62, -0.02, jaw);
    const lug = (scale: number, out_: number): [number, number, string][] => [
      [0, 0.0021 * scale, flesh],
      [out_, 0.0017 * scale, flesh],
    ];
    const tipOf = root.clone().add(v(-0.0004, 0.0002, -s * 0.0001 + s * 0.0011));
    out.push(tube(root, tipOf, [...lug(1, 0.8), [1.1, 0.0003, flesh]], near ? 6 : 4));
    if (near) {
      const dip: Surface = (a, b) => tipOf.clone().add(v(a, b, s * 0.00012));
      out.push(
        dab(
          dip,
          [
            [-0.0007, -0.0008],
            [0.0005, -0.0006],
            [0.0007, 0.0007],
            [-0.0005, 0.001],
          ],
          '#8f5740',
          root,
          0,
        ),
      );
    }
  }

  // A few more knocks, anywhere.
  if (near) {
    const chips = Math.floor(rng() * 3);
    for (let i = 0; i < chips; i++) {
      const az = (rng() - 0.5) * 2.4;
      const y = -0.014 + rng() * 0.024;
      const s = 0.0004 + rng() * 0.0005;
      out.push(
        dab(
          torso,
          [
            [az - s * 110, y + s * 0.3],
            [az - s * 20, y - s * 0.4],
            [az + s * 30, y - s * 1.1],
            [az + s * 50, y - s * 0.1],
            [az + s * 130, y + s * 0.2],
            [az - s * 10, y + s * 0.5],
          ],
          METAL,
          v(0, y, 0),
          0.0003,
        ),
      );
    }
  }

  weather(out, tone);
  return out;
}
