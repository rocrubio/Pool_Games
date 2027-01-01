/* The still part of the table: cabinet, floor, goals, legs, shelves and the lamp. */
import {
  BufferGeometry,
  Color,
  CylinderGeometry,
  Float32BufferAttribute,
  LatheGeometry,
  SphereGeometry,
  TorusGeometry,
  Vector2,
  Vector3,
} from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { BALL, BARS, GOAL, SWING, TABLE } from '../../foosball/config';
import { floorHeight } from '../../foosball/geometry';
import { createRng } from '../../physics/dmath';
import { CEILING_Y } from '../room/plan';
import { merge, paint } from '../parts/mesh';
import { PLAY_Y } from './layout';

const HL = TABLE.length / 2;
const HW = TABLE.width / 2;
const OL = TABLE.outerLength / 2;
const OW = TABLE.outerWidth / 2;
const WH = TABLE.wallHeight;
export const CABINET_BOTTOM = -0.13;
export const LEG_BOTTOM = -TABLE.playHeight;
/** Lower edge of the lamp above the playing floor. */
export const LAMP_HEIGHT = 1.23;

export const OAK = '#8a5a34';
const DARK_OAK = '#5e3a22';
const IRON = '#2a2624';

type At = readonly [number, number, number];

/** Texture coordinates in metres with the grain along `axis`, on every face. */
export function grainUv(g: BufferGeometry, axis: 0 | 1 | 2, shift = 0): BufferGeometry {
  const pos = g.getAttribute('position');
  const nor = g.getAttribute('normal');
  const uv: number[] = [];
  for (let i = 0; i < pos.count; i++) {
    const p = [pos.getX(i), pos.getY(i), pos.getZ(i)];
    const n = [nor.getX(i), nor.getY(i), nor.getZ(i)].map(Math.abs);
    const [a, b] = [0, 1, 2].filter((k) => k !== axis) as [number, number];
    const across = n[a]! > n[b]! ? b : a;
    uv.push(p[axis]! * 1.2 + shift, p[across]! * 2.4 + shift * 3.1);
  }
  g.setAttribute('uv', new Float32BufferAttribute(uv, 2));
  return g;
}

/** A bevelled piece of worn wood from one corner to the other. */
function timber(from: At, to: At, axis: 0 | 1 | 2, colour = OAK, bevel = 0.008): BufferGeometry {
  const size = [0, 1, 2].map((i) => Math.abs(to[i]! - from[i]!)) as [number, number, number];
  const r = Math.min(bevel, ...size.map((s) => s * 0.45));
  const g = new RoundedBoxGeometry(size[0], size[1], size[2], 2, r);
  g.translate((from[0] + to[0]) / 2, (from[1] + to[1]) / 2, (from[2] + to[2]) / 2);
  grainUv(g, axis, from[0] * 1.7 + from[2] * 0.9 + from[1]);
  // Edges that hands and sleeves have rubbed pale.
  const half = size.map((s) => s / 2);
  const mid = [0, 1, 2].map((i) => (from[i]! + to[i]!) / 2);
  return paint(g, colour, (p) => {
    const q = [p.x, p.y, p.z];
    const edge = q.filter((w, i) => Math.abs(w - mid[i]!) > half[i]! - r * 0.8).length;
    return edge >= 2 && p.y > -0.02 ? 1.5 : 1;
  });
}

const iron = (g: BufferGeometry, colour = IRON): BufferGeometry => paint(g, colour);

const box = (size: At, at: At, colour = IRON): BufferGeometry =>
  iron(new RoundedBoxGeometry(...size, 1, Math.min(...size) * 0.3).translate(...at), colour);

const rivet = (at: At): BufferGeometry =>
  iron(new SphereGeometry(0.006, 6, 4).translate(...at), '#6c6258');

