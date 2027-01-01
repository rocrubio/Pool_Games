import { BoxGeometry, Color } from 'three';
import { createRng } from '../../physics/dmath';
import { LEATHER } from './bar';
import type { Batch, Look } from './batch';
import { ARMCHAIR, BOOKCASE, DARTS, MIRROR, READING_LAMP, SIDE_TABLE } from './plan';
import type { Region } from './prints';
import { BRASS, DARK, IRON, WALNUT } from './shell';

const WEST = Math.PI / 2;

/** The board on its square of cork, a slate for the score and a lamp on an arm. */
export function addDartBoard(b: Batch, at: Region): void {
  b.at(DARTS.x, DARTS.z, WEST);
  const y = 1.73;
  b.box('wood', [0.78, 0.82, 0.03], DARK, 0, y, 0.015);
  b.box('plain', [0.7, 0.74, 0.02], { colour: '#8a5c34', gloss: 0.05 }, 0, y, 0.03);
  b.rod('plain', [0.235, 0.235], 0.04, { colour: '#14110f' }, 0, y, 0.055, [WEST, 0, 0], 36);
  b.card('prints', 0.45, 0.45, { colour: '#ffffff', region: at }, 0, y, 0.077);
  b.ring('plain', 0.232, 0.006, IRON, 0, y, 0.078);
  const darts = [
    [0.02, 0.1, '#c9302a'],
    [-0.03, 0.085, '#c9302a'],
    [0.09, -0.05, '#e0b23c'],
  ] as const;
  for (const [x, dy, c] of darts) {
    b.rod('plain', [0.004, 0.003], 0.07, BRASS, x, y + dy, 0.11, [WEST, 0, 0], 6);
    b.box('plain', [0.03, 0.002, 0.035], { colour: c }, x, y + dy, 0.155);
    b.box('plain', [0.002, 0.03, 0.035], { colour: c }, x, y + dy, 0.155);
  }
  b.box('wood', [0.2, 0.42, 0.018], DARK, 0.55, y, 0.01);
  b.box('plain', [0.16, 0.38, 0.01], { colour: '#1a2622', gloss: 0.1 }, 0.55, y, 0.018);
  for (let i = 0; i < 5; i++)
    b.box(
      'plain',
      [0.05 + (i % 2) * 0.03, 0.006, 0.002],
      { colour: '#cfd8cf' },
      0.53,
      y + 0.13 - i * 0.055,
      0.024,
    );
  b.tube(
    'plain',
    [
      [0, y + 0.43, 0.02],
      [0, y + 0.56, 0.2],
      [0, y + 0.52, 0.4],
    ],
    0.009,
    BRASS,
    12,
  );
  b.lathe(
    'plain',
    [
      [0.075, 0],
      [0.05, 0.045],
      [0.018, 0.065],
    ],
    { ...BRASS, emit: 0.5 },
    0,
    y + 0.455,
    0.41,
  );
  b.ball('neon', 0.03, { colour: '#ffdca6', emit: 3 }, 0, y + 0.46, 0.41);
}

/** Brass round the glass, with a shell on top and two feet. The glass itself is `Mirror`. */
export function addMirrorFrame(b: Batch): void {
  const { w, h, low } = MIRROR;
  b.at(MIRROR.x, MIRROR.z, WEST);
  b.box('wood', [w + 0.12, h + 0.1, 0.03], DARK, 0, low + h / 2, -0.032);
  const old: Look = { ...BRASS, colour: '#b98a45', gloss: 0.62 };
  for (const s of [-1, 1]) {
    b.rod('plain', [0.035, 0.035], h, old, s * (w / 2 + 0.03), low + h / 2, 0.012, undefined, 12);
    b.ball('plain', 0.05, old, s * (w / 2 + 0.03), low + h + 0.045, 0.012);
    b.ball('plain', 0.05, old, s * (w / 2 + 0.03), low - 0.045, 0.012);
    b.rod(
      'plain',
      [0.012, 0.012],
      h - 0.05,
      old,
      s * (w / 2 - 0.006),
      low + h / 2,
      0.016,
      undefined,
      8,
    );
  }
  for (const y of [low, low + h]) {
    b.rod('plain', [0.03, 0.03], w, old, 0, y, 0.012, [0, 0, WEST], 12);
  }
  // A fan of feathers over the middle.
  for (let i = -3; i <= 3; i++) {
    const a = i * 0.36;
    b.capsule(
      'plain',
      0.016,
      0.11,
      old,
      Math.sin(a) * 0.085,
      low + h + 0.03 + Math.cos(a) * 0.085,
      0.014,
      [0, 0, -a],
    );
  }
  b.ball('plain', 0.032, old, 0, low + h + 0.035, 0.02);
}

