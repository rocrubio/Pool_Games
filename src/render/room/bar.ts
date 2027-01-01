import { CylinderGeometry, BoxGeometry, Color, LatheGeometry, PlaneGeometry, Vector2 } from 'three';
import { createRng } from '../../physics/dmath';
import type { Batch, Look } from './batch';
import { BAR, BAR_STOOLS, LOW_TABLES, ROOM } from './plan';
import { TILE } from './paint';
import type { Print, Region } from './prints';
import { BRASS, DARK, IRON, WALNUT } from './shell';

const STONE: Look = { colour: '#4a3b38', gloss: 0.6 };
/** An old cash register, its face to the bar. */
function addTill(b: Batch, x: number): void {
  const body: Look = { ...BRASS, colour: '#8a6234', gloss: 0.5 };
  b.box('wood', [0.4, 0.09, 0.32], WALNUT, x, 0.045, -0.06);
  b.box('plain', [0.36, 0.1, 0.28], body, x, 0.14, -0.06);
  b.box('plain', [0.38, 0.012, 0.3], BRASS, x, 0.096, -0.06);
  const round = new CylinderGeometry(0.1, 0.1, 0.34, 20, 1, false, 0, Math.PI);
  b.add('plain', round.rotateZ(Math.PI / 2), body, x, 0.19, -0.11);
  b.box('plain', [0.24, 0.07, 0.05], DARK, x, 0.315, -0.11);
  b.box('plain', [0.2, 0.045, 0.054], { colour: '#ffb347', emit: 0.3 }, x, 0.315, -0.11);
  for (let i = 0; i < 12; i++) {
    const [col, row] = [i % 4, Math.floor(i / 4)];
    const key: Look = { colour: row === 2 ? '#7a1d20' : '#efe2c4', gloss: 0.5 };
    b.rod(
      'plain',
      [0.011, 0.011],
      0.012,
      key,
      x - 0.11 + col * 0.073,
      0.196,
      0.06 - row * 0.034,
      undefined,
      10,
    );
  }
}

export const LEATHER: Look = {
  colour: '#2c5a55',
  gloss: 0.42,
  wrap: 0.3,
};
const GLOW: Look = { colour: '#ffb45c', emit: 2.2 };

type Outline = readonly (readonly [number, number])[];
const BOTTLES: readonly Outline[] = [
  // Slim with a long neck.
  [
    [0, 0],
    [0.034, 0],
    [0.037, 0.01],
    [0.037, 0.05],
    [0.037, 0.15],
    [0.036, 0.18],
    [0.024, 0.215],
    [0.013, 0.24],
    [0.012, 0.3],
    [0.015, 0.302],
    [0.015, 0.32],
    [0, 0.32],
  ],
  // Square-shouldered.
  [
    [0, 0],
    [0.042, 0],
    [0.045, 0.008],
    [0.045, 0.05],
    [0.045, 0.14],
    [0.044, 0.175],
    [0.03, 0.19],
    [0.014, 0.198],
    [0.014, 0.235],
    [0.019, 0.237],
    [0.019, 0.262],
    [0, 0.262],
  ],
  // Round flask.
  [
    [0, 0],
    [0.036, 0],
    [0.052, 0.03],
    [0.057, 0.07],
    [0.055, 0.115],
    [0.036, 0.155],
    [0.017, 0.175],
    [0.013, 0.22],
    [0.02, 0.222],
    [0.018, 0.255],
    [0, 0.262],
  ],
  // Tall cone.
  [
    [0, 0],
    [0.044, 0],
    [0.046, 0.01],
    [0.042, 0.06],
    [0.035, 0.15],
    [0.027, 0.22],
    [0.017, 0.27],
    [0.013, 0.31],
    [0.017, 0.312],
    [0.016, 0.335],
    [0, 0.335],
  ],
  // Short and stout.
  [
    [0, 0],
    [0.05, 0],
    [0.053, 0.01],
    [0.053, 0.04],
    [0.053, 0.1],
    [0.046, 0.13],
    [0.02, 0.15],
    [0.018, 0.175],
    [0.025, 0.177],
    [0.025, 0.2],
    [0, 0.202],
  ],
];
const GLASS = [
  '#b4591a',
  '#c98324',
  '#2c7a42',
  '#9c221c',
  '#d9b25c',
  '#2a6d8c',
  '#e0d2b4',
  '#5c2a12',
  '#8a2f58',
  '#d06a28',
];
const CAPS = ['#1b1210', '#c9974e', '#a3202a', '#e9dcc0'];