function cabinet(wood: BufferGeometry[], metal: BufferGeometry[]): void {
  const B = CABINET_BOTTOM;
  const G = GOAL.width / 2;
  const back = HL + GOAL.depth;
  for (const s of [-1, 1]) {
    // Long walls with their capping rail.
    wood.push(
      timber([-OL, B, s * HW], [OL, WH - 0.018, s * OW], 0),
      timber([-OL - 0.006, WH - 0.018, s * HW], [OL + 0.006, WH, s * (OW + 0.008)], 0, DARK_OAK),
    );
    // A darker skirt.
    wood.push(
      timber(
        [-OL - 0.008, B - 0.012, s * (OW - 0.03)],
        [OL + 0.008, B + 0.022, s * (OW + 0.008)],
        0,
        DARK_OAK,
      ),
    );
    // End walls round the goal.
    for (const z of [-1, 1]) {
      wood.push(timber([s * HL, B, z * G], [s * OL, WH - 0.018, z * HW], 2));
    }
    wood.push(
      timber([s * HL, GOAL.height + 0.008, -G], [s * OL, WH - 0.018, G], 2),
      timber([s * HL, WH - 0.018, -HW], [s * (OL + 0.006), WH, HW], 2, DARK_OAK),
      timber([s * back, B, -G], [s * OL, GOAL.height + 0.008, G], 2),
      timber([s * HL, B, -G], [s * back, -GOAL.drop - 0.004, G], 2, DARK_OAK, 0.002),
    );
    // Inside the box: dark, with a padded back.
    metal.push(
      box(
        [GOAL.depth, 0.004, GOAL.width],
        [s * (HL + GOAL.depth / 2), -GOAL.drop - 0.002, 0],
        '#0c0a09',
      ),
      box(
        [0.004, GOAL.height + GOAL.drop, GOAL.width],
        [s * (back - 0.001), (GOAL.height - GOAL.drop) / 2, 0],
        '#15100d',
      ),
      box(
        [GOAL.depth, 0.006, GOAL.width],
        [s * (HL + GOAL.depth / 2), GOAL.height + 0.006, 0],
        '#15100d',
      ),
    );
    for (const z of [-1, 1]) {
      metal.push(
        box(
          [GOAL.depth, GOAL.height + GOAL.drop, 0.003],
          [s * (HL + GOAL.depth / 2), (GOAL.height - GOAL.drop) / 2, z * (G - 0.0015)],
          '#120e0c',
        ),
      );
      // Posts where the physics has them.
      const post = new CylinderGeometry(GOAL.postRadius, GOAL.postRadius, GOAL.height, 10);
      metal.push(
        iron(post.translate(s * HL, GOAL.height / 2, z * (G + GOAL.postRadius)), '#8d857a'),
      );
    }
    const bar = new CylinderGeometry(0.004, 0.004, GOAL.width + 4 * GOAL.postRadius, 10);
    metal.push(iron(bar.rotateX(Math.PI / 2).translate(s * HL, GOAL.height + 0.004, 0), '#8d857a'));
    // Iron round the mouth.
    metal.push(box([0.004, 0.012, GOAL.width + 0.05], [s * (HL - 0.0012), GOAL.height + 0.016, 0]));
    for (const z of [-1, 1]) {
      metal.push(
        box(
          [0.004, GOAL.height + 0.016, 0.012],
          [s * (HL - 0.0012), GOAL.height / 2 + 0.008, z * (G + 0.019)],
        ),
      );
      for (const y of [0.012, 0.045, GOAL.height + 0.016]) {
        metal.push(rivet([s * (HL - 0.003), y, z * (G + 0.019)]));
      }
    }
  }
  // Corner straps with rivets.
  for (const x of [-1, 1])
    for (const z of [-1, 1]) {
      metal.push(
        box([0.07, 0.24, 0.004], [x * (OL - 0.032), 0.01, z * (OW + 0.002)]),
        box([0.004, 0.24, 0.07], [x * (OL + 0.002), 0.01, z * (OW - 0.032)]),
        box([0.09, 0.004, 0.05], [x * (OL - 0.04), WH + 0.0015, z * (OW - 0.022)]),
      );
      for (const y of [-0.08, 0.01, 0.1]) {
        metal.push(
          rivet([x * (OL - 0.035), y, z * (OW + 0.004)]),
          rivet([x * (OL + 0.004), y, z * (OW - 0.035)]),
        );
      }
    }
}

/** The collars the rods run through, on both faces of both long walls. */
function bushings(metal: BufferGeometry[]): void {
  for (const b of BARS) {
    for (const s of [-1, 1]) {
      for (const z of [HW, OW]) {
        const plate = new CylinderGeometry(0.021, 0.021, 0.005, 16).rotateX(Math.PI / 2);
        metal.push(iron(plate.translate(b.x, SWING.axisHeight, s * z), '#423b35'));
        const lip = new TorusGeometry(0.011, 0.0035, 5, 12);
        metal.push(
          iron(
            lip.translate(b.x, SWING.axisHeight, s * (z + (z === OW ? 0.004 : -0.004))),
            '#7b7064',
          ),
        );
      }
    }
  }
}

