/*
 * One cast player, painted by hand. Its own space: the bar's axis at the origin, +x towards the
 * other goal, y up, hanging straight. Every part follows the capsule of the physics.
 */
import {
  BufferGeometry,
  Color,
  Float32BufferAttribute,
  LatheGeometry,
  SphereGeometry,
  TorusGeometry,
  CapsuleGeometry,
  CylinderGeometry,
  Quaternion,
  Vector2,
  Vector3,
} from 'three';
import { PLAYER } from '../../foosball/geometry';
import { createRng } from '../../physics/dmath';

export interface Kit {
  /** One colour, or two for vertical stripes. */
  shirt: readonly string[];
  shorts: string;
  socks: string;
  trim: string;
  /** Trim on the sleeves and the shorts. */
  second: string;
}

export const KITS: readonly [Kit, Kit] = [
  {
    shirt: ['#1c3f94', '#8e1420'],
    shorts: '#131c46',
    socks: '#131c46',
    trim: '#8e1420',
    second: '#1c3f94',
  },
  { shirt: ['#ece8dc'], shorts: '#e6e1d2', socks: '#e9e5d8', trim: '#c9a24a', second: '#16224a' },
];

const SKIN = ['#d9a079', '#c98e66', '#e3b08c', '#b67c55'];
const HAIR = ['#231712', '#4a2a17', '#0f0c0b', '#6b4423', '#8a8078'];

type Colour = (p: Vector3) => string;

/** Unindexed copy with one colour per triangle, so that painted edges are crisp. */
function coat(g: BufferGeometry, colour: Colour): BufferGeometry {
  const flat = g.index ? g.toNonIndexed() : g;
  const pos = flat.getAttribute('position');
  const out = new Float32Array(pos.count * 3);
  const c = new Color();
  const m = new Vector3();
  const p = new Vector3();
  for (let i = 0; i < pos.count; i += 3) {
    m.set(0, 0, 0);
    for (let k = 0; k < 3; k++) m.add(p.fromBufferAttribute(pos, i + k));
    c.set(colour(m.divideScalar(3)));
    for (let k = 0; k < 3; k++) out.set([c.r, c.g, c.b], (i + k) * 3);
  }
  flat.setAttribute('color', new Float32BufferAttribute(out, 3));
  if (flat !== g) g.dispose();
  return flat;
}

function limb(
  a: Vector3,
  b: Vector3,
  radius: number,
  caps: number,
  round: number,
  rings: number,
): BufferGeometry {
  const along = b.clone().sub(a);
  const g = new CapsuleGeometry(radius, along.length(), caps, round, rings);
  g.applyQuaternion(
    new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), along.clone().normalize()),
  );
  return g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
}

const v = (x: number, y: number, z: number): Vector3 => new Vector3(x, y, z);