const SPINES = [
  '#7a1c22',
  '#1d4a3d',
  '#c9974e',
  '#243a63',
  '#e2d3ae',
  '#4a2817',
  '#8a4a28',
  '#355e5a',
];

function addBookcase(b: Batch): void {
  const { width: w, h } = BOOKCASE;
  b.at(BOOKCASE.x - 0.17, BOOKCASE.z, WEST);
  b.box('wood', [w, h, 0.02], DARK, 0, h / 2, 0.05);
  for (const s of [-1, 0, 1])
    b.box('wood', [0.035, h, 0.3], WALNUT, s * (w / 2 - 0.018), h / 2, 0.17);
  const shelves = [0.06, 0.4, 0.74, 1.08];
  for (const y of shelves) b.box('wood', [w, 0.028, 0.29], WALNUT, 0, y, 0.17);
  b.box('wood', [w + 0.06, 0.04, 0.35], DARK, 0, h, 0.175);
  const rng = createRng(41);
  for (const y of shelves) {
    for (const side of [-1, 1]) {
      let x = side < 0 ? -w / 2 + 0.05 : 0.03;
      const end = x + w / 2 - 0.1 - rng() * 0.12;
      while (x < end) {
        const thick = 0.018 + rng() * 0.026;
        const tall = 0.17 + rng() * 0.1;
        const colour = SPINES[Math.floor(rng() * SPINES.length)]!;
        const lean = x + thick * 2 > end ? 0.16 : 0;
        b.box(
          'plain',
          [thick, tall, 0.17],
          { colour, gloss: 0.25 },
          x + thick / 2,
          y + 0.014 + tall / 2,
          0.2,
          [0, 0, lean],
        );
        if (rng() < 0.6)
          b.box(
            'plain',
            [thick + 0.001, 0.008, 0.172],
            { ...BRASS, gloss: 0.5 },
            x + thick / 2,
            y + tall * 0.8,
            0.2,
            [0, 0, lean],
          );
        x += thick + 0.002;
      }
    }
  }
  // On top: a globe, and three books nobody put back.
  b.rod('plain', [0.06, 0.05], 0.02, BRASS, -0.4, h + 0.03, 0.17);
  b.rod('plain', [0.008, 0.008], 0.07, BRASS, -0.4, h + 0.07, 0.17, undefined, 8);
  const sea = new Color('#2b5c66');
  b.ball(
    'plain',
    0.1,
    {
      colour: '#b99a5c',
      gloss: 0.5,
      paint: (x, y, z, c) => {
        const land = Math.sin(x * 46 + 1) * Math.cos(z * 38) + Math.sin(y * 52 + x * 20);
        if (land < 0.25) c.copy(sea);
      },
    },
    -0.4,
    h + 0.19,
    0.17,
  );
  for (const [i, c] of ['#243a63', '#7a1c22', '#e2d3ae'].entries())
    b.box(
      'plain',
      [0.22 - i * 0.02, 0.035, 0.16],
      { colour: c, gloss: 0.2 },
      0.34,
      h + 0.04 + i * 0.036,
      0.17,
      [0, i * 0.3 - 0.2, 0],
    );
}

/** Rounds the corners of a cushion. */
function cushion(w: number, h: number, d: number): BoxGeometry {
  const g = new BoxGeometry(w, h, d, 10, 5, 10);
  const p = g.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    const [x, y, z] = [(p.getX(i) / w) * 2, (p.getY(i) / h) * 2, (p.getZ(i) / d) * 2];
    const round = (a: number, c: number): number => 1 - 0.1 * (a * a + c * c) ** 2 * 0.5;
    p.setXYZ(i, (x * w * round(y, z)) / 2, (y * h * round(x, z)) / 2, (z * d * round(x, y)) / 2);
  }
  g.computeVertexNormals();
  return g;
}