function addBottles(b: Batch): void {
  const rng = createRng(88);
  const label = new Color();
  for (const [row, h] of [1.12, 1.55, 1.98].entries()) {
    let x = -BAR.width / 2 + 0.16;
    while (x < BAR.width / 2 - 0.12) {
      // Gaps at the uprights and here and there.
      const upright = Math.abs(((x + BAR.width / 2) % (BAR.width / 3)) - 0.0) < 0.09;
      if (upright || rng() < 0.06) {
        x += 0.1;
        continue;
      }
      const shape = BOTTLES[Math.floor(rng() * BOTTLES.length)]!;
      const size = 0.92 + rng() * 0.2;
      const tall = shape[shape.length - 1]![1];
      const cap = CAPS[Math.floor(rng() * CAPS.length)]!;
      const paper = ['#efe0bd', '#1d1512', '#d9b25c', '#8c1a20'][Math.floor(rng() * 4)]!;
      const [low, high] = [shape[3]![1], shape[4]![1]];
      const labelled = rng() < 0.75;
      const run = 1 + Math.floor(rng() * 3);
      const tint = GLASS[Math.floor(rng() * GLASS.length)]!;
      for (let k = 0; k < run && x < BAR.width / 2 - 0.12; k++) {
        const g = new LatheGeometry(
          shape.map(([r, y]) => new Vector2(r * size, y * size)),
          // Only the side towards the room.
          6,
          -0.6 * Math.PI,
          1.2 * Math.PI,
        );
        b.add(
          'glass',
          g,
          {
            colour: tint,
            gloss: 1,
            // Light from the strip behind: strongest low down in the glass.
            emit: 1,
            paint: (_x, y, _z, c) => {
              const t = y / size;
              if (t > tall - 0.035) c.set(cap).multiplyScalar(0.32);
              else if (labelled && t >= low - 1e-4 && t <= high + 1e-4) {
                c.lerp(label.set(paper).multiplyScalar(0.62), 0.8).multiplyScalar(0.8);
              } else c.multiplyScalar(1.35 - (1.1 * t) / tall);
              c.multiplyScalar(0.66 + row * 0.05);
            },
          },
          x,
          h,
          0.2 + (rng() - 0.5) * 0.05,
        );
        x += shape[4]![0] * size * 2 + 0.018 + rng() * 0.03;
      }
      x += rng() * 0.035;
    }
  }
}

function addStool(b: Batch, x: number, z: number, turn = 0): void {
  b.at(x, z, turn);
  b.lathe(
    'plain',
    [
      [0, 0],
      [0.2, 0],
      [0.215, 0.012],
      [0.2, 0.024],
      [0.05, 0.04],
      [0.026, 0.07],
    ],
    BRASS,
    0,
    0,
    0,
    24,
  );
  b.rod('plain', [0.024, 0.024], 0.66, { ...BRASS, colour: '#8f7a66' }, 0, 0.37, 0);
  b.ring('plain', 0.15, 0.01, BRASS, 0, 0.27, 0, [Math.PI / 2, 0, 0]);
  for (const a of [0, 2.1, 4.2]) {
    b.rod(
      'plain',
      [0.007, 0.007],
      0.15,
      BRASS,
      Math.sin(a) * 0.075,
      0.27,
      Math.cos(a) * 0.075,
      [Math.PI / 2, a, 0],
      6,
    );
  }
  b.lathe(
    'plain',
    [
      [0.19, 0],
      [0.2, 0.012],
      [0.2, 0.03],
    ],
    BRASS,
    0,
    0.695,
    0,
    24,
  );
  b.lathe(
    'plain',
    [
      [0.198, 0],
      [0.212, 0.03],
      [0.205, 0.062],
      [0.17, 0.082],
      [0.09, 0.09],
      [0.02, 0.083],
      [0, 0.076],
    ],
    LEATHER,
    0,
    0.72,
    0,
    24,
  );
}

