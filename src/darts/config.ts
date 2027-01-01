// Sizes in metres, times in seconds. On the board x is to the right and y is up from the bull.

/** Radius of the inner bull (12.7 mm across) and of the outer bull (31.8 mm across). */
export const BULL_RADIUS = 0.00635;
export const OUTER_BULL_RADIUS = 0.0159;
export const TREBLE_INNER = 0.099;
export const TREBLE_OUTER = 0.107;
export const DOUBLE_INNER = 0.162;
export const DOUBLE_OUTER = 0.17;
/** Edge of the board itself: a dart inside it stays in, beyond it the dart falls. */
export const BOARD_RADIUS = 0.2255;

/** The numbers clockwise from the top. */
export const ORDER = [
  20, 1, 18, 4, 13, 6, 10, 15, 2, 17, 3, 19, 7, 16, 8, 11, 14, 9, 12, 5,
] as const;

/** Height of the bull above the floor, and the throwing line from the face of the board. */
export const BULL_HEIGHT = 1.73;
export const LINE_DISTANCE = 2.37;

/** Furthest from the bull a hand can point, and the largest error of a release, per axis. */
export const AIM_LIMIT = 0.5;
export const ERROR_LIMIT = 0.3;

export const DARTS_PER_VISIT = 3;
