import {
  BANQUETTES,
  BAR,
  CEILING_Y,
  CHALKBOARD,
  DARTS,
  FOOSBALL,
  FLOOR_Y,
  JUKEBOX,
  LAMP_Y,
  LEDGE,
  PHONE,
  READING_LAMP,
  ROOM,
  SLOTS,
  TABLES,
} from './plan';

// All light in the room except on the table in use is worked out once, here, and stored in
// vertex colours and light maps.

export interface Lamp {
  x: number;
  y: number;
  z: number;
  /** Linear colour times power. */
  c: readonly [number, number, number];
  /** Size of the source: softens the light close by. */
  soft: number;
  reach: number;
  /** Main direction, and how much light goes the other way. */
  dir?: readonly [number, number, number];
  /** Table lamps: a cone downwards that the table blocks. */
  cone?: boolean;
}

export type Rgb = [number, number, number];

const WARM: Rgb = [1, 0.66, 0.36];
const scale = (c: Rgb, k: number): Rgb => [c[0] * k, c[1] * k, c[2] * k];

export const SCONCES: readonly { x: number; z: number; nx: number; nz: number }[] = [
  ...[6.75, 2.45, 0.55, -1.0, -4.45].map((z) => ({ x: ROOM.east, z, nx: -1, nz: 0 })),
  ...[4.45].map((x) => ({ x, z: ROOM.north, nx: 0, nz: 1 })),
  ...[-5.5, -3.7, 0.62, 3.05, 6.4].map((z) => ({ x: ROOM.west, z, nx: 1, nz: 0 })),
  ...[-0.4, 4.7].map((x) => ({ x, z: ROOM.south, nx: 0, nz: -1 })),
];
export const SCONCE_Y = FLOOR_Y + 1.78;

export const WINDOWS: readonly {
  x: number;
  z: number;
  nx: number;
  nz: number;
  w: number;
}[] = [
  { x: ROOM.east, z: -0.35, nx: -1, nz: 0, w: 1.35 },
  { x: ROOM.east, z: -5.75, nx: -1, nz: 0, w: 1.35 },
  { x: 2.2, z: ROOM.south, nx: 0, nz: -1, w: 1.5 },
  { x: ROOM.west, z: -2.2, nx: 1, nz: 0, w: 1.35 },
  { x: ROOM.west, z: 4.75, nx: 1, nz: 0, w: 1.35 },
];
export const WINDOW = { y: FLOOR_Y + 2.52, h: 0.74 } as const;

/** The name of the house hangs between the darts and the cues. */
export const NAME_Y = FLOOR_Y + 2.33;
export const NAME_Z = 0.82;
export const RING_Y = FLOOR_Y + 1.82;

/** Festoon of small bulbs: posts to the south wall, and across the front of the bar. */
export const BULBS: readonly Rgb[] = (() => {
  const out: Rgb[] = [];
  const swag = (a: Rgb, b: Rgb, n: number, sag: number): void => {
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n;
      const mix = (k: 0 | 1 | 2) => a[k] + (b[k] - a[k]) * t;
      out.push([mix(0), mix(1) - sag * 4 * t * (1 - t), mix(2)]);
    }
  };
  const y = CEILING_Y - 0.34;
  swag([-3.5, y, 8.1], [-3.5, y, 3.3], 9, 0.24);
  swag([-3.5, y, 3.3], [-3.5, y, -2.9], 11, 0.3);
  swag([-3.5, y, -2.9], [-0.4, y, -4.6], 7, 0.2);
  swag([-0.4, y, -4.6], [2.6, y, -4.6], 6, 0.2);
  swag([2.6, y, -4.6], [5.4, y, -4.6], 6, 0.2);
  return out;
})();

