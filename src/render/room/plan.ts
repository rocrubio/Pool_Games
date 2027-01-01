import type { TableKind } from '../../physics/table';
import type { RackKind } from '../../rules/racks';
import type { Station } from '../station';

// Room coordinates: x runs east along the tables, z runs south, y is up with the cloth at 0.
// The bar is on the north wall, the brick wall with the neon on the east side.

export const FLOOR_Y = -0.82;
/** Eye height of somebody standing, above the cloth. */
export const EYE = 1.62 + FLOOR_Y;
export const ROOM = { west: -5.5, east: 5.5, north: -7.4, south: 8.2, height: 3.1 } as const;
export const CEILING_Y = FLOOR_Y + ROOM.height;
/** Lower edge of the lamps above the tables. */
export const LAMP_Y = 1.1;

export type Slot = 'eight' | 'nine' | 'snooker';
export interface Spot {
  x: number;
  z: number;
}
export interface TablePlace extends Spot {
  kind: TableKind;
  cloth: string;
  /** Outer size, half. */
  hx: number;
  hz: number;
  lamps: readonly number[];
}

export const TABLES: Record<Slot, TablePlace> = {
  eight: { x: 1.7, z: 4.9, kind: 'pool', cloth: '#0b5a78', hx: 1.47, hz: 0.84, lamps: [-0.7, 0.7] },
  nine: { x: 1.7, z: 1.5, kind: 'pool', cloth: '#4a2247', hx: 1.47, hz: 0.84, lamps: [-0.7, 0.7] },
  snooker: {
    x: 1.3,
    z: -2.1,
    kind: 'snooker',
    cloth: '#0b5f38',
    hx: 1.98,
    hz: 1.09,
    lamps: [-1.2, 0, 1.2],
  },
};
export const SLOTS = Object.keys(TABLES) as Slot[];

/** Which table a game is played on. */
export const slotFor = (game: RackKind): Slot =>
  game === 'snooker' ? 'snooker' : game === '9-ball' || game === 'cutthroat' ? 'nine' : 'eight';

/** A block of furniture: centre, half size on the floor, and height above the floor. */
export interface Block extends Spot {
  hx: number;
  hz: number;
  h: number;
  /** Where it leads when clicked. */
  place?: Station;
}

export const BAR = { x: -0.9, width: 5.6, front: -5.1, back: -7.4 } as const;
export const JUKEBOX = { x: 5.02, z: -0.35 } as const;
export const PHONE = { x: -4.72, z: -6.86 } as const;
export const CHALKBOARD = { x: 3.35, z: ROOM.north } as const;
export const CUE_RACK = { x: ROOM.west, z: 1.7 } as const;
export const POSTS: readonly Spot[] = [
  { x: -3.5, z: 3.3 },
  { x: -3.5, z: -2.9 },
];
export const BANQUETTES = [
  { z: 4.9, length: 3 },
  { z: 1.5, length: 1.7 },
  { z: -2.7, length: 3 },
] as const;
export const HIGH_TABLES: readonly Spot[] = [{ x: -4.75, z: -2.05 }];
export const LEDGE = { x: 2.2, width: 3.6 } as const;
export const DARTS = { x: ROOM.west, z: -0.42 } as const;
/** The foosball table in the open part of the west half, long side north to south. */
export const FOOSBALL = { x: -1.85, z: 4.2, turn: Math.PI / 2 } as const;
/** The reading corner: a leather chair, a little table, a lamp and a bookcase under the window. */
export const ARMCHAIR = { x: -4.82, z: 3.62, turn: 1.95 } as const;
export const SIDE_TABLE = { x: -4.72, z: 4.38 } as const;
export const BOOKCASE = { x: ROOM.west + 0.17, z: 5.15, width: 1.3, h: 1.42 } as const;
export const READING_LAMP = { x: -5.2, z: 4.2 } as const;
/** The notice board on its two legs, by the way in. Its face looks east. */
export const NOTICE = { x: -1.3, z: 7, w: 0.84 } as const;
/** A full-length mirror. `low` is its lower edge above the floor. */
export const MIRROR = { x: ROOM.west + 0.055, z: -4.6, w: 0.96, h: 1.96, low: 0.14 } as const;