/** A glass with something in it, or upside down when it hangs. */
export function addDrink(
  b: Batch,
  x: number,
  h: number,
  z: number,
  kind: 'pint' | 'short' | 'wine',
): void {
  if (kind === 'pint') {
    b.lathe(
      'glass',
      [
        [0, 0],
        [0.028, 0],
        [0.034, 0.1],
        [0.036, 0.125],
      ],
      { colour: '#c8791e', gloss: 0.9, emit: 0.42 },
      x,
      h,
      z,
      12,
    );
    b.lathe(
      'plain',
      [
        [0.036, 0],
        [0.037, 0.016],
        [0.03, 0.02],
        [0, 0.02],
      ],
      { colour: '#f3e6cc', wrap: 0.8 },
      x,
      h + 0.125,
      z,
      12,
    );
  } else if (kind === 'short') {
    b.lathe(
      'glass',
      [
        [0, 0],
        [0.032, 0],
        [0.035, 0.045],
      ],
      { colour: '#b4591a', gloss: 0.9, emit: 0.4 },
      x,
      h,
      z,
      12,
    );
    b.lathe(
      'glass',
      [
        [0.035, 0],
        [0.037, 0.045],
      ],
      { colour: '#ffe2c0', emit: 0.12 },
      x,
      h + 0.045,
      z,
      12,
    );
  } else {
    b.lathe(
      'glass',
      [
        [0.032, 0],
        [0.004, 0.006],
        [0.004, 0.075],
        [0.026, 0.095],
        [0.036, 0.125],
        [0.034, 0.17],
      ],
      { colour: '#8c1a20', gloss: 0.9, emit: 0.22 },
      x,
      h,
      z,
      12,
    );
  }
}

