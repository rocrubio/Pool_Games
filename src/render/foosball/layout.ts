/*
 * Where the foosball table stands, where its camera and its people are. Plain numbers only.
 * The table's own space: x along the table as in the physics, y up from the playing floor,
 * z = -y of the physics. Side 0 stands at +z with its goal at -x, side 1 opposite.
 */
import { BARS, barIndex, ROLES, SWING, TABLE, type Role, type Side } from '../../foosball/config';
import type { Bar } from '../../foosball/types';
import { BLOCKS, FLOOR_Y, FOOSBALL, type Pose, type Stand } from '../room/plan';

export interface Place {
  x: number;
  z: number;
  turn: number;
}

/** In the open part of the west half: long side north to south, side 0 stands east. */
export const FOOSBALL_PLACE: Place = FOOSBALL;

/** What nobody walks through: the table with its resting handles, as half sizes in the room. */
export const FOOSBALL_BLOCK = BLOCKS.find((b) => b.place === 'foosball')!;

/** Playing floor above the room's floor, in room coordinates. */
export const PLAY_Y = FLOOR_Y + TABLE.playHeight;

export type Vec = readonly [number, number, number];

export function toRoom([x, y, z]: Vec, place: Place = FOOSBALL_PLACE): [number, number, number] {
  const c = Math.cos(place.turn);
  const s = Math.sin(place.turn);
  return [place.x + c * x + s * z, PLAY_Y + y, place.z - s * x + c * z];
}

/** Where a glass stands on the little shelf at the own end of a side. */
export function shelfSpot(side: Side, place: Place = FOOSBALL_PLACE): [number, number, number] {
  const out = handleSide(side);
  return toRoom([-out * (TABLE.outerLength / 2 + 0.055), 0.01, out * 0.09], place);
}

/** +1 for the side that stands at local +z. */
export const handleSide = (side: Side): 1 | -1 => (side === 0 ? 1 : -1);

export const HANDLE = { gap: 0.03, length: 0.115, radius: 0.019 } as const;

/** Where the wooden grip starts, measured from the middle of the rod to the handle side. */
export const gripStart = (role: Role): number =>
  TABLE.outerWidth / 2 + ROLES[role]!.travel / 2 + HANDLE.gap;

/** How far the rod's other end reaches from the middle of the bar. */
export const rodTail = (role: Role): number =>
  TABLE.outerWidth / 2 + ROLES[role]!.travel / 2 + 0.02;

/** The middle of a bar's grip, in table coordinates, with the bar slid by `s`. */
export function handleAt(bar: number, s: number): Vec {
  const { side, role, x } = BARS[bar]!;
  return [x, SWING.axisHeight, handleSide(side) * (gripStart(role) + HANDLE.length / 2) - s];
}

export type Holding = 'all' | 'defence' | 'attack';

export interface FoosStation {
  /** Where the feet are, in room coordinates. */
  stand: Stand;
  /** Points for the left and right hand on two handles, in room coordinates. */
  left: [number, number, number];
  right: [number, number, number];
  bars: readonly [number, number];
}

/**
 * Where somebody stands and holds on. `holding` is what the seat plays; with all four bars,
 * `roles` says which two are in the hands now (left one first: keeper or defence).
 */
export function stationOf(
  side: Side,
  holding: Holding,
  bars: readonly Bar[] | undefined,
  roles: readonly [Role, Role] = holding === 'defence'
    ? [0, 1]
    : holding === 'attack'
      ? [2, 3]
      : [1, 3],
  place: Place = FOOSBALL_PLACE,
): FoosStation {
  const held = [barIndex(side, roles[0]), barIndex(side, roles[1])] as const;
  const [l, r] = held.map((i) => handleAt(i, bars?.[i]?.s ?? 0)) as [Vec, Vec];
  const out = handleSide(side);
  // Where the bars are on average, not where they are slid to: nobody walks for a slide.
  const x = (BARS[held[0]]!.x + BARS[held[1]]!.x) / 2;
  const far = Math.max(l[2] * out, r[2] * out);
  const [sx, , sz] = toRoom([x, 0, out * Math.max(0.74, far + 0.12)], place);
  return {
    stand: { x: sx, z: sz, turn: (side === 0 ? Math.PI : 0) + place.turn },
    left: toRoom(l, place),
    right: toRoom(r, place),
    bars: held,
  };
}

/** Where the camera is for a side, in table coordinates: leaning over from its long side. */
export const VIEW = { tilt: (71 * Math.PI) / 180, distance: 1.17, fov: 56 } as const;

export function poseFor(side: Side, place: Place = FOOSBALL_PLACE): Pose {
  const out = handleSide(side);
  const look: Vec = [0, 0.03, out * 0.05];
  const at: Vec = [
    0,
    look[1] + VIEW.distance * Math.sin(VIEW.tilt),
    look[2] + out * VIEW.distance * Math.cos(VIEW.tilt),
  ];
  return { at: toRoom(at, place), look: toRoom(look, place), fov: VIEW.fov };
}