/** A round thing on the floor that nobody can walk through. */
export interface Round extends Spot {
  r: number;
}
export const BAR_STOOLS: readonly Spot[] = [-3.25, -2.45, -0.45, 0.55, 1.3].map((x) => ({
  x,
  z: BAR.front + 0.42,
}));
export const LEDGE_STOOLS: readonly Spot[] = [-1.15, -0.45, 0.45, 1.2].map((x) => ({
  x: LEDGE.x + x,
  z: ROOM.south - 0.52,
}));
export const HIGH_STOOLS: readonly Spot[] = HIGH_TABLES.flatMap((t) => [
  { x: t.x + 0.55, z: t.z + 0.3 },
  { x: t.x + 0.08, z: t.z - 0.62 },
]);
export const LOW_TABLES: readonly Spot[] = BANQUETTES.flatMap((b) =>
  (b.length > 2 ? [-0.75, 0.75] : [0]).map((k) => ({ x: ROOM.east - 0.98, z: b.z + k })),
);
/** Small things that stand about: only walking bothers with them. */
export const ROUNDS: readonly Round[] = [
  ...[...BAR_STOOLS, ...LEDGE_STOOLS, ...HIGH_STOOLS].map((p) => ({ ...p, r: 0.21 })),
  ...LOW_TABLES.map((p) => ({ ...p, r: 0.27 })),
  { x: 4.95, z: 7.05, r: 0.3 },
  { x: 4.95, z: -6.75, r: 0.3 },
  { x: -5.05, z: 7.65, r: 0.3 },
  { x: -5.05, z: 6.75, r: 0.24 },
  { x: -4.1, z: 7.85, r: 0.14 },
  { ...READING_LAMP, r: 0.14 },
];

const table = (slot: Slot, place: Station): Block => {
  const t = TABLES[slot];
  return { x: t.x, z: t.z, hx: t.hx, hz: t.hz, h: 0.87, place };
};

/** Everything a camera must stay out of. */
export const BLOCKS: readonly Block[] = [
  table('eight', '8-ball'),
  table('nine', '9-ball'),
  table('snooker', 'snooker'),
  { x: FOOSBALL.x, z: FOOSBALL.z, hx: 0.72, hz: 0.75, h: 1.1, place: 'foosball' },
  { x: ROOM.west + 0.08, z: DARTS.z, hx: 0.12, hz: 0.45, h: 2.3, place: 'darts' },
  { x: BAR.x, z: (BAR.front + BAR.back) / 2, hx: BAR.width / 2, hz: 1.15, h: 2.5, place: 'bar' },
  { ...JUKEBOX, hx: 0.42, hz: 0.5, h: 1.6, place: 'jukebox' },
  { ...PHONE, hx: 0.56, hz: 0.52, h: 2.45, place: 'online' },
  { x: CHALKBOARD.x, z: ROOM.north + 0.05, hx: 0.75, hz: 0.08, h: 2.3, place: 'stats' },
  { x: ROOM.west + 0.08, z: CUE_RACK.z, hx: 0.12, hz: 0.75, h: 2.1, place: 'cue' },
  { x: MIRROR.x, z: MIRROR.z, hx: 0.09, hz: MIRROR.w / 2 + 0.1, h: 2.24, place: 'you' },
  { x: NOTICE.x, z: NOTICE.z, hx: 0.08, hz: NOTICE.w / 2, h: 1.8, place: 'notice' },
  { x: ARMCHAIR.x, z: ARMCHAIR.z, hx: 0.42, hz: 0.42, h: 1.02 },
  { x: SIDE_TABLE.x, z: SIDE_TABLE.z, hx: 0.2, hz: 0.2, h: 0.56 },
  { x: BOOKCASE.x, z: BOOKCASE.z, hx: 0.17, hz: BOOKCASE.width / 2, h: BOOKCASE.h },
  ...POSTS.map((p) => ({ ...p, hx: 0.1, hz: 0.1, h: ROOM.height })),
  ...BANQUETTES.map((b) => ({ x: ROOM.east - 0.33, z: b.z, hx: 0.34, hz: b.length / 2, h: 1.05 })),
  ...HIGH_TABLES.map((p) => ({ ...p, hx: 0.32, hz: 0.32, h: 1.08 })),
  { x: LEDGE.x, z: ROOM.south - 0.15, hx: LEDGE.width / 2, hz: 0.15, h: 1.1 },
];

export interface Pose {
  at: readonly [number, number, number];
  look: readonly [number, number, number];
  fov: number;
}

