import {
  BufferAttribute,
  BufferGeometry,
  DataTexture,
  DataUtils,
  HalfFloatType,
  LinearFilter,
  Mesh,
  RGBAFormat,
  UnsignedByteType,
  Vector3,
  type Texture,
} from 'three';
import type { Batch, Look } from './batch';
import { lightAt, mainDir, SCONCE_Y, SCONCES, WINDOW, WINDOWS, type Rgb } from './light';
import { BOARD_TILE, BRICK_TILE, noise, type Slices } from './paint';
import { BLOCKS, CEILING_Y, FLOOR_Y, MIRROR, POSTS, ROOM } from './plan';
import { surface } from './surface';

interface Plane {
  origin: Vector3;
  /** Edges of the rectangle: `u` to the right and `v` upwards when seen from inside. */
  u: Vector3;
  v: Vector3;
}

/** Shade in the corners and under or behind furniture, from 0 to 1. */
type Shade = (p: Vector3) => number;

const DENSITY = 14;

/** Works out the light on a flat surface once. */
function* lightMap(p: Plane, shade: Shade): Slices<{ light: Texture; from: Texture }> {
  const [lu, lv] = [p.u.length(), p.v.length()];
  const [w, h] = [Math.ceil(lu * DENSITY), Math.ceil(lv * DENSITY)];
  const data = new Uint16Array(w * h * 4);
  const dirs = new Uint8Array(w * h * 4);
  const U = p.u.clone().normalize();
  const V = p.v.clone().normalize();
  const n = U.clone().cross(V);
  const at = new Vector3();
  const light: Rgb = [0, 0, 0];
  const one = DataUtils.toHalfFloat(1);
  for (let j = 0; j < h; j++) {
    if (j % 8 === 7) yield;
    for (let i = 0; i < w; i++) {
      at.copy(p.origin)
        .addScaledVector(U, ((i + 0.5) / w) * lu)
        .addScaledVector(V, ((j + 0.5) / h) * lv);
      lightAt(at.x, at.y, at.z, n.x, n.y, n.z, light, 0.05);
      const k = shade(at) * (0.8 + 0.4 * noise(i * 1.7 + 11, j * 1.7 + 70));
      const o = (j * w + i) * 4;
      for (let c = 0; c < 3; c++) data[o + c] = DataUtils.toHalfFloat(light[c]! * k);
      data[o + 3] = one;
      const [x, y, z] = mainDir;
      const l = 1 / (Math.hypot(x, y, z) + 1e-6);
      dirs[o] = 127.5 + 127.5 * l * (x * U.x + y * U.y + z * U.z);
      dirs[o + 1] = 127.5 + 127.5 * l * (x * V.x + y * V.y + z * V.z);
      dirs[o + 2] = 127.5 + 127.5 * l * (x * n.x + y * n.y + z * n.z);
      dirs[o + 3] = 255;
    }
  }
  const make = (
    d: Uint16Array | Uint8Array,
    type: typeof HalfFloatType | typeof UnsignedByteType,
  ) => {
    const t = new DataTexture(d as Uint8Array, w, h, RGBAFormat, type);
    t.minFilter = t.magFilter = LinearFilter;
    t.needsUpdate = true;
    return t;
  };
  return { light: make(data, HalfFloatType), from: make(dirs, UnsignedByteType) };
}

