import { createRng } from '../physics/dmath';
import { SNOOKER_MARKS, TABLE_SPECS, type TableKind } from '../physics/table';
import { makeBall, type Ball } from '../physics/types';

export type RackKind = '8-ball' | '9-ball' | 'snooker';

/** Keeps racked balls touching without floating-point overlap. */
const GAP = 1e-9;

export const tableFor = (rack: RackKind): TableKind => (rack === 'snooker' ? 'snooker' : 'pool');

export const SNOOKER_COLOURS = { yellow: 16, green: 17, brown: 18, blue: 19, pink: 20, black: 21 };

function shuffle<T>(items: T[], rng: () => number): T[] {
  for (let i = items.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [items[i], items[j]] = [items[j]!, items[i]!];
  }
  return items;
}

/** Ball centres row by row; rows sizes such as [1, 2, 3]. */
function rows(sizes: number[], apexX: number, r: number): { x: number; y: number }[] {
  const d = 2 * r + GAP;
  const step = (d * Math.sqrt(3)) / 2;
  return sizes.flatMap((n, row) =>
    Array.from({ length: n }, (_, i) => ({ x: apexX + row * step, y: (i - (n - 1) / 2) * d })),
  );
}

function rack8(rng: () => number): number[] {
  const solids = shuffle([1, 2, 3, 4, 5, 6, 7], rng);
  const stripes = shuffle([9, 10, 11, 12, 13, 14, 15], rng);
  const corners = shuffle([solids.pop()!, stripes.pop()!], rng);
  const rest = shuffle([...solids, ...stripes], rng);
  return Array.from({ length: 15 }, (_, i) => {
    if (i === 4) return 8;
    if (i === 10) return corners[0]!;
    if (i === 14) return corners[1]!;
    return rest.pop()!;
  });
}

function rack9(rng: () => number): number[] {
  const rest = shuffle([2, 3, 4, 5, 6, 7, 8], rng);
  return Array.from({ length: 9 }, (_, i) => (i === 0 ? 1 : i === 4 ? 9 : rest.pop()!));
}

export function snookerSpots(): Record<keyof typeof SNOOKER_COLOURS, { x: number; y: number }> {
  const half = TABLE_SPECS.snooker.length / 2;
  const baulk = -half + SNOOKER_MARKS.baulkFromCushion;
  // From behind the baulk line looking up the table, yellow is on the right.
  return {
    yellow: { x: baulk, y: -SNOOKER_MARKS.dRadius },
    green: { x: baulk, y: SNOOKER_MARKS.dRadius },
    brown: { x: baulk, y: 0 },
    blue: { x: 0, y: 0 },
    pink: { x: half / 2, y: 0 },
    black: { x: half - SNOOKER_MARKS.blackFromTop, y: 0 },
  };
}

export function rackBalls(kind: RackKind, seed: number): Ball[] {
  const rng = createRng(seed);
  const spec = TABLE_SPECS[tableFor(kind)];
  const r = spec.ballRadius;
  const foot = spec.length / 4;
  if (kind === 'snooker') {
    const spots = snookerSpots();
    const reds = rows([1, 2, 3, 4, 5], spots.pink.x + 2 * r + 0.001, r);
    return [
      makeBall(0, spots.brown.x - 0.1, -SNOOKER_MARKS.dRadius / 2),
      ...reds.map((p, i) => makeBall(i + 1, p.x, p.y)),
      ...Object.entries(SNOOKER_COLOURS).map(([name, id]) => {
        const p = spots[name as keyof typeof spots];
        return makeBall(id, p.x, p.y);
      }),
    ];
  }
  const nine = kind === '9-ball';
  const order = nine ? rack9(rng) : rack8(rng);
  const apex = nine ? foot - (2 * r + GAP) * Math.sqrt(3) : foot;
  const spots = rows(nine ? [1, 2, 3, 2, 1] : [1, 2, 3, 4, 5], apex, r);
  const balls = order.map((id, i) => makeBall(id, spots[i]!.x, spots[i]!.y));
  return [makeBall(0, -foot, 0), ...balls].sort((a, b) => a.id - b.id);
}