/** Looks down at a table from its long side, as if leaning over it. */
function over(slot: Slot): Pose {
  const t = TABLES[slot];
  const k = t.kind === 'snooker' ? 1.36 : 1;
  const tilt = (52 * Math.PI) / 180;
  const d = 1.72 * k;
  const look = [t.x - 0.14 * k, 0, t.z + 0.03 * k] as const;
  return {
    at: [look[0], d * Math.sin(tilt), look[2] + d * Math.cos(tilt)],
    look,
    fov: 45,
  };
}

/** Camera poses in room coordinates. The cue lies on whichever table is in use. */
export const POSES: Record<Exclude<Station, 'cue' | 'hub'>, Pose> = {
  '8-ball': over('eight'),
  cutthroat: over('nine'),
  '9-ball': over('nine'),
  snooker: over('snooker'),
  darts: { at: [-2.5, 0.72, 0.65], look: [-5.4, 0.72, -0.75], fov: 44 },
  foosball: { at: [-0.35, 0.95, 5.35], look: [-1.75, -0.2, 3.85], fov: 46 },
  online: { at: [-3.45, EYE - 0.12, -4.45], look: [-4.12, 0.42, -7.2], fov: 50 },
  jukebox: { at: [2.42, 0.5, -0.5], look: [5.0, -0.34, -0.35], fov: 48 },
  stats: { at: [3.35, EYE, -5.05], look: [3.35, 0.72, -7.4], fov: 46 },
  bar: { at: [0.02, EYE - 0.1, -4.2], look: [0.78, 0.28, -6.35], fov: 46 },
  you: { at: [-2.28, 0.34, -3.6], look: [-4.7, 0.02, -5.05], fov: 46 },
  notice: { at: [0.5, EYE - 0.1, 7], look: [-1.3, 0.48, 6.55], fov: 46 },
};

/** Where you stand when you come in, and how you look about from there. */
export const START = { x: 3.1, z: 7.15, turn: -2.12, pitch: -0.07 } as const;
/**
 * Where the people of a room come in, in the order they joined: a line off to the side of the way
 * they look, so that nobody has another's head in front of them.
 */
export const ARRIVALS = [START, { x: 3.55, z: 6.2 }, { x: 3.6, z: 5.15 }, { x: 3.65, z: 4.1 }].map(
  ({ x, z }) => ({ x, z, turn: START.turn }),
);
export const WALK_FOV = 52;
/** What somebody standing at this point with this heading sees. Pitch is up. */
export function sight(p: { x: number; z: number; turn: number; pitch: number }, y = EYE): Pose {
  const flat = 3 * Math.cos(p.pitch);
  return {
    at: [p.x, y, p.z],
    look: [p.x + Math.sin(p.turn) * flat, y + 3 * Math.sin(p.pitch), p.z + Math.cos(p.turn) * flat],
    fov: WALK_FOV,
  };
}
/** Where your own figure stands for the mirror, and the one behind the bar. */
export const YOU_SPOT: Stand = { x: -4.62, z: -4.52, turn: 1.25 };
export const KEEPER: Stand = { x: 0.1, z: -6.38, turn: 0 };
/** Where a glass is put down for you, and how high the counter is. */
export const SERVED = { x: 0.06, y: FLOOR_Y + 1.09, z: -5.2 } as const;

/** Where the others see you while you are busy with something. */
export const VISITS: Partial<Record<Station, Stand>> = {
  jukebox: { x: 4.2, z: -0.4, turn: Math.PI / 2 },
  darts: { x: -3, z: DARTS.z, turn: -Math.PI / 2 },
  foosball: { x: -0.85, z: 4.2, turn: -Math.PI / 2 },
  stats: { x: 3.35, z: -6.1, turn: Math.PI },
  bar: { x: 0.05, z: -4.15, turn: Math.PI },
  you: YOU_SPOT,
  notice: { x: -0.55, z: 7, turn: -Math.PI / 2 },
};

/** Close over the cloth, relative to the table in use. */
const CUE_POSE: Pose = { at: [-0.22, 0.72, 0.98], look: [-0.04, -0.12, 0.16], fov: 46 };
/** The cue on the table: tip and butt end. */
export const CUE_LIES = { tip: [-0.72, 0.034, -0.43], butt: [0.62, 0.034, 0.17] } as const;

export function poseOf(place: Station, slot: Slot): Pose {
  if (place === 'hub') return sight(START);
  if (place !== 'cue') return POSES[place];
  const { x, z } = TABLES[slot];
  const move = ([a, b, c]: Pose['at']): Pose['at'] => [a + x, b, c + z];
  return { at: move(CUE_POSE.at), look: move(CUE_POSE.look), fov: CUE_POSE.fov };
}

