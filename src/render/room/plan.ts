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
  game === 'snooker' ? 'snooker' : game === '9-ball' ? 'nine' : 'eight';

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
export const HIGH_TABLES: readonly Spot[] = [
  { x: -4.75, z: -0.9 },
  { x: -4.75, z: 4.6 },
];
export const LEDGE = { x: 2.2, width: 3.6 } as const;

const table = (slot: Slot, place: Station): Block => {
  const t = TABLES[slot];
  return { x: t.x, z: t.z, hx: t.hx, hz: t.hz, h: 0.87, place };
};

/** Everything a camera must stay out of. */
export const BLOCKS: readonly Block[] = [
  table('eight', '8-ball'),
  table('nine', '9-ball'),
  table('snooker', 'snooker'),
  { x: BAR.x, z: (BAR.front + BAR.back) / 2, hx: BAR.width / 2, hz: 1.15, h: 2.5 },
  { ...JUKEBOX, hx: 0.42, hz: 0.5, h: 1.6, place: 'jukebox' },
  { ...PHONE, hx: 0.56, hz: 0.52, h: 2.45, place: 'online' },
  { x: CHALKBOARD.x, z: ROOM.north + 0.05, hx: 0.75, hz: 0.08, h: 2.3, place: 'stats' },
  { x: ROOM.west + 0.08, z: CUE_RACK.z, hx: 0.12, hz: 0.75, h: 2.1, place: 'cue' },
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
export const POSES: Record<Exclude<Station, 'cue'>, Pose> = {
  hub: { at: [-2.05, EYE, 7.55], look: [1.0, 0.28, 0.6], fov: 50 },
  '8-ball': over('eight'),
  cutthroat: over('eight'),
  '9-ball': over('nine'),
  snooker: over('snooker'),
  online: { at: [-3.45, EYE - 0.12, -4.45], look: [-4.12, 0.42, -7.2], fov: 50 },
  jukebox: { at: [2.42, 0.5, -0.5], look: [5.0, -0.34, -0.35], fov: 48 },
  stats: { at: [3.35, EYE, -5.05], look: [3.35, 0.72, -7.4], fov: 46 },
};

/** Close over the cloth, relative to the table in use. */
export const CUE_POSE: Pose = { at: [-0.22, 0.72, 0.98], look: [-0.04, -0.12, 0.16], fov: 46 };
/** The cue on the table: tip and butt end. */
export const CUE_LIES = { tip: [-0.72, 0.034, -0.43], butt: [0.62, 0.034, 0.17] } as const;

export function poseOf(place: Station, slot: Slot): Pose {
  if (place !== 'cue') return POSES[place];
  const { x, z } = TABLES[slot];
  const move = ([a, b, c]: Pose['at']): Pose['at'] => [a + x, b, c + z];
  return { at: move(CUE_POSE.at), look: move(CUE_POSE.look), fov: CUE_POSE.fov };
}

/** The open aisle on the west side; long glides bend through it. */
export const AISLE_X = -1.85;

/** Middle control point of the glide between two places. */
export function bend(a: Pose['at'], b: Pose['at']): [number, number, number] {
  const mid: [number, number, number] = [
    (a[0] + b[0]) / 2,
    Math.max(EYE, (a[1] + b[1]) / 2),
    (a[2] + b[2]) / 2,
  ];
  if (Math.abs(a[2] - b[2]) > 4) mid[0] = 2 * AISLE_X - mid[0];
  return mid;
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