/** The parts of one figure, each with position, normal and colour, none indexed. */
export function figureParts(team: 0 | 1, seed: number): BufferGeometry[] {
  const rng = createRng(1000 + seed * 7919);
  const kit = KITS[team];
  const skin = SKIN[Math.floor(rng() * SKIN.length)]!;
  const hair = HAIR[Math.floor(rng() * HAIR.length)]!;
  const style = seed % 4;
  const moustache = rng() < 0.3;
  const out: BufferGeometry[] = [];

  for (const part of PLAYER) {
    const a = v(part.f0, -part.d0, -part.y0);
    const b = v(part.f1, -part.d1, -part.y1);
    if (part.name === 'boot') {
      const g = limb(a, b, part.radius, 3, 10, 1);
      // A flat sole.
      const pos = g.getAttribute('position');
      for (let i = 0; i < pos.count; i++) pos.setY(i, Math.max(pos.getY(i), a.y - 0.0066));
      g.computeVertexNormals();
      out.push(
        coat(g, (p) => (p.y < a.y - 0.0054 ? '#6a4a2c' : p.x > 0.009 ? '#3a2519' : '#221610')),
      );
    } else if (part.name === 'leg') {
      // Painted bands, each a piece of its own so that the edges are clean.
      const band = (y0: number, y1: number, colour: string): void => {
        const at = (y: number): Vector3 => a.clone().lerp(b, (y - a.y) / (b.y - a.y));
        const [p, q] = [at(y0), at(y1)];
        const along = p.clone().sub(q);
        const g = new CylinderGeometry(part.radius, part.radius, along.length(), 9, 1, true);
        g.applyQuaternion(
          new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), along.normalize()),
        );
        g.translate((p.x + q.x) / 2, (p.y + q.y) / 2, (p.z + q.z) / 2);
        out.push(coat(g, () => colour));
      };
      band(a.y, -0.0435, kit.shorts);
      band(-0.0435, -0.0505, skin);
      band(-0.0505, -0.0532, kit.trim);
      band(-0.0532, b.y, kit.socks);
    } else if (part.name === 'hips') {
      out.push(coat(limb(a, b, part.radius, 4, 12, 3), () => kit.shorts));
    }
  }

  // Chest and back: as wide as the capsule, a little flatter from front to back.
  const outline = [
    [0.0001, -0.036],
    [0.011, -0.034],
    [0.0144, -0.0295],
    [0.0149, -0.0265],
    [0.0142, -0.016],
    [0.0158, -0.004],
    [0.0175, 0.004],
    [0.0158, 0.0115],
    [0.0123, 0.0148],
    [0.0048, 0.018],
    [0.0001, 0.0185],
  ].map(([r, y]) => new Vector2(r, y));
  const torso = new LatheGeometry(outline, 24);
  torso.scale(0.93, 1, 1);
  const stripes = kit.shirt.length;
  out.push(
    coat(torso, (p) => {
      if (p.y > 0.0148) return kit.trim;
      if (p.y < -0.0295) return kit.shorts;
      if (p.y < -0.0265) return kit.second;
      if (stripes === 1) return p.x > 0 && Math.abs(p.z) < 0.0012 ? kit.trim : kit.shirt[0]!;
      const turn = (Math.atan2(p.z, p.x) / (Math.PI * 2) + 1) * 12;
      return kit.shirt[Math.floor(turn + 0.5) % 2]!;
    }),
  );
  const collar = new TorusGeometry(0.0062, 0.0012, 4, 14)
    .rotateX(Math.PI / 2)
    .translate(0, 0.0174, 0);
  out.push(coat(collar, () => (team === 1 ? kit.second : kit.trim)));

  // Arms held to the sides.
  for (const s of [-1, 1]) {
    const top = v(0, 0.007, s * 0.0138);
    const elbow = v(-0.001, -0.011, s * 0.0157);
    const hand = v(0.003, -0.027, s * 0.0152);
    out.push(
      coat(limb(top, elbow, 0.0042, 2, 7, 2), (p) =>
        p.y < -0.0085 ? kit.second : kit.shirt[stripes === 1 ? 0 : s > 0 ? 1 : 0]!,
      ),
      coat(limb(elbow, hand, 0.0033, 2, 7, 1), () => skin),
    );
  }

  // The head, with the face painted on.
  const head = PLAYER.find((p) => p.name === 'head')!;
  const h = -head.d0;
  const r = head.radius;
  out.push(coat(limb(v(0, 0.016, 0), v(0, 0.024, 0), 0.0052, 1, 8, 1), () => skin));
  out.push(coat(new SphereGeometry(r * 0.965, 22, 16).translate(0, h, 0), () => skin));
  /** A dab of paint lying on the face, `z` across and `y` above the middle of the head. */
  const dab = (
    y: number,
    z: number,
    high: number,
    wide: number,
    colour: string,
    lift = 0,
  ): void => {
    const x = Math.sqrt(Math.max(0, (r * 0.965) ** 2 - y * y - z * z));
    const g = new SphereGeometry(1, 8, 6).scale(0.0007, high, wide);
    g.applyQuaternion(new Quaternion().setFromUnitVectors(v(1, 0, 0), v(x, y, z).normalize()));
    out.push(coat(g.translate(x + lift, h + y, z), () => colour));
  };
  for (const s of [-1, 1]) {
    dab(0.0015, s * 0.0042, 0.0013, 0.0018, '#efe6d8');
    dab(0.0015, s * 0.0041, 0.0009, 0.0008, '#1b1210', 0.0005);
    dab(0.0042, s * 0.0044, 0.0007, 0.0025, hair, 0.0002);
    dab(-0.0026, s * 0.0068, 0.0016, 0.0017, '#c9735c', -0.0003);
  }
  dab(-0.0062 + (rng() - 0.5) * 0.0008, 0, 0.0007, 0.0029, '#8c3a33');
  if (moustache) for (const s of [-1, 1]) dab(-0.0045, s * 0.0019, 0.0009, 0.0026, hair, 0.0003);
  out.push(
    coat(limb(v(0.0133, h + 0.0012, 0), v(0.0148, h - 0.0018, 0), 0.0013, 1, 6, 1), () => skin),
  );
  for (const s of [-1, 1]) {
    out.push(
      coat(
        new SphereGeometry(0.0026, 6, 4).scale(0.8, 1.2, 0.55).translate(0, h, s * r),
        () => skin,
      ),
    );
  }
  // Hair: a cap that comes lower at the back, cut differently on each.
  const cap = new SphereGeometry(r * 1.015, 26, 14, 0, Math.PI * 2, 0, Math.PI * 0.72);
  cap.rotateZ([0.62, 0.5, 0.78, 0.55][style]!).translate(0, h, 0);
  const painted = coat(cap, (p) =>
    style === 1 && Math.abs(p.z - 0.005) < 0.0008 && p.y > h + 0.008 ? skin : hair,
  );
  out.push(painted);
  if (style === 2) {
    out.push(
      coat(
        new SphereGeometry(0.007, 10, 7).scale(1, 0.5, 1.25).translate(0.0052, h + 0.0092, 0),
        () => hair,
      ),
    );
  }

  // Paint knocked off here and there, down to the grey metal.
  const chips: Vector3[] = [];
  const chipped = 5 + Math.floor(rng() * 7);
  for (let i = 0; i < chipped; i++) {
    const g = out[Math.floor(rng() * out.length)]!;
    const pos = g.getAttribute('position');
    chips.push(v(0, 0, 0).fromBufferAttribute(pos, Math.floor(rng() * pos.count)));
  }
  const worn = new Color('#6f6a62');
  const m = v(0, 0, 0);
  const p = v(0, 0, 0);
  const tone = 0.92 + rng() * 0.14;
  for (const g of out) {
    const pos = g.getAttribute('position');
    const col = g.getAttribute('color');
    for (let i = 0; i < pos.count; i += 3) {
      m.set(0, 0, 0);
      for (let k = 0; k < 3; k++) m.add(p.fromBufferAttribute(pos, i + k));
      m.divideScalar(3);
      const hit = chips.some((c) => c.distanceToSquared(m) < 0.0019 ** 2);
      for (let k = i; k < i + 3; k++) {
        if (hit) col.setXYZ(k, worn.r, worn.g, worn.b);
        else col.setXYZ(k, col.getX(k) * tone, col.getY(k) * tone, col.getZ(k) * tone);
      }
    }
  }
  return out;
}