/** The open aisle on the west side; long glides bend through it. */
export const AISLE_X = -1.85;

/** Whether the curved way from a to b with this middle point keeps out of everything tall. */
function open(a: Pose['at'], m: Pose['at'], b: Pose['at']): boolean {
  for (let i = 1; i < 24; i++) {
    const t = i / 24;
    const at = (k: 0 | 1 | 2): number =>
      (1 - t) ** 2 * a[k] + 2 * t * (1 - t) * m[k] + t * t * b[k];
    const [x, y, z] = [at(0), at(1), at(2)];
    for (const k of BLOCKS) {
      if (y > FLOOR_Y + k.h + 0.06) continue;
      if (Math.abs(x - k.x) < k.hx + 0.12 && Math.abs(z - k.z) < k.hz + 0.12) return false;
    }
  }
  return true;
}

/** Middle control point of the glide between two places: round the tables if that works. */
export function bend(a: Pose['at'], b: Pose['at']): [number, number, number] {
  const mid: [number, number, number] = [
    (a[0] + b[0]) / 2,
    Math.max(EYE, (a[1] + b[1]) / 2),
    (a[2] + b[2]) / 2,
  ];
  const aisle = 2 * AISLE_X - mid[0];
  const ways = Math.abs(a[2] - b[2]) > 4 ? [aisle, mid[0]] : [mid[0], aisle];
  for (const x of [...ways, -1, 1, 3, -4, 4.5])
    for (const dz of [0, 1.5, -1.5, 3, -3])
      if (open(a, [x, mid[1], mid[2] + dz], b)) return [x, mid[1], mid[2] + dz];
  return [ways[0]!, mid[1], mid[2]];
}

/** How near you must be to use something, from its edge. */
const REACH = 1.05;
/** What somebody standing here could use: close by, and more or less in front. */
export function within(p: { x: number; z: number; turn: number }): Station | undefined {
  let best = Infinity;
  let found: Station | undefined;
  for (const b of BLOCKS) {
    if (!b.place) continue;
    const dx = Math.min(b.x + b.hx, Math.max(b.x - b.hx, p.x)) - p.x;
    const dz = Math.min(b.z + b.hz, Math.max(b.z - b.hz, p.z)) - p.z;
    const gap = Math.hypot(dx, dz);
    const ahead = gap < 1e-6 ? 1 : (dx * Math.sin(p.turn) + dz * Math.cos(p.turn)) / gap;
    if (gap > REACH || ahead < 0.35) continue;
    const cost = gap + (1 - ahead) * 0.8;
    if (cost < best) [best, found] = [cost, b.place];
  }
  return found;
}

/** Keeps a camera inside the room and above the furniture. */
export function keepClear(p: { x: number; y: number; z: number }, margin = 0.22): void {
  p.x = Math.min(ROOM.east - margin, Math.max(ROOM.west + margin, p.x));
  p.z = Math.min(ROOM.south - margin, Math.max(ROOM.north + margin, p.z));
  p.y = Math.max(FLOOR_Y + 0.25, p.y);
  for (const b of BLOCKS) {
    const dx = Math.abs(p.x - b.x) - b.hx;
    const dz = Math.abs(p.z - b.z) - b.hz;
    const out = Math.max(dx, dz);
    if (out > margin) continue;
    const top = FLOOR_Y + b.h + 0.12;
    if (p.y > top) continue;
    if (b.h < 1.2) {
      // Rises smoothly while getting closer, so there is no step.
      const k = Math.min(1, (margin - out) / margin);
      p.y = Math.max(p.y, p.y + (top - p.y) * k);
      continue;
    }
    // Out by the nearest side that is still in the room.
    const x = b.x + (Math.sign(p.x - b.x) || 1) * (b.hx + margin);
    const z = b.z + (Math.sign(p.z - b.z) || 1) * (b.hz + margin);
    const fitsX = x > ROOM.west + margin && x < ROOM.east - margin;
    const fitsZ = z > ROOM.north + margin && z < ROOM.south - margin;
    if (fitsX && (dx > dz || !fitsZ)) p.x = x;
    else if (fitsZ) p.z = z;
    else p.x = b.x - Math.sign(b.x) * (b.hx + margin);
  }
}