/** The hole in the side wall that the ball comes in through, at the middle line. */
function sideHole(metal: BufferGeometry[]): void {
  const y = BALL.radius + 0.002;
  // Only one wall has it: the one at side 0.
  for (const z of [HW - 0.0005, OW + 0.001]) {
    const dark = new CylinderGeometry(0.021, 0.021, 0.002, 20).rotateX(Math.PI / 2);
    metal.push(iron(dark.translate(0, y, z), '#050404'));
    metal.push(iron(new TorusGeometry(0.022, 0.0038, 6, 20).translate(0, y, z), '#b08a48'));
  }
}

function legs(wood: BufferGeometry[], metal: BufferGeometry[]): void {
  const top = CABINET_BOTTOM;
  for (const x of [-1, 1])
    for (const z of [-1, 1]) {
      const [cx, cz] = [x * (OL - 0.09), z * (OW - 0.08)];
      const leg = timber(
        [cx - 0.048, LEG_BOTTOM + 0.012, cz - 0.048],
        [cx + 0.048, top, cz + 0.048],
        1,
        OAK,
        0.014,
      );
      // Thinner towards the floor.
      const pos = leg.getAttribute('position');
      for (let i = 0; i < pos.count; i++) {
        const k = 0.76 + 0.24 * ((pos.getY(i) - LEG_BOTTOM) / (top - LEG_BOTTOM));
        pos.setX(i, cx + (pos.getX(i) - cx) * k);
        pos.setZ(i, cz + (pos.getZ(i) - cz) * k);
      }
      wood.push(leg);
      metal.push(
        box([0.09, 0.014, 0.09], [cx, LEG_BOTTOM + 0.007, cz]),
        box([0.102, 0.03, 0.102], [cx, top - 0.03, cz]),
        rivet([cx + x * 0.053, top - 0.03, cz]),
        rivet([cx, top - 0.03, cz + z * 0.053]),
      );
    }
  const y = -0.68;
  for (const z of [-1, 1]) {
    wood.push(
      timber(
        [-OL + 0.11, y - 0.024, z * (OW - 0.1)],
        [OL - 0.11, y + 0.024, z * (OW - 0.06)],
        0,
        DARK_OAK,
      ),
    );
  }
  wood.push(timber([-0.022, y - 0.02, -OW + 0.09], [0.022, y + 0.02, OW - 0.09], 2, DARK_OAK));
}

/** A small shelf for glasses at each end. */
function shelves(wood: BufferGeometry[], metal: BufferGeometry[]): void {
  for (const s of [-1, 1]) {
    wood.push(timber([s * OL, -0.012, -0.2], [s * (OL + 0.105), 0.008, 0.2], 2, DARK_OAK, 0.005));
    for (const z of [-0.15, 0.15]) {
      metal.push(box([0.09, 0.005, 0.014], [s * (OL + 0.045), -0.015, z]));
      const strut = box([0.115, 0.006, 0.012], [0, 0, 0]);
      strut.rotateZ(s * 0.72).translate(s * (OL + 0.042), -0.052, z);
      metal.push(strut);
    }
    for (const z of [-0.09, 0.09]) {
      const ring = new TorusGeometry(0.038, 0.0028, 6, 28).rotateX(Math.PI / 2);
      metal.push(iron(ring.translate(s * (OL + 0.055), 0.01, z), '#b08a48'));
    }
  }
}

/** Where the beads of the counters run: a wire over each end wall. */
export const COUNTER = { x: HL + 0.075, y: WH + 0.028, half: 0.27, games: 0.036 } as const;

function counters(metal: BufferGeometry[]): void {
  for (const s of [-1, 1]) {
    for (const [dx, y, half] of [
      [0, COUNTER.y, COUNTER.half],
      [COUNTER.games, COUNTER.y - 0.006, 0.09],
    ] as const) {
      const x = s * (COUNTER.x + dx);
      const wire = new CylinderGeometry(0.0028, 0.0028, half * 2, 8).rotateX(Math.PI / 2);
      metal.push(iron(wire.translate(x, y, 0), '#b9b2a6'));
      for (const z of [-half, half]) {
        metal.push(
          box([0.016, y - WH + 0.008, 0.012], [x, (y + WH) / 2, z]),
          iron(new SphereGeometry(0.008, 10, 7).translate(x, y + 0.004, z), '#b08a48'),
        );
      }
    }
  }
}