/** A rectangle, or several, that share one light map. */
function flat(
  p: Plane,
  tint: Rgb,
  tile: { w: number; h: number },
  holes: Hole[] = [],
): BufferGeometry {
  const [lu, lv] = [p.u.length(), p.v.length()];
  const n = p.u.clone().cross(p.v).normalize();
  const position: number[] = [];
  const normal: number[] = [];
  const uv: number[] = [];
  const lit: number[] = [];
  const colour: number[] = [];
  const index: number[] = [];
  const quad = (a0: number, b0: number, a1: number, b1: number): void => {
    const base = position.length / 3;
    for (const [a, b] of [
      [a0, b0],
      [a1, b0],
      [a1, b1],
      [a0, b1],
    ] as const) {
      const q = p.origin
        .clone()
        .addScaledVector(p.u, a / lu)
        .addScaledVector(p.v, b / lv);
      position.push(...q);
      normal.push(...n);
      uv.push(a / tile.w, b / tile.h);
      lit.push(a / lu, b / lv);
      colour.push(...tint);
    }
    index.push(base, base + 1, base + 2, base, base + 2, base + 3);
  };
  let from = 0;
  for (const h of [...holes].sort((a, b) => a.at - b.at)) {
    quad(from, 0, h.at - h.w / 2, lv);
    quad(h.at - h.w / 2, 0, h.at + h.w / 2, h.low);
    quad(h.at - h.w / 2, h.high, h.at + h.w / 2, lv);
    from = h.at + h.w / 2;
  }
  quad(from, 0, lu, lv);
  const g = new BufferGeometry();
  for (const [name, data, size] of [
    ['position', position, 3],
    ['normal', normal, 3],
    ['uv', uv, 2],
    ['lit', lit, 2],
    ['tint', colour, 3],
  ] as const) {
    g.setAttribute(name, new BufferAttribute(new Float32Array(data), size));
  }
  g.setIndex(index);
  return g;
}
interface Hole {
  at: number;
  w: number;
  low: number;
  high: number;
}

const { west, east, north, south, height } = ROOM;
const [LX, LZ] = [east - west, south - north];
const near = (d: number, size: number): number => {
  const t = Math.min(1, Math.max(0, d / size));
  return t * t * (3 - 2 * t);
};

/** Walls get darker towards the floor, the ceiling and the corners. */
const wallShade: Shade = (p) => {
  const up = near(p.y - FLOOR_Y, 0.5) * 0.45 + 0.55;
  const down = near(CEILING_Y - p.y, 0.45) * 0.45 + 0.55;
  const corner = Math.max(Math.min(p.x - west, east - p.x), Math.min(p.z - north, south - p.z));
  return up * down * (0.6 + 0.4 * near(corner, 0.6));
};

const floorShade: Shade = (p) => {
  let k = 1;
  for (const b of BLOCKS) {
    // Tables stand on legs, so the shade under them is lighter and wider.
    const legs = b.h < 0.9;
    const out = Math.max(Math.abs(p.x - b.x) - b.hx, Math.abs(p.z - b.z) - b.hz);
    k *= 1 - (legs ? 0.72 : 0.78) * (1 - near(out + (legs ? 0.25 : 0.06), legs ? 0.55 : 0.4));
  }
  const edge = Math.min(p.x - west, east - p.x, p.z - north, south - p.z);
  return k * (0.45 + 0.55 * near(edge, 0.4));
};

export interface Coats {
  brick: Texture;
  relief: Texture;
  boards: Texture;
  plaster: Texture;
}

const V3 = (x: number, y: number, z: number): Vector3 => new Vector3(x, y, z);

