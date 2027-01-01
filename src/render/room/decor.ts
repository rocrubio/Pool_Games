import { BufferGeometry, Float32BufferAttribute, PlaneGeometry } from 'three';
import { createRng } from '../../physics/dmath';
import { addCandle, addDrink, addRoundTable, addStool } from './bar';
import { addDartBoard, addMirrorFrame, addReadingCorner } from './corners';
import type { Batch, Look } from './batch';
import { BULBS } from './light';
import {
  CHALKBOARD,
  CUE_RACK,
  FLOOR_Y,
  HIGH_STOOLS,
  HIGH_TABLES,
  LEDGE,
  LEDGE_STOOLS,
  NOTICE,
  ROOM,
} from './plan';
import type { Print, Region } from './prints';
import { BRASS, DARK, IRON, WALNUT } from './shell';

/** One arching leaf from the origin along +z, folded at its spine. */
function leaf(length: number, width: number, droop: number): BufferGeometry {
  const p: number[] = [];
  const index: number[] = [];
  const n = 7;
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const w = width * Math.sin(Math.PI * Math.min(1, t * 0.94 + 0.06)) ** 0.8;
    const y = length * (0.62 * t - droop * t * t);
    const z = length * t * (1 - 0.18 * t);
    p.push(-w, y + w * 0.35, z, 0, y, z, w, y + w * 0.35, z);
    if (i === n) continue;
    const a = i * 3;
    for (const k of [a, a + 1]) index.push(k, k + 3, k + 1, k + 1, k + 3, k + 4);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(p, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

export function addPlant(b: Batch, x: number, z: number, height: number, seed: number): void {
  const rng = createRng(seed);
  b.at(x, z);
  b.lathe(
    'plain',
    [
      [0, 0],
      [0.15, 0],
      [0.165, 0.02],
      [0.2, 0.3],
      [0.215, 0.31],
      [0.215, 0.36],
      [0.19, 0.36],
      [0.18, 0.33],
      [0, 0.33],
    ],
    { colour: '#a04a2c', gloss: 0.15 },
    0,
    0,
    0,
    24,
  );
  const green = ['#2f6b3a', '#3f7d40', '#28583a', '#578a45'];
  for (let s = 0; s < 4; s++) {
    const a = (s / 4) * 6.28 + rng();
    const top = height * (0.72 + rng() * 0.28);
    const lean = 0.1 + rng() * 0.12;
    const stem = [0, 0.4, 0.75, 1].map(
      (t) =>
        [
          Math.sin(a) * (0.04 + lean * t * t),
          0.3 + (top - 0.3) * t,
          Math.cos(a) * (0.04 + lean * t * t),
        ] as const,
    );
    b.tube('plain', stem, 0.012, { colour: '#6d5a38' }, 10);
    for (let k = 0; k < 13; k++) {
      const t = 0.3 + (k / 13) * 0.7;
      const size = (0.4 - 0.16 * t) * (0.8 + rng() * 0.4);
      b.add(
        'leaves',
        leaf(size, size * 0.16, 0.5 + rng() * 0.45),
        {
          colour: green[Math.floor(rng() * 4)]!,
          gloss: 0.35,
          wrap: 0.7,
        },
        Math.sin(a) * (0.04 + lean * t * t),
        0.3 + (top - 0.3) * t,
        Math.cos(a) * (0.04 + lean * t * t),
        [0, k * 2.4 + a, 0],
      );
    }
  }
}

function addPicture(
  b: Batch,
  at: Region,
  w: number,
  h: number,
  x: number,
  y: number,
  gold: boolean,
): void {
  const frame: Look = gold
    ? { ...BRASS, colour: '#9a7236', gloss: 0.45 }
    : { colour: '#1d100c', gloss: 0.5 };
  for (const s of [-1, 1]) {
    b.box('plain', [w + 0.08, 0.04, 0.035], frame, x, y + s * (h / 2 + 0.02), 0.018);
    b.box('plain', [0.04, h, 0.035], frame, x + s * (w / 2 + 0.02), y, 0.018);
  }
  b.card('prints', w, h, { colour: '#ffffff', region: at, gloss: 0.5 }, x, y, 0.014);
}

const CUE_BUTTS = ['#4a2817', '#17120f', '#6e2016', '#16264d', '#12402c', '#43205c', '#5a0f1b'];

function addCueRack(b: Batch): void {
  b.at(CUE_RACK.x, CUE_RACK.z, Math.PI / 2);
  b.box('wood', [1.34, 1.5, 0.025], { ...WALNUT, colour: '#6e3820' }, 0, 1.36, 0.03);
  b.box('wood', [1.46, 0.09, 0.09], DARK, 0, 2.12, 0.05);
  b.box('wood', [1.4, 0.05, 0.12], DARK, 0, 1.72, 0.09);
  b.box('wood', [1.46, 0.08, 0.17], DARK, 0, 0.58, 0.09);
  for (const s of [-1, 1]) b.box('wood', [0.06, 1.6, 0.07], DARK, s * 0.7, 1.35, 0.05);
  CUE_BUTTS.forEach((c, i) => {
    if (i === 4) return;
    const x = (i - 3) * 0.17;
    b.rod('plain', [0.0145, 0.0115], 0.68, { colour: c, gloss: 0.6 }, x, 0.96, 0.1, undefined, 10);
    b.rod('plain', [0.0152, 0.0146], 0.03, BRASS, x, 1.02, 0.1, undefined, 10);
    b.rod(
      'plain',
      [0.0148, 0.0142],
      0.2,
      { colour: ['#5c1620', '#cfc3a8', '#17181a'][i % 3]! },
      x,
      0.86,
      0.1,
      undefined,
      10,
    );
    b.rod(
      'plain',
      [0.0115, 0.0065],
      0.74,
      { colour: '#e0c48e', gloss: 0.5 },
      x,
      1.67,
      0.1,
      undefined,
      10,
    );
    b.rod('plain', [0.0062, 0.0062], 0.03, { colour: '#5f97cf' }, x, 2.05, 0.1, undefined, 8);
  });
  // Triangle on its hook and a box of chalk.
  for (let k = 0; k < 3; k++) {
    const a = (k * Math.PI * 2) / 3;
    b.box(
      'wood',
      [0.3, 0.035, 0.05],
      { ...WALNUT, colour: '#8a4a28' },
      0.98 + Math.sin(a) * 0.085,
      1.45 - Math.cos(a) * 0.085,
      0.04,
      [0, 0, a],
    );
  }
  for (let i = 0; i < 6; i++) {
    b.box(
      'plain',
      [0.024, 0.022, 0.024],
      { colour: i === 3 ? '#a3202a' : '#3f7fc0' },
      -0.62 + i * 0.032,
      1.755,
      0.12,
    );
  }
}

/** A board on two legs by the way in, with a little lamp over its face. */
function addNoticeBoard(b: Batch, at: Region): void {
  b.at(NOTICE.x, NOTICE.z, Math.PI / 2);
  const [w, h, y] = [0.72, 0.62, 1.36];
  for (const s of [-1, 1]) {
    const x = s * (w / 2 + 0.06);
    b.box('wood', [0.055, 1.78, 0.055], DARK, x, 0.89, 0);
    b.box('wood', [0.07, 0.05, 0.34], DARK, x, 0.025, 0);
    b.ball('plain', 0.035, BRASS, x, 1.8, 0);
  }
  b.box('wood', [w + 0.08, h + 0.08, 0.035], WALNUT, 0, y, 0);
  b.card('prints', w, h, { colour: '#ffffff', region: at, emit: 0.4 }, 0, y, 0.02);
  b.rod('plain', [0.028, 0.028], 0.46, BRASS, 0, y + h / 2 + 0.11, 0.1, [0, 0, Math.PI / 2]);
  b.box('neon', [0.4, 0.01, 0.026], { colour: '#ffdca6', emit: 2.2 }, 0, y + h / 2 + 0.08, 0.098);
  for (const x of [-0.2, 0.2])
    b.box('plain', [0.012, 0.012, 0.09], BRASS, x, y + h / 2 + 0.11, 0.05);
}

function addChalkboard(b: Batch): void {
  b.at(CHALKBOARD.x, CHALKBOARD.z);
  const [w, h, y] = [1.34, 1.05, 1.62];
  b.card('chalk', w, h, { colour: '#ffffff', emit: 0.62 }, 0, y, 0.035);
  for (const s of [-1, 1]) {
    b.box('wood', [w + 0.14, 0.07, 0.06], WALNUT, 0, y + s * (h / 2 + 0.03), 0.03);
    b.box('wood', [0.07, h, 0.06], WALNUT, s * (w / 2 + 0.03), y, 0.03);
  }
  b.box('wood', [w + 0.1, 0.02, 0.1], WALNUT, 0, y - h / 2 - 0.06, 0.09);
  for (const [i, c] of ['#fff', '#ffd3b0', '#bfe3dc'].entries()) {
    b.rod(
      'plain',
      [0.006, 0.006],
      0.07,
      { colour: c },
      -0.3 + i * 0.13,
      y - h / 2 - 0.044,
      0.1,
      [0, 0, Math.PI / 2],
      8,
    );
  }
  b.box('plain', [0.13, 0.04, 0.05], { colour: '#6b5a4a' }, 0.4, y - h / 2 - 0.03, 0.095);
  // Picture lamp above it.
  b.tube(
    'plain',
    [
      [0, y + h / 2 + 0.05, 0.03],
      [0, y + h / 2 + 0.2, 0.12],
      [0, y + h / 2 + 0.17, 0.26],
    ],
    0.009,
    BRASS,
    12,
  );
  b.rod('plain', [0.035, 0.035], 0.5, BRASS, 0, y + h / 2 + 0.16, 0.28, [0, 0, Math.PI / 2]);
  b.box('neon', [0.44, 0.012, 0.03], { colour: '#ffdca6', emit: 2.4 }, 0, y + h / 2 + 0.124, 0.275);
}

/** Bulbs on a wire, from post to post. */
function addFestoon(b: Batch): void {
  b.at(0, 0, 0, 0);
  const runs = [
    BULBS.slice(0, 9),
    BULBS.slice(9, 20),
    BULBS.slice(20, 27),
    BULBS.slice(27, 33),
    BULBS.slice(33),
  ];
  for (const run of runs) {
    b.tube(
      'plain',
      run.map(([x, y, z]) => [x, y - FLOOR_Y + 0.05, z] as const),
      0.004,
      IRON,
      run.length * 3,
    );
  }
  for (const [x, y, z] of BULBS) {
    b.rod('plain', [0.012, 0.01], 0.035, IRON, x, y - FLOOR_Y + 0.035, z, undefined, 8);
    b.lathe(
      'neon',
      [
        [0, -0.045],
        [0.017, -0.036],
        [0.023, -0.015],
        [0.018, 0.006],
        [0.01, 0.02],
      ],
      { colour: '#ffc67a', emit: 2.1 },
      x,
      y - FLOOR_Y,
      z,
      8,
    );
  }
}

export function addDecor(b: Batch, at: Record<Print, Region>): void {
  addCueRack(b);
  addChalkboard(b);
  addNoticeBoard(b, at.notices);
  addFestoon(b);
  addPlant(b, 4.95, 7.05, 1.75, 5);
  addPlant(b, 4.95, -6.75, 1.95, 6);
  addPlant(b, -5.05, 7.65, 1.45, 8);

  // East wall: the players' gallery over the long benches.
  b.at(ROOM.east, 4.9, -Math.PI / 2);
  addPicture(b, at.night, 0.6, 0.8, -0.98, 1.8, true);
  addPicture(b, at.photo, 0.8, 0.6, -0.1, 1.84, false);
  addPicture(b, at.cup, 0.54, 0.72, 0.8, 1.8, true);
  b.at(ROOM.east, -2.7, -Math.PI / 2);
  addPicture(b, at.paths, 0.54, 0.72, -0.72, 1.74, true);
  addPicture(b, at.three, 0.54, 0.72, 0.1, 1.74, false);
  addPicture(b, at.one, 0.54, 0.72, 0.9, 1.74, true);
  // West wall.
  b.at(ROOM.west, 0, Math.PI / 2);
  addPicture(b, at.photo, 0.5, 0.375, 5.98, 1.72, true);
  addPicture(b, at.cup, 0.48, 0.64, -7.2, 1.7, true);
  addDartBoard(b, at.darts);
  addMirrorFrame(b);
  addReadingCorner(b);
  // South wall with a shelf to lean on.
  b.at(LEDGE.x, ROOM.south, Math.PI);
  b.box('wood', [LEDGE.width, 0.045, 0.3], { ...WALNUT, gloss: 0.5 }, 0, 1.1, 0.15);
  for (const x of [-1.5, 0, 1.5]) b.box('wood', [0.05, 0.22, 0.22], DARK, x, 0.97, 0.12);
  addPicture(b, at.paths, 0.48, 0.64, -1.55, 1.72, true);
  addPicture(b, at.three, 0.48, 0.64, 1.55, 1.72, false);
  b.at(LEDGE.x, ROOM.south, Math.PI, 1.123);
  addCandle(b, 1, 0, 0.16);
  addCandle(b, -0.9, 0, 0.16);
  addDrink(b, 0.8, 0, 0.14, 'pint');
  addDrink(b, -0.7, 0, 0.17, 'pint');
  addDrink(b, -0.15, 0, 0.13, 'wine');
  for (const p of LEDGE_STOOLS) addStool(b, p.x, p.z);

  // The way in: a panelled door with a round window.
  b.at(-3.0, ROOM.south, Math.PI);
  b.box('wood', [1.16, 2.2, 0.06], DARK, 0, 1.1, 0.03);
  b.box('wood', [0.98, 2.06, 0.07], { ...WALNUT, colour: '#7a2a1c' }, 0, 1.03, 0.045);
  for (const h of [0.5, 0.98])
    b.box('wood', [0.7, 0.36, 0.03], { ...WALNUT, colour: '#5d1f16' }, 0, h, 0.085);
  b.ring('plain', 0.19, 0.02, BRASS, 0, 1.58, 0.085);
  b.rod(
    'plain',
    [0.18, 0.18],
    0.01,
    { colour: '#29405c', emit: 0.5, gloss: 0.9 },
    0,
    1.58,
    0.082,
    [Math.PI / 2, 0, 0],
    28,
  );
  b.rod('plain', [0.013, 0.013], 0.3, BRASS, -0.4, 1.12, 0.12);
  b.at(ROOM.east, 7.6, -Math.PI / 2);
  b.card('prints', 0.4, 0.4, { colour: '#fff', emit: 0.5, region: at.clock }, 0, 2.2, 0.03);
  b.ring('plain', 0.2, 0.02, BRASS, 0, 2.2, 0.03);

  for (const t of HIGH_TABLES) addRoundTable(b, t.x, t.z, 1.08, -0.7);
  for (const p of HIGH_STOOLS) addStool(b, p.x, p.z);

  // Coat stand with a coat, a scarf and a hat.
  b.at(-5.05, 6.75);
  b.lathe(
    'plain',
    [
      [0, 0],
      [0.2, 0],
      [0.21, 0.02],
      [0.05, 0.06],
      [0.022, 0.1],
    ],
    IRON,
    0,
    0,
    0,
  );
  b.rod('wood', [0.024, 0.02], 1.75, DARK, 0, 0.95, 0);
  for (let i = 0; i < 6; i++) {
    const a = (i * Math.PI) / 3;
    const s = [Math.sin(a), Math.cos(a)] as const;
    b.tube(
      'plain',
      [
        [0, 1.62, 0],
        [s[0] * 0.12, 1.62, s[1] * 0.12],
        [s[0] * 0.17, 1.74, s[1] * 0.17],
      ],
      0.009,
      BRASS,
      8,
    );
  }
  const wool = (colour: string): Look => ({ colour, gloss: 0.02, wrap: 0.5 });
  b.lathe(
    'plain',
    [
      [0.2, 0],
      [0.185, 0.3],
      [0.15, 0.62],
      [0.13, 0.82],
      [0.07, 0.92],
      [0.02, 0.95],
    ],
    {
      ...wool('#3a4a63'),
      paint: (x, _y, z, c) =>
        c.multiplyScalar(0.72 + 0.4 * Math.abs(Math.sin(Math.atan2(x, z) * 5))),
    },
    0.16,
    0.76,
    0.02,
    40,
  );
  b.lathe(
    'plain',
    [
      [0.15, 0],
      [0.14, 0.4],
      [0.11, 0.7],
      [0.05, 0.85],
      [0.01, 0.88],
    ],
    {
      ...wool('#7d5a34'),
      paint: (x, _y, z, c) =>
        c.multiplyScalar(0.72 + 0.4 * Math.abs(Math.sin(Math.atan2(x, z) * 4))),
    },
    -0.1,
    0.84,
    0.13,
    32,
  );
  b.lathe(
    'plain',
    [
      [0.15, 0],
      [0.155, 0.008],
      [0.085, 0.02],
      [0.08, 0.09],
      [0.06, 0.12],
      [0, 0.115],
    ],
    wool('#3a2a22'),
    0,
    1.8,
    0,
    24,
  );

  // Umbrellas in a bucket, by the door.
  b.at(-4.1, 7.85);
  b.lathe(
    'plain',
    [
      [0.1, 0],
      [0.12, 0.42],
      [0.125, 0.43],
    ],
    { ...BRASS, colour: '#7d5a34' },
    0,
    0,
    0,
  );
  for (const [i, c] of ['#8c1a20', '#1d2a33', '#c9974e'].entries()) {
    b.lathe(
      'plain',
      [
        [0.008, 0],
        [0.035, 0.45],
        [0.012, 0.62],
        [0.008, 0.78],
      ],
      wool(c),
      (i - 1) * 0.05,
      0.12,
      (i % 2) * 0.05,
      10,
    );
  }
  b.at(0, 0, 0, 0.007);
  const rug = new PlaneGeometry(1.05, 6.2, 5, 26).rotateX(-Math.PI / 2);
  b.add('rug', rug, { colour: '#ffffff', wrap: 0 }, -2.35, 0, 1.0);
}
