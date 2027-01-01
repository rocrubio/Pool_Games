import { bed, type Bed, type Multiplier } from './board';
import { ORDER } from './config';

/** Every bed that scores. */
const BEDS: readonly Bed[] = [
  ...ORDER.flatMap((n) => ([1, 2, 3] as Multiplier[]).map((m) => bed(n, m))),
  bed(25, 1),
  bed(25, 2),
];

/** Doubles that players like to be left on, best first. */
const LIKED = [20, 16, 8, 10, 18, 12, 4, 2, 14, 6, 19, 17, 15, 13, 11, 9, 7, 5, 3, 1, 25];

/** How hard a dart is on the way to the finish. */
const effort = (b: Bed): number =>
  b.number === 25 ? 5 + b.multiplier : ([0, 1, 6, 3][b.multiplier] as number);

/** How awkward a dart is as the last one. */
function lastCost(b: Bed, doubleOut: boolean): number {
  if (!doubleOut) return effort(b) * 10;
  return b.number === 25 ? 12 : LIKED.indexOf(b.number) * 0.5;
}

const found = new Map<string, readonly Bed[] | null>();

function search(score: number, darts: number, doubleOut: boolean): readonly Bed[] | undefined {
  let best: Bed[] | undefined;
  let bestCost = Infinity;
  const take = (setup: Bed[], left: number, cost: number): void => {
    for (const last of BEDS) {
      if (last.value !== left || (doubleOut && last.multiplier !== 2)) continue;
      const total = cost + lastCost(last, doubleOut);
      if (total < bestCost) {
        best = [...setup, last];
        bestCost = total;
      }
    }
  };
  // The fewest darts first; among those the easiest, the biggest dart first.
  take([], score, 0);
  if (!best && darts > 1) {
    for (const a of BEDS) take([a], score - a.value, effort(a));
  }
  if (!best && darts > 2) {
    for (const a of BEDS) {
      for (const b of BEDS) {
        if (b.value > a.value) continue;
        // A tiny extra prefers the larger of two equally easy first darts.
        take([a, b], score - a.value - b.value, effort(a) + effort(b) - a.value / 1000);
      }
    }
  }
  return best;
}

/** A way to finish `score` with the darts left, or undefined if there is none. */
export function checkout(
  score: number,
  darts: number,
  doubleOut: boolean,
): readonly Bed[] | undefined {
  if (!Number.isInteger(score) || score < 1 || score > 180 || darts < 1) return undefined;
  const n = Math.min(darts, 3);
  const key = `${score} ${n} ${doubleOut}`;
  let way = found.get(key);
  if (way === undefined) {
    way = search(score, n, doubleOut) ?? null;
    found.set(key, way);
  }
  return way ?? undefined;
}