export function addBar(b: Batch, at: Record<Print, Region>): void {
  const W = BAR.width;
  const mid = (BAR.front - 0.62 + BAR.front) / 2;
  // The counter: panelled front, brass rail, light under the edge, stone on top.
  b.at(BAR.x, mid);
  b.box('wood', [W, 1.04, 0.5], WALNUT, 0, 0.52, 0);
  b.box('wood', [W, 0.16, 0.56], DARK, 0, 0.08, 0);
  b.box('wood', [W + 0.02, 0.09, 0.56], DARK, 0, 0.99, 0);
  b.box('plain', [W + 0.16, 0.05, 0.74], STONE, 0, 1.065, 0.02);
  const n = 8;
  // Glazed tiles between walnut posts.
  const tiles = new PlaneGeometry(W, 0.78, 40, 6);
  const uv = tiles.getAttribute('uv');
  for (let i = 0; i < uv.count; i++)
    uv.setXY(i, (uv.getX(i) * W) / TILE.w, (uv.getY(i) * 0.78) / TILE.h);
  b.add('tiles', tiles, { colour: '#ffffff', gloss: 0.82 }, 0, 0.55, 0.262);
  for (let i = 0; i <= n; i += 2) {
    const x = (i - n / 2) * (W / n);
    b.box('wood', [0.09, 0.84, 0.06], DARK, x, 0.55, 0.265);
    b.ball('plain', 0.02, BRASS, x, 0.86, 0.3);
  }
  b.rod('plain', [0.008, 0.008], W, BRASS, 0, 0.945, 0.28, [0, 0, Math.PI / 2], 8);
  b.box('plain', [W, 0.014, 0.014], GLOW, 0, 1.03, 0.33);
  b.rod('plain', [0.024, 0.024], W - 0.1, BRASS, 0, 0.19, 0.42, [0, 0, Math.PI / 2]);
  for (let i = -3; i <= 3; i++) {
    b.rod('plain', [0.012, 0.012], 0.17, BRASS, i * 0.88, 0.19, 0.34, [Math.PI / 2, 0, 0], 8);
  }

  // On the counter: taps, mats, glasses, lamp and till.
  b.at(BAR.x, mid, 0, 1.09);
  const tower = 0.25;
  b.rod('plain', [0.035, 0.03], 0.26, BRASS, tower - 0.28, 0.13, -0.06);
  b.rod('plain', [0.035, 0.03], 0.26, BRASS, tower + 0.28, 0.13, -0.06);
  b.rod('plain', [0.036, 0.036], 0.72, BRASS, tower, 0.27, -0.06, [0, 0, Math.PI / 2]);
  for (const [i, c] of ['#8c1a20', '#e9dcc0', '#1d4a35', '#c9974e'].entries()) {
    const x = tower - 0.25 + i * 0.167;
    b.tube(
      'plain',
      [
        [x, 0.27, -0.02],
        [x, 0.265, 0.05],
        [x, 0.2, 0.075],
      ],
      0.009,
      BRASS,
      8,
    );
    b.lathe(
      'plain',
      [
        [0.008, 0],
        [0.014, 0.03],
        [0.02, 0.1],
        [0.017, 0.14],
        [0, 0.15],
      ],
      { colour: c, gloss: 0.6 },
      x,
      0.3,
      -0.05,
      10,
    );
  }
  b.box('plain', [0.8, 0.012, 0.16], { ...BRASS, colour: '#6d6259' }, tower, 0.006, 0.08);
  addDrink(b, -1.55, 0, 0.14, 'pint');
  addDrink(b, -1.0, 0, 0.17, 'short');
  addDrink(b, 1.35, 0, 0.12, 'wine');
  addDrink(b, 1.52, 0, 0.18, 'pint');
  addDrink(b, 2.5, 0, 0.1, 'short');
  for (const x of [-2.1, 1.95]) {
    b.lathe(
      'plain',
      [
        [0, 0],
        [0.05, 0],
        [0.066, 0.03],
        [0.062, 0.03],
        [0.05, 0.012],
        [0, 0.01],
      ],
      { colour: '#5d2c1b', gloss: 0.4 },
      x,
      0,
      0.1,
    );
    b.ball('plain', 0.045, { colour: '#b07a34', wrap: 0.6 }, x, 0.018, 0.1, 0.5);
  }
  // Little shaded lamp.
  const lamp = 2.3;
  b.lathe(
    'plain',
    [
      [0, 0],
      [0.065, 0],
      [0.06, 0.015],
      [0.014, 0.03],
      [0.012, 0.2],
    ],
    BRASS,
    lamp,
    0,
    -0.06,
  );
  b.lathe(
    'plain',
    [
      [0.12, 0],
      [0.065, 0.14],
    ],
    { colour: '#ffb866', emit: 1.35, paint: (_x, y, _z, c) => c.multiplyScalar(1.15 - y * 3) },
    lamp,
    0.2,
    -0.06,
  );
  b.rod('plain', [0.06, 0.06], 0.004, { colour: '#ffd9a0', emit: 2 }, lamp, 0.336, -0.06);
  addTill(b, -1.75);

  // Back bar: cupboards, mirror, three lit shelves, uprights and a cornice.
  b.at(BAR.x, ROOM.north);
  b.box('wood', [W, 0.92, 0.42], DARK, 0, 0.46, 0.21);
  b.box('plain', [W + 0.06, 0.04, 0.46], STONE, 0, 0.94, 0.23);
  b.box(
    'plain',
    [W, 1.34, 0.02],
    { colour: '#5b3a22', emit: 0.16, gloss: 0.9, metal: 0.6 },
    0,
    1.68,
    0.02,
  );
  for (const h of [1.1, 1.53, 1.96]) {
    b.box('plain', [W, 0.022, 0.26], { colour: '#8a7a66', gloss: 0.7 }, 0, h, 0.17);
    b.box('plain', [W - 0.04, 0.012, 0.012], { colour: '#ffc476', emit: 2.6 }, 0, h - 0.004, 0.306);
    b.card(
      'glow',
      W,
      0.42,
      {
        colour: '#ff9b45',
        emit: 0.17,
        paint: (_x, y, _z, c) => c.multiplyScalar(Math.max(0, 0.5 - y / 0.42) ** 1.6),
      },
      0,
      h + 0.23,
      0.045,
    );
  }
  for (let i = 0; i <= 3; i++) {
    b.box('wood', [0.09, 1.42, 0.3], WALNUT, (i / 3 - 0.5) * W, 1.67, 0.15);
  }
  // Tiled wall from end to end of the bar, up to the ceiling.
  const high = new PlaneGeometry(W + 0.3, 2.94, 30, 14);
  const at2 = high.getAttribute('uv');
  for (let i = 0; i < at2.count; i++)
    at2.setXY(i, (at2.getX(i) * (W + 0.3)) / TILE.w, (at2.getY(i) * 2.94) / TILE.h);
  b.add('tiles', high, { colour: '#ffffff', gloss: 0.8 }, 0, 1.5, 0.012);
  b.box('wood', [W + 0.2, 0.1, 0.36], WALNUT, 0, 2.4, 0.18);
  b.box('wood', [W + 0.1, 0.05, 0.32], DARK, 0, 2.33, 0.16);
  addBottles(b);
  // Name over the shelves, lit from inside.
  b.box('wood', [2.3, 0.46, 0.08], DARK, 0, 2.7, 0.3);
  b.card(
    'prints',
    2.2,
    0.366,
    { colour: '#ffffff', emit: 1.05, region: at.barSign },
    0,
    2.7,
    0.345,
  );

  // Glasses hanging over the counter from a brass rack.
  b.at(BAR.x - 0.2, mid - 0.05, 0, 2.02);
  for (const z of [-0.12, 0.12])
    b.rod('plain', [0.011, 0.011], 2.6, BRASS, 0, 0.26, z, [0, 0, Math.PI / 2], 8);
  for (const x of [-1.25, 1.25]) {
    for (const z of [-0.12, 0.12])
      b.rod('plain', [0.008, 0.008], 0.86, BRASS, x, 0.68, z, undefined, 6);
  }
  for (let i = 0; i < 17; i++) {
    for (const z of [-0.12, 0.12]) {
      b.lathe(
        'glow',
        [
          [0.034, 0.24],
          [0.004, 0.234],
          [0.004, 0.16],
          [0.03, 0.135],
          [0.038, 0.1],
          [0.033, 0.045],
        ],
        { colour: '#ffcf9a', emit: 0.085 },
        -1.2 + i * 0.15,
        0,
        z,
        10,
      );
    }
  }
  // Menu board and clock at the ends.
  b.at(BAR.x + W / 2 + 0.42, ROOM.north);
  b.box('wood', [0.5, 0.64, 0.03], DARK, 0, 1.62, 0.02);
  b.card('prints', 0.44, 0.58, { colour: '#fff', emit: 0.42, region: at.menu }, 0, 1.62, 0.04);

  for (const s of BAR_STOOLS) addStool(b, s.x, s.z);
}