export interface Stand extends Spot {
  /** Heading: 0 looks south, a quarter turn looks east. */
  turn: number;
}
/** Where the regulars spend the evening. */
export const HOMES = {
  easy: { x: 4.3, z: -1.13, turn: 0.75 },
  fair: { x: -1.35, z: -4.76, turn: 0.15 },
  medium: { x: -0.75, z: 1.15, turn: 1.35 },
  strong: { x: 2.35, z: -5.1, turn: -0.75 },
  hard: { x: 3.95, z: -3.35, turn: -0.85 },
} as const satisfies Record<string, Stand>;

/** Places beside a table for people waiting for their turn, best first. */
export function besideTable(slot: Slot): Stand[] {
  const t = TABLES[slot];
  const dz = t.hz + 0.72;
  const spots = [
    [0.75, -dz],
    [0.75, dz],
    [-0.7, -dz],
    [-0.7, dz],
    [0, -dz],
    [0, dz],
  ] as const;
  return spots.map(([x, z]) => ({ x: t.x + x, z: t.z + z, turn: Math.atan2(-x, -z) }));
}

// --- where a glass can stand ------------------------------------------------------------------

/** A top to put a glass on, never a game table: a strip, or a round one with radius `r`. */
export type Surface = { y: number } & (
  { x: number; z: number; r: number } | { west: number; east: number; north: number; south: number }
);

/** Heights are of the tops themselves. */
export const SURFACES: readonly Surface[] = [
  // The bar counter, on the customers' side.
  {
    y: FLOOR_Y + 1.09,
    west: BAR.x - BAR.width / 2 + 0.15,
    east: BAR.x + BAR.width / 2 - 0.15,
    north: BAR.front - 0.34,
    south: BAR.front - 0.08,
  },
  // The ledge on the south wall.
  {
    y: FLOOR_Y + 1.122,
    west: LEDGE.x - LEDGE.width / 2 + 0.1,
    east: LEDGE.x + LEDGE.width / 2 - 0.1,
    north: ROOM.south - 0.25,
    south: ROOM.south - 0.1,
  },
  ...HIGH_TABLES.map((p) => ({ ...p, y: FLOOR_Y + 1.08, r: 0.23 })),
  ...LOW_TABLES.map((p) => ({ ...p, y: FLOOR_Y + 0.74, r: 0.21 })),
  { ...SIDE_TABLE, y: FLOOR_Y + 0.53, r: 0.15 },
];

/** How far somebody can stretch for a glass, across the floor. */
export const ARM = 1.05;
/** Glasses keep this much from each other. */
const APART = 0.085;

type Point = { x: number; y: number; z: number };

const clampTo = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));

/** The places on a top, nearest to somebody first. */
function spotsOn(s: Surface, from: Spot): Point[] {
  const out: Point[] = [];
  if ('r' in s) {
    for (const r of [s.r * 0.75, s.r * 0.25])
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * 2 * Math.PI;
        out.push({ x: s.x + r * Math.cos(a), y: s.y, z: s.z + r * Math.sin(a) });
      }
  } else {
    const [x, z] = [clampTo(from.x, s.west, s.east), clampTo(from.z, s.north, s.south)];
    for (let i = 0; i <= 12; i++)
      for (const side of i ? [-1, 1] : [1]) {
        const along = x + side * i * APART * 1.1;
        if (along >= s.west && along <= s.east) out.push({ x: along, y: s.y, z });
      }
  }
  const gap = (p: Point): number => Math.hypot(p.x - from.x, p.z - from.z);
  return out.sort((a, b) => gap(a) - gap(b));
}

/** The nearest free spot within reach of somebody, if there is one. */
export function freeSpot(from: Spot, taken: readonly Point[]): Point | undefined {
  let best: Point | undefined;
  let near = ARM;
  for (const s of SURFACES) {
    const free = spotsOn(s, from).find((p) =>
      taken.every((g) => Math.abs(g.y - p.y) > 0.05 || Math.hypot(g.x - p.x, g.z - p.z) >= APART),
    );
    if (!free) continue;
    const gap = Math.hypot(free.x - from.x, free.z - from.z);
    if (gap <= near) [best, near] = [free, gap];
  }
  return best;
}

/** Whether a glass could really stand here: for what other people tell us. */
export const onSurface = ({ x, y, z }: Point): boolean =>
  SURFACES.some(
    (s) =>
      Math.abs(y - s.y) < 0.01 &&
      ('r' in s
        ? Math.hypot(x - s.x, z - s.z) <= s.r + 0.01
        : x >= s.west - 0.01 && x <= s.east + 0.01 && z >= s.north - 0.01 && z <= s.south + 0.01),
  );