/** Walls, floor and ceiling. */
export function* buildShell(t: Coats, add: (m: Mesh) => void): Slices<void> {
  const up = V3(0, height, 0);
  const holes = (wall: (w: (typeof WINDOWS)[number]) => number | undefined): Hole[] =>
    WINDOWS.flatMap((w) => {
      const at = wall(w);
      const low = WINDOW.y - WINDOW.h / 2 - FLOOR_Y;
      return at === undefined ? [] : [{ at, w: w.w, low, high: low + WINDOW.h }];
    });
  const brick: Rgb = [1.25, 1.2, 1.2];
  const green: Rgb = [0.115, 0.17, 0.128];
  const walls: [Plane, Rgb, boolean, Hole[]][] = [
    [
      { origin: V3(east, FLOOR_Y, north), u: V3(0, 0, LZ), v: up },
      brick,
      true,
      holes((w) => (w.x === east ? w.z - north : undefined)),
    ],
    [{ origin: V3(west, FLOOR_Y, north), u: V3(LX, 0, 0), v: up }, brick, true, []],
    [
      { origin: V3(west, FLOOR_Y, south), u: V3(0, 0, -LZ), v: up },
      green,
      false,
      holes((w) => (w.x === west ? south - w.z : undefined)),
    ],
    [
      { origin: V3(east, FLOOR_Y, south), u: V3(-LX, 0, 0), v: up },
      green,
      false,
      holes((w) => (w.z === south ? east - w.x : undefined)),
    ],
  ];
  for (const [p, tint, isBrick, gaps] of walls) {
    const { light, from } = yield* lightMap(p, wallShade);
    const m = isBrick
      ? surface({ map: t.brick, light, from, relief: t.relief })
      : surface({ map: t.plaster, light });
    const wall = new Mesh(flat(p, tint, isBrick ? BRICK_TILE : { w: 2.2, h: 2.2 }, gaps), m);
    wall.name = 'wall';
    add(wall);
  }
  const floor: Plane = { origin: V3(west, FLOOR_Y, south), u: V3(LX, 0, 0), v: V3(0, 0, -LZ) };
  const f = yield* lightMap(floor, floorShade);
  const ground = new Mesh(
    flat(floor, [1.22, 1.28, 1.34], BOARD_TILE),
    surface({ map: t.boards, light: f.light, floor: true }),
  );
  ground.name = 'floor';
  add(ground);
  const roof: Plane = { origin: V3(west, CEILING_Y, north), u: V3(LX, 0, 0), v: V3(0, 0, LZ) };
  const r = yield* lightMap(roof, () => 1);
  const top = new Mesh(
    flat(roof, [0.2, 0.135, 0.112], { w: 1.4, h: 1.4 }),
    surface({ map: t.plaster, light: r.light }),
  );
  top.name = 'overhead';
  add(top);
}

const WALNUT: Look = { colour: '#5d2c1b', gloss: 0.34, grain: true };
const DARK: Look = { colour: '#38190f', gloss: 0.3, grain: true };
const BRASS: Look = { colour: '#b98a45', gloss: 0.72, metal: 1 };
const IRON: Look = { colour: '#211d1c', gloss: 0.3 };