/** Leather bench with buttoned back, and the tables in front of it. */
export function addBanquette(b: Batch, z: number, length: number, dressed: boolean): void {
  b.at(ROOM.east, z, -Math.PI / 2);
  b.box('wood', [length, 0.3, 0.52], DARK, 0, 0.15, 0.3);
  b.box('plain', [length - 0.1, 0.02, 0.01], { ...BRASS }, 0, 0.27, 0.565);
  // Seat: one long roll with seams.
  const seat = new BoxGeometry(length, 0.17, 0.58, Math.round(length * 14), 4, 6);
  puff(seat, length, 0.085, 0.29, 0.5);
  b.add(
    'plain',
    seat,
    {
      ...LEATHER,
      paint: (x, y, _z, c) => {
        const u = Math.abs((((x + length / 2) / 0.5) % 1) - 0.5) * 2;
        c.multiplyScalar((u > 0.93 ? 0.45 : 1) * (y < 0 ? 0.6 : 1));
      },
    },
    0,
    0.385,
    0.33,
  );
  // Back: narrow upright channels.
  const back = new BoxGeometry(length, 0.56, 0.15, Math.round(length * 40), 5, 2);
  channels(back, 0.125);
  b.add(
    'plain',
    back,
    {
      ...LEATHER,
      paint: (x, y, _z, c) => {
        const u = Math.abs(((((x / 0.125) % 1) + 1.5) % 1) - 0.5) * 2;
        c.multiplyScalar(
          (0.22 + 0.9 * Math.sqrt(1 - Math.min(1, u) ** 3)) * (0.65 + (y + 0.28) * 0.8),
        );
      },
    },
    0,
    0.73,
    0.1,
    [-0.09, 0, 0],
  );
  b.box('wood', [length + 0.08, 0.05, 0.17], WALNUT, 0, 1.03, 0.085);
  for (const s of [-1, 1]) {
    b.box('wood', [0.07, 0.98, 0.44], WALNUT, s * (length / 2 + 0.02), 0.49, 0.23);
    b.box('wood', [0.09, 0.05, 0.5], DARK, s * (length / 2 + 0.02), 0.99, 0.25);
  }
  if (!dressed) return;
  for (const t of LOW_TABLES)
    if (Math.abs(t.z - z) < length / 2) addRoundTable(b, t.x, t.z, 0.74, t.z - z);
}

