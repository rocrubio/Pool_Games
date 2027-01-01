/*
 * Where darts happens in the room. The board's own space: x to the right and y up from the
 * bull, z out from the face towards the thrower, which is what `flightOf` speaks.
 */
import { BULL_HEIGHT, LINE_DISTANCE } from '../../darts/config';
import { DARTS, FLOOR_Y, type Pose, type Stand } from '../room/plan';

/** The face of the board stands this far out from the wall. */
export const FACE = 0.08;

export const BOARD_AT = [DARTS.x + FACE, FLOOR_Y + BULL_HEIGHT, DARTS.z] as const;
/** The throwing line, measured from the face of the board. */
export const LINE_X = DARTS.x + FACE + LINE_DISTANCE;

/** A point of the board's space in room coordinates. */
export const boardToRoom = (x: number, y: number, z = 0): [number, number, number] => [
  BOARD_AT[0] + z,
  BOARD_AT[1] + y,
  BOARD_AT[2] - x,
];

/** Where the thrower stands, facing west, just behind the line. */
export const THROWER: Stand = { x: LINE_X + 0.2, z: DARTS.z + 0.04, turn: -Math.PI / 2 };

/** What the thrower sees: over the hand, at the board. */
export const THROW_POSE: Pose = {
  at: [LINE_X + 0.16, FLOOR_Y + 1.7, DARTS.z],
  look: [BOARD_AT[0], BOARD_AT[1] - 0.04, DARTS.z],
  fov: 26,
};

/**
 * For watching somebody else throw: from behind and to one side, so that the thrower stands on the
 * right of the picture and the whole board shows left of them.
 */
export const WATCH_POSE: Pose = {
  at: [LINE_X + 1.85, FLOOR_Y + 1.98, DARTS.z + 1.05],
  look: [LINE_X - 1.1, FLOOR_Y + 1.36, DARTS.z - 0.13],
  fov: 36,
};

/**
 * The throwing hand in room coordinates. `draw` 0 is held up at the aim, 1 drawn back to the ear;
 * `after` from 0 to 1 is the arm going through once the dart has left.
 */
export function throwingHand(draw: number, after = 0): [number, number, number] {
  const k = Math.min(1, Math.max(0, draw));
  const a = Math.min(1, Math.max(0, after));
  return [
    LINE_X - 0.03 + 0.17 * k * (1 - a) - 0.16 * a,
    FLOOR_Y + 1.62 - 0.03 * k * (1 - a) - 0.08 * a,
    DARTS.z - 0.02,
  ];
}