/** Panelling, beams, pipes, posts, wall lamps and window frames. */
export function addWoodwork(b: Batch): void {
  const wall = (x: number, z: number, turn: number, length: number, h = 1.05): void => {
    b.at(x, z, turn);
    b.box('wood', [length, h, 0.03], WALNUT, 0, h / 2, 0.015);
    b.box('wood', [length, 0.055, 0.075], DARK, 0, h + 0.02, 0.0375);
    b.box('wood', [length, 0.15, 0.05], DARK, 0, 0.075, 0.025);
    const n = Math.round(length / 0.62);
    for (let i = 0; i < n; i++) {
      const at = (i + 0.5 - n / 2) * (length / n);
      b.box(
        'wood',
        [length / n - 0.13, h - 0.36, 0.018],
        { ...WALNUT, colour: '#6a3420' },
        at,
        h / 2 + 0.05,
        0.036,
      );
      b.box(
        'wood',
        [length / n - 0.21, h - 0.44, 0.014],
        { ...WALNUT, colour: '#532615' },
        at,
        h / 2 + 0.05,
        0.045,
      );
    }
  };
  // The panels leave room for the mirror.
  const gap = MIRROR.w / 2 + 0.05;
  for (const [a, e] of [
    [north, MIRROR.z - gap],
    [MIRROR.z + gap, south],
  ] as const)
    wall(west, (a + e) / 2, Math.PI / 2, e - a);
  wall((west + east) / 2, south, Math.PI, LX);
  // Brick walls only get a skirting board and a rail along the top.
  b.at(east, (north + south) / 2, -Math.PI / 2);
  b.box('wood', [LZ, 0.16, 0.05], DARK, 0, 0.08, 0.025);
  b.box('wood', [LZ, 0.12, 0.09], DARK, 0, height - 0.06, 0.045);
  b.at(0, north).box('wood', [LX, 0.16, 0.05], DARK, 0, 0.08, 0.025);
  b.box('wood', [LX, 0.12, 0.09], DARK, 0, height - 0.06, 0.045);

  const beam: Look = { colour: '#8a5030', gloss: 0.12, grain: true };
  for (let z = north + 1.05; z < south; z += 1.94) {
    b.at(0, z).box('overhead', [LX, 0.23, 0.17], beam, 0, height - 0.115, 0);
  }
  for (const x of [-3.5, 4.4]) {
    b.at(x, (north + south) / 2).box('overhead', [0.24, 0.3, LZ], beam, 0, height - 0.26, 0);
  }
  for (const p of POSTS) {
    b.at(p.x, p.z);
    b.box('wood', [0.17, height - 0.4, 0.17], { ...beam, gloss: 0.2 }, 0, (height - 0.4) / 2, 0);
    b.box('wood', [0.23, 0.22, 0.23], DARK, 0, 0.11, 0);
    b.box('wood', [0.21, 0.07, 0.21], DARK, 0, 1.12, 0);
    for (const s of [-1, 1]) {
      b.box('wood', [0.09, 0.62, 0.11], beam, 0, height - 0.62, s * 0.24, [s * -0.75, 0, 0]);
    }
  }
  // One fat duct, seams and all, and copper pipes beside it.
  const tin: Look = { colour: '#8b8783', gloss: 0.4, metal: 0.55 };
  b.at(-2.2, (north + south) / 2 + 0.4);
  b.rod('pipes', [0.17, 0.17], LZ - 1.4, tin, 0, height - 0.44, 0, [Math.PI / 2, 0, 0], 22);
  for (let z = -6.4; z < 7; z += 1.6) {
    b.rod('pipes', [0.182, 0.182], 0.05, tin, 0, height - 0.44, z, [Math.PI / 2, 0, 0], 22);
  }
  const copper: Look = { colour: '#a8573a', gloss: 0.5, metal: 0.8 };
  b.at(0, 0);
  for (const [x, r] of [
    [3.55, 0.028],
    [3.68, 0.02],
  ] as const) {
    b.rod('pipes', [r, r], LZ, copper, x, height - 0.3, 0.4, [Math.PI / 2, 0, 0], 10);
  }
  for (const s of SCONCES) {
    b.at(s.x, s.z, Math.atan2(s.nx, s.nz), SCONCE_Y - FLOOR_Y);
    b.rod('plain', [0.05, 0.05], 0.02, BRASS, 0, -0.03, 0.012, [Math.PI / 2, 0, 0]);
    b.tube(
      'plain',
      [
        [0, -0.03, 0.02],
        [0, -0.075, 0.07],
        [0, -0.05, 0.12],
      ],
      0.008,
      BRASS,
      8,
    );
    b.lathe(
      'plain',
      [
        [0.052, 0],
        [0.074, 0.13],
        [0.07, 0.13],
        [0.049, 0.004],
      ],
      {
        colour: '#ff9a4a',
        emit: 1.5,
        paint: (_x, y, _z, c) => c.multiplyScalar(0.45 + (y / 0.13) * 0.9),
      },
      0,
      -0.05,
      0.12,
    );
    b.ring('plain', 0.073, 0.004, BRASS, 0, 0.08, 0.12, [Math.PI / 2, 0, 0]);
    b.ball('neon', 0.026, { colour: '#ffd9a0', emit: 3 }, 0, 0.02, 0.12);
  }
  for (const w of WINDOWS) {
    b.at(w.x, w.z, Math.atan2(w.nx, w.nz), WINDOW.y - FLOOR_Y);
    const { h } = WINDOW;
    const frame: Look = { colour: '#4a2417', gloss: 0.35, grain: true };
    for (const s of [-1, 1]) {
      b.box('wood', [w.w + 0.16, 0.09, 0.16], frame, 0, s * (h / 2 + 0.035), 0);
      b.box('wood', [0.09, h + 0.1, 0.16], frame, s * (w.w / 2 + 0.035), 0, 0);
    }
    b.box('wood', [w.w + 0.24, 0.035, 0.2], frame, 0, -h / 2 - 0.09, 0.05);
    b.box('wood', [0.035, h, 0.05], frame, 0, 0, -0.03);
    // Iron bars at street level.
    for (let i = -3; i <= 3; i++) {
      if (i) b.rod('plain', [0.008, 0.008], h, IRON, (i * w.w) / 7, 0, -0.12, undefined, 6);
    }
  }
}
export { BRASS, DARK, IRON, WALNUT };