function puff(g: BoxGeometry, length: number, hy: number, hz: number, unit: number): void {
  const p = g.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)];
    const u = Math.abs((((x + length / 2) / unit) % 1) - 0.5) * 2;
    const seam = 1 - 0.13 * Math.max(0, u - 0.82) * 5.5;
    const round = 1 - 0.32 * (Math.abs(z) / hz) ** 6;
    p.setY(i, y > 0 ? hy * seam * round * (y / hy) : y);
    p.setZ(i, z * (1 - 0.1 * (Math.abs(y) / hy) ** 4) * (z > 0 ? 0.985 + 0.015 * seam : 1));
  }
  g.computeVertexNormals();
}

function channels(g: BoxGeometry, unit: number): void {
  const p = g.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    if (p.getZ(i) < 0) continue;
    const u = Math.abs(((((p.getX(i) / unit) % 1) + 1.5) % 1) - 0.5) * 2;
    const y = p.getY(i) / 0.28;
    const roll = Math.sqrt(Math.max(0, 1 - Math.min(1, u) ** 2.4));
    p.setZ(i, p.getZ(i) - 0.045 + 0.055 * roll - 0.03 * Math.abs(y) ** 5);
  }
  g.computeVertexNormals();
}

/** `h` is the height of the top; `seed` varies what stands on it. */
export function addRoundTable(b: Batch, x: number, z: number, h: number, seed: number): void {
  const r = h > 0.9 ? 0.29 : 0.27;
  b.at(x, z, seed * 2);
  b.lathe(
    'plain',
    [
      [0, 0],
      [0.2, 0],
      [0.21, 0.014],
      [0.19, 0.03],
      [0.04, 0.055],
      [0.027, 0.1],
      [0.024, h - 0.08],
      [0.06, h - 0.04],
      [0.1, h - 0.03],
    ],
    IRON,
    0,
    0,
    0,
  );
  b.lathe(
    'wood',
    [
      [0, 0],
      [r - 0.01, 0],
      [r, 0.012],
      [r, 0.022],
      [r - 0.012, 0.034],
      [0, 0.034],
    ],
    { ...WALNUT, gloss: 0.5 },
    0,
    h - 0.034,
    0,
    32,
  );
  b.ring('plain', r, 0.005, BRASS, 0, h - 0.018, 0, [Math.PI / 2, 0, 0]);
  addDrink(b, 0.12, h, 0.05, seed > 0 ? 'pint' : 'short');
  addDrink(b, -0.09, h, 0.13, seed > 0 ? 'wine' : 'pint');
  addCandle(b, 0, h, -0.08);
  b.box('plain', [0.09, 0.002, 0.09], { colour: '#e9dcc0' }, -0.09, h + 0.001, 0.0, [0, 0.4, 0]);
}

/** Tea light in a red glass; the flame itself is a halo. */
export function addCandle(b: Batch, x: number, h: number, z: number): void {
  b.lathe(
    'plain',
    [
      [0, 0.004],
      [0.026, 0],
      [0.034, 0.028],
      [0.033, 0.062],
    ],
    { colour: '#ff7a30', emit: 1.5, paint: (_x, y, _z, c) => c.multiplyScalar(0.5 + y * 16) },
    x,
    h,
    z,
    12,
  );
  b.ball('neon', 0.008, { colour: '#ffe2ae', emit: 4 }, x, h + 0.058, z, 1.9);
}

export { addStool };