function lamps(): Lamp[] {
  const out: Lamp[] = [];
  const add = (
    x: number,
    y: number,
    z: number,
    c: Rgb,
    soft: number,
    reach: number,
    dir?: Rgb,
  ): void => {
    out.push(dir ? { x, y, z, c, soft, reach, dir } : { x, y, z, c, soft, reach });
  };
  for (const s of SLOTS) {
    const t = TABLES[s];
    for (const dx of t.lamps) {
      const c = scale(WARM, t.kind === 'snooker' ? 2.5 : 3.1);
      out.push({ x: t.x + dx, y: LAMP_Y - 0.02, z: t.z, c, soft: 0.05, reach: 6, cone: true });
    }
    // The cloth throws some of its colour back up.
    const cloth: Record<string, Rgb> = {
      eight: [0.05, 0.2, 0.26],
      nine: [0.24, 0.06, 0.2],
      snooker: [0.05, 0.22, 0.09],
    };
    for (const dx of [-0.75, 0.75])
      add(t.x + dx, 0.05, t.z, scale(cloth[s]!, 1.5), 0.6, 4.5, [0, 1, 0]);
  }
  for (const s of SCONCES) {
    const [x, z] = [s.x + s.nx * 0.13, s.z + s.nz * 0.13];
    add(x, SCONCE_Y + 0.12, z, [0.42, 0.19, 0.07], 0.035, 3.6);
    add(x, SCONCE_Y - 0.1, z, [0.3, 0.135, 0.05], 0.035, 3.2);
  }
  // Light that has been round the room a few times.
  for (const z of [6.2, 1.6, -3]) {
    add(-2.9, 0.75, z, [1.0, 0.58, 0.34], 1.6, 7);
    add(2, 1.75, z, [0.42, 0.21, 0.13], 1.4, 6);
  }
  // The name in red, the umbrella, the coupe by the bar and the sign over the door.
  const W = ROOM.west + 0.13;
  for (let i = 0; i < 6; i++)
    add(W, NAME_Y + 0.14, NAME_Z - 1.05 + i * 0.42, [0.5, 0.04, 0.025], 0.05, 5);
  for (const z of [1.25, 1.75]) add(ROOM.east - 0.13, RING_Y, z, [0.34, 0.19, 0.05], 0.05, 4);
  add(BAR.x + BAR.width / 2 + 0.42, FLOOR_Y + 2.36, ROOM.north + 0.13, [0.06, 0.3, 0.27], 0.05, 3);
  for (const x of [-3.4, -2.6])
    add(x, FLOOR_Y + 2.5, ROOM.south - 0.13, [0.03, 0.27, 0.24], 0.05, 3.6);
  // The lamp over the foosball table, on the floor round it.
  add(FOOSBALL.x, FLOOR_Y + 1.75, FOOSBALL.z, [0.75, 0.52, 0.28], 0.08, 2.6, [0, -1, 0]);
  // The reading lamp and the little lamp over the dart board.
  add(READING_LAMP.x + 0.05, FLOOR_Y + 1.5, READING_LAMP.z, [0.62, 0.38, 0.17], 0.08, 3.4);
  add(DARTS.x + 0.42, FLOOR_Y + 2.2, DARTS.z, [0.5, 0.33, 0.16], 0.06, 2.6, [-0.6, -1, 0]);
  // Shelves behind the bar, the strip under its edge and the lamp on it.
  const left = BAR.x - BAR.width / 2;
  for (let i = 0; i < 6; i++) {
    const x = left + (BAR.width * (i + 0.5)) / 6;
    for (const h of [1.25, 1.75]) {
      add(x, FLOOR_Y + h, BAR.back + 0.42, [0.34, 0.17, 0.06], 0.06, 3.6);
    }
    add(x, FLOOR_Y + 0.98, BAR.front + 0.12, [0.17, 0.075, 0.02], 0.03, 1.8);
  }
  add(BAR.x + 2.3, FLOOR_Y + 1.42, BAR.front - 0.35, [0.3, 0.17, 0.07], 0.05, 3);
  add(JUKEBOX.x - 0.5, FLOOR_Y + 1.0, JUKEBOX.z, [0.55, 0.2, 0.16], 0.12, 3.8, [-1, 0, 0]);
  add(JUKEBOX.x - 0.38, FLOOR_Y + 0.8, JUKEBOX.z - 0.6, [0.2, 0.05, 0.07], 0.06, 2);
  add(JUKEBOX.x - 0.38, FLOOR_Y + 0.8, JUKEBOX.z + 0.6, [0.2, 0.05, 0.07], 0.06, 2);
  add(PHONE.x, FLOOR_Y + 2.02, PHONE.z + 0.1, [0.5, 0.33, 0.16], 0.06, 3.2);
  add(PHONE.x, FLOOR_Y + 2.3, PHONE.z + 0.72, [0.3, 0.2, 0.1], 0.08, 2.6, [0, 0, 1]);
  add(CHALKBOARD.x, FLOOR_Y + 2.36, ROOM.north + 0.42, [0.5, 0.31, 0.14], 0.08, 2.6, [0, -1, -0.5]);
  for (const w of WINDOWS) {
    const [x, z] = [w.x + w.nx * 0.12, w.z + w.nz * 0.12];
    const along = w.nx ? [0, 1] : [1, 0];
    for (const k of [-0.4, 0.4]) {
      add(x + along[0]! * k, WINDOW.y, z + along[1]! * k, [0.075, 0.13, 0.24], 0.12, 5, [
        w.nx,
        -0.7,
        w.nz,
      ]);
    }
  }
  BULBS.forEach(([x, y, z], i) => {
    if (i % 2 === 0) add(x, y - 0.04, z, [0.085, 0.05, 0.02], 0.03, 2.2);
  });
  for (const b of BANQUETTES) {
    for (const k of b.length > 2 ? [-0.75, 0.75] : [0]) {
      add(ROOM.east - 0.98, FLOOR_Y + 0.83, b.z + k, [0.1, 0.05, 0.015], 0.02, 1.7);
    }
  }
  for (const x of [LEDGE.x - 1, LEDGE.x + 0.9]) {
    add(x, FLOOR_Y + 1.22, ROOM.south - 0.16, [0.08, 0.04, 0.012], 0.02, 1.5);
  }
  return out;
}