/** The floor the ball runs on, exactly as high as the physics has it. */
export function floorGeometry(): BufferGeometry {
  const axis = (half: number, step: number, fine: readonly number[]): number[] => {
    const all = new Set<number>([-half, half, ...fine.filter((v) => Math.abs(v) < half)]);
    for (let v = -half; v < half; v += step) all.add(v);
    for (let v = 0; v < TABLE.cornerRadius; v += 0.01) all.add(half - v).add(v - half);
    return [...all].sort((a, b) => a - b).filter((v, i, l) => i === 0 || v - l[i - 1]! > 1e-4);
  };
  const gap = BARS[1]!.x - BARS[0]!.x;
  const crowns: number[] = [];
  for (let k = -4; k <= 4; k++)
    for (let i = -3; i <= 3; i++) crowns.push(k * gap + (i / 3) * TABLE.crownHalfWidth);
  const xs = axis(HL, 0.04, crowns);
  const ys = axis(HW, 0.035, []);
  const pos: number[] = [];
  const uv: number[] = [];
  const index: number[] = [];
  for (const y of ys)
    for (const x of xs) {
      pos.push(x, floorHeight(x, y), -y);
      uv.push((x + HL) / TABLE.length, (y + HW) / TABLE.width);
    }
  for (let j = 1; j < ys.length; j++)
    for (let i = 1; i < xs.length; i++) {
      const a = (j - 1) * xs.length + i - 1;
      const c = a + xs.length;
      index.push(a, a + 1, c, a + 1, c + 1, c);
    }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new Float32BufferAttribute(uv, 2));
  g.setIndex(index);
  g.computeVertexNormals();
  return paint(g, '#ffffff');
}

export function tableGeometry(): { wood: BufferGeometry; iron: BufferGeometry } {
  const wood: BufferGeometry[] = [];
  const metal: BufferGeometry[] = [];
  cabinet(wood, metal);
  bushings(metal);
  sideHole(metal);
  legs(wood, metal);
  shelves(wood, metal);
  counters(metal);
  return { wood: merge(wood), iron: merge(metal) };
}

const lathe = (outline: readonly (readonly [number, number])[], sides = 36): BufferGeometry =>
  new LatheGeometry(
    outline.map(([r, y]) => new Vector2(r, y)),
    sides,
  );

/** A green enamel lamp like those over the other tables: outside, and what glows inside. */
export function lampGeometry(): { shade: BufferGeometry; glow: BufferGeometry } {
  const y = LAMP_HEIGHT;
  const top = CEILING_Y - PLAY_Y;
  const shade = [
    paint(
      lathe([
        [0.25, 0],
        [0.245, 0.012],
        [0.17, 0.1],
        [0.09, 0.165],
        [0.055, 0.19],
        [0.045, 0.23],
        [0.02, 0.25],
        [0, 0.254],
      ]).translate(0, y, 0),
      '#1d5a41',
    ),
    paint(new TorusGeometry(0.25, 0.006, 6, 40).rotateX(Math.PI / 2).translate(0, y, 0), '#b8893f'),
    paint(
      new CylinderGeometry(0.004, 0.004, top - y - 0.25, 6).translate(0, (top + y + 0.25) / 2, 0),
      '#1a1210',
    ),
    paint(new CylinderGeometry(0.045, 0.045, 0.025, 20).translate(0, top - 0.013, 0), '#b8893f'),
  ];
  const warm = new Color('#ffd9a0');
  const inside = lathe([
    [0.03, 0.175],
    [0.095, 0.155],
    [0.17, 0.092],
    [0.243, 0.004],
  ]);
  const glow = [
    paint(inside.translate(0, y, 0), warm, (p: Vector3) => 0.6 + 2.5 * Math.max(0, p.y - y)),
    paint(new SphereGeometry(0.042, 16, 12).translate(0, y + 0.08, 0), '#fff4dc'),
  ];
  return { shade: merge(shade), glow: merge(glow) };
}

/** A ball of pale cork, mottled and scuffed so that it is seen to turn. */
export function ballGeometry(): BufferGeometry {
  const g = new SphereGeometry(BALL.radius, 32, 22);
  const rng = createRng(12);
  const spots = Array.from({ length: 26 }, () => ({
    at: new Vector3(rng() - 0.5, rng() - 0.5, rng() - 0.5).normalize().multiplyScalar(BALL.radius),
    r: 0.0025 + rng() * 0.004,
    k: 0.5 + rng() * 0.35,
  }));
  return paint(g, '#f1e8d2', (p) => {
    let k = 1;
    for (const s of spots) if (p.distanceTo(s.at) < s.r) k = Math.min(k, s.k);
    return k;
  });
}