function addArmchair(b: Batch): void {
  b.at(ARMCHAIR.x, ARMCHAIR.z, ARMCHAIR.turn);
  const seam = (c: Color, k: number): void => void c.multiplyScalar(k);
  b.add(
    'plain',
    cushion(0.62, 0.3, 0.66),
    { ...LEATHER, paint: (_x, y, _z, c) => seam(c, 0.7 + y) },
    0,
    0.25,
    0.02,
  );
  b.add('plain', cushion(0.5, 0.17, 0.56), LEATHER, 0, 0.44, 0.08);
  b.add(
    'plain',
    cushion(0.66, 0.66, 0.2),
    {
      ...LEATHER,
      // Buttons in a chequered pattern, with folds between them.
      paint: (x, y, _z, c) => {
        const [u, v] = [x / 0.13, y / 0.13];
        const near = Math.min(
          Math.hypot(u - Math.round(u), v - Math.round(v)),
          Math.hypot(u - Math.floor(u) - 0.5, v - Math.floor(v) - 0.5),
        );
        seam(c, 0.5 + Math.min(0.6, near * 1.5));
      },
    },
    0,
    0.72,
    -0.26,
    [-0.14, 0, 0],
  );
  for (const s of [-1, 1]) {
    b.add('plain', cushion(0.17, 0.42, 0.7), LEATHER, s * 0.35, 0.36, 0.02);
    b.rod('plain', [0.088, 0.088], 0.68, LEATHER, s * 0.36, 0.58, 0.03, [WEST, 0, 0], 16);
    b.rod('plain', [0.075, 0.075], 0.008, BRASS, s * 0.36, 0.58, 0.374, [WEST, 0, 0], 20);
    for (const z of [-0.26, 0.28]) b.rod('wood', [0.02, 0.028], 0.12, DARK, s * 0.27, 0.06, z);
  }
  b.add(
    'plain',
    cushion(0.3, 0.3, 0.11),
    { colour: '#c98d22', gloss: 0.03, wrap: 0.5 },
    0.08,
    0.64,
    -0.09,
    [-0.3, 0.2, 0.5],
  );
}

export function addReadingCorner(b: Batch): void {
  addBookcase(b);
  addArmchair(b);
  // Side table with an open book and a cup.
  b.at(SIDE_TABLE.x, SIDE_TABLE.z);
  b.lathe(
    'wood',
    [
      [0, 0],
      [0.13, 0],
      [0.13, 0.02],
      [0.03, 0.05],
      [0.022, 0.46],
      [0.05, 0.5],
      [0.2, 0.51],
      [0.205, 0.53],
      [0, 0.53],
    ],
    { ...WALNUT, gloss: 0.5 },
    0,
    0,
    0,
    28,
  );
  for (const s of [-1, 1])
    b.box('plain', [0.1, 0.012, 0.15], { colour: '#efe2c4' }, -0.02 + s * 0.049, 0.54, 0.02, [
      0,
      0,
      s * 0.1,
    ]);
  b.lathe(
    'plain',
    [
      [0, 0],
      [0.022, 0],
      [0.034, 0.05],
      [0.031, 0.05],
      [0.02, 0.01],
    ],
    { colour: '#f1e7d2', gloss: 0.6 },
    0.12,
    0.53,
    -0.08,
    16,
  );
  // Standing lamp with a pleated shade.
  b.at(READING_LAMP.x, READING_LAMP.z);
  b.lathe(
    'plain',
    [
      [0, 0],
      [0.13, 0],
      [0.13, 0.015],
      [0.03, 0.04],
      [0.014, 0.08],
      [0.012, 1.42],
    ],
    BRASS,
    0,
    0,
    0,
  );
  b.lathe(
    'plain',
    [
      [0.19, 0],
      [0.11, 0.24],
    ],
    {
      colour: '#ffb866',
      emit: 1.15,
      paint: (x, y, z, c) =>
        c.multiplyScalar((1.25 - y * 2.6) * (0.9 + 0.1 * Math.cos(Math.atan2(x, z) * 32))),
    },
    0,
    1.38,
    0,
    64,
  );
  b.ring('plain', 0.19, 0.005, BRASS, 0, 1.38, 0, [WEST, 0, 0]);
  b.ring('plain', 0.11, 0.005, BRASS, 0, 1.62, 0, [WEST, 0, 0]);
  b.ball('neon', 0.04, { colour: '#ffdca6', emit: 2.6 }, 0, 1.44, 0);
}
