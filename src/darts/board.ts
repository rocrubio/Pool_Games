import {
  BOARD_RADIUS,
  BULL_RADIUS,
  DOUBLE_INNER,
  DOUBLE_OUTER,
  ORDER,
  OUTER_BULL_RADIUS,
  TREBLE_INNER,
  TREBLE_OUTER,
} from './config';

export interface Point {
  readonly x: number;
  readonly y: number;
}

/** 0 outside the scoring area, 2 is also the inner bull. */
export type Multiplier = 0 | 1 | 2 | 3;

export interface Bed {
  /** 1 to 20, 25 for the bull, 0 for nothing. */
  readonly number: number;
  readonly multiplier: Multiplier;
  readonly value: number;
  /** Short name: "T20", "D16", "5", "25", "Bull", "Miss". */
  readonly name: string;
}

export function bed(number: number, multiplier: Multiplier): Bed {
  if (!number || !multiplier) return { number: 0, multiplier: 0, value: 0, name: 'Miss' };
  const name =
    number === 25
      ? multiplier === 2
        ? 'Bull'
        : '25'
      : `${['', '', 'D', 'T'][multiplier]}${number}`;
  return { number, multiplier, value: number * multiplier, name };
}

/** The same in words, as it is called out. */
export function bedWords(b: Bed): string {
  if (!b.multiplier) return 'No score';
  if (b.number === 25) return b.multiplier === 2 ? 'Bull' : 'Twenty-five';
  return `${['', '', 'Double ', 'Treble '][b.multiplier]}${b.number}`;
}

/** The bed a point belongs to. A wire belongs to the bed on the inner side of it. */
export function bedAt(x: number, y: number): Bed {
  const r = Math.hypot(x, y);
  if (r <= BULL_RADIUS) return bed(25, 2);
  if (r <= OUTER_BULL_RADIUS) return bed(25, 1);
  if (!(r <= DOUBLE_OUTER)) return bed(0, 0);
  const degrees = (Math.atan2(x, y) * 180) / Math.PI;
  const number = ORDER[Math.floor((degrees + 369) / 18) % 20]!;
  if (r > TREBLE_INNER && r <= TREBLE_OUTER) return bed(number, 3);
  return bed(number, r > DOUBLE_INNER ? 2 : 1);
}

/** True while a dart at this point stays in the board. */
export const onBoard = (x: number, y: number): boolean => Math.hypot(x, y) <= BOARD_RADIUS;

/** The middle of a bed. A single is the large one between the treble and the double ring. */
export function spotOf(number: number, multiplier: Multiplier = 1): Point {
  if (number === 25) {
    return { x: 0, y: multiplier === 2 ? 0 : (BULL_RADIUS + OUTER_BULL_RADIUS) / 2 };
  }
  const r =
    multiplier === 3
      ? (TREBLE_INNER + TREBLE_OUTER) / 2
      : multiplier === 2
        ? (DOUBLE_INNER + DOUBLE_OUTER) / 2
        : (TREBLE_OUTER + DOUBLE_INNER) / 2;
  const angle = (ORDER.indexOf(number as (typeof ORDER)[number]) * Math.PI) / 10;
  return { x: r * Math.sin(angle), y: r * Math.cos(angle) };
}