export const LAMPS: readonly Lamp[] = lamps();

const smooth = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** How much of a table lamp gets past the table on its way down to a point under the cloth. */
function past(l: Lamp, x: number, y: number, z: number): number {
  if (y > -0.02) return 1;
  const t = TABLES[SLOTS.find((s) => Math.abs(TABLES[s].z - l.z) < 0.01)!];
  const k = l.y / (l.y - y);
  const out = Math.max(
    Math.abs(l.x + (x - l.x) * k - t.x) - t.hx,
    Math.abs(l.z + (z - l.z) * k - t.z) - t.hz,
  );
  return smooth(-0.05, 0.07, out);
}

/** Direction the light mostly comes from, added up while the light itself is. */
export const mainDir: Rgb = [0, 0, 0];

/**
 * Light that reaches a point with this normal. `wrap` lets it creep round the edge, which
 * looks right on small round things.
 */
export function lightAt(
  x: number,
  y: number,
  z: number,
  nx: number,
  ny: number,
  nz: number,
  out: Rgb,
  wrap = 0.25,
): Rgb {
  // Bounced light: warm from the boards below, dim from above.
  const up = ny * 0.5 + 0.5;
  out[0] = 0.125 - 0.045 * up;
  out[1] = 0.075 - 0.024 * up;
  out[2] = 0.058 - 0.008 * up;
  mainDir[0] = nx * 0.02;
  mainDir[1] = ny * 0.02;
  mainDir[2] = nz * 0.02;
  for (const l of LAMPS) {
    const dx = l.x - x;
    const dy = l.y - y;
    const dz = l.z - z;
    const d2 = dx * dx + dy * dy + dz * dz;
    if (d2 > l.reach * l.reach) continue;
    const d = Math.sqrt(d2) + 1e-4;
    let k = ((nx * dx + ny * dy + nz * dz) / d + wrap) / (1 + wrap);
    if (k <= 0) continue;
    if (l.cone) {
      const down = dy / d;
      k *= smooth(0.36, 0.6, down) * past(l, x, y, z) + (y > l.y ? 0 : 0.01);
      if (k <= 0) continue;
    } else if (l.dir) {
      const f = -(l.dir[0] * dx + l.dir[1] * dy + l.dir[2] * dz) / d;
      k *= 0.08 + 0.92 * Math.max(0, f);
    }
    const edge = 1 - (d2 / (l.reach * l.reach)) ** 2;
    k *= (edge * edge) / (d2 + l.soft);
    // At table height the light is whiter, or it would turn blue cloth green.
    const table = l.cone === true && y > -0.12;
    out[0] += l.c[0] * k * (table ? 0.4 : 1);
    out[1] += l.c[1] * k * (table ? 0.54 : 1);
    out[2] += l.c[2] * k * (table ? 0.76 : 1);
    const w = (k * (l.c[0] + l.c[1] + l.c[2])) / d;
    mainDir[0] += dx * w;
    mainDir[1] += dy * w;
    mainDir[2] += dz * w;
  }
  return out;
}
