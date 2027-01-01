import type { Level } from '../bots/level';
import { clamp } from '../physics/dmath';
import { bed, spotOf, type Bed, type Point } from './board';
import { checkout } from './checkout';
import { AIM_LIMIT, DARTS_PER_VISIT, ERROR_LIMIT } from './config';
import { activeSide, CRICKET_NUMBERS, isX01, type DartsState } from './match';
import type { Release } from './release';

/**
 * How far each regular scatters, in metres per axis: `loose` when scoring freely, `careful` when a
 * particular bed is wanted, `finish` when going for a double.
 */
export const SCATTER: Record<Level, { loose: number; careful: number; finish: number }> = {
  easy: { loose: 0.086, careful: 0.054, finish: 0.032 },
  fair: { loose: 0.042, careful: 0.029, finish: 0.02 },
  medium: { loose: 0.024, careful: 0.02, finish: 0.0145 },
  strong: { loose: 0.0154, careful: 0.0138, finish: 0.0106 },
  hard: { loose: 0.0106, careful: 0.0097, finish: 0.008 },
};

export interface BotPlan {
  readonly bed: Bed;
  readonly aim: Point;
  readonly scatter: number;
}

const plan = (b: Bed, scatter: number): BotPlan => ({
  bed: b,
  aim: spotOf(b.number, b.multiplier || 1),
  scatter,
});

/** Singles that leave a good double, best leftovers first. */
const LEAVES = [32, 40, 16, 36, 24, 20, 8, 12, 4, 2];

function planX01(s: DartsState, level: Level): BotPlan {
  const { doubleOut } = s.config;
  const sigma = SCATTER[level];
  const score = s.scores[activeSide(s)]!;
  const way = checkout(score, DARTS_PER_VISIT - s.visit.length, doubleOut);
  if (way) {
    const first = way[0]!;
    const finishing = way.length === 1 && doubleOut;
    return plan(first, finishing ? sigma.finish : sigma.careful);
  }
  // Too low for a finish with these darts: leave something good, without going bust.
  if (score <= 62) {
    const left = LEAVES.find((n) => score - n >= 1 && score - n <= 20);
    const single = left ? score - left : Math.max(1, Math.min(20, score - 2));
    return plan(bed(single, 1), sigma.careful);
  }
  // A wide scatter is safest round the bull; a fair one keeps clear of the 1 and 5 on T19.
  if (sigma.loose > 0.045) return plan(bed(25, 2), sigma.loose);
  return plan(bed(sigma.loose > 0.017 ? 19 : 20, 3), sigma.loose);
}

function planCricket(s: DartsState, level: Level): BotPlan {
  const side = activeSide(s);
  const mine = s.marks[side]!;
  const behind = s.scores.some((p, i) => i !== side && p > s.scores[side]!);
  const open = (i: number): boolean => s.marks.some((m, other) => other !== side && m[i]! < 3);
  const scoring = CRICKET_NUMBERS.findIndex((_, i) => mine[i] === 3 && open(i));
  const closing = mine.findIndex((m) => m < 3);
  const i = scoring >= 0 && (behind || closing < 0) ? scoring : Math.max(closing, 0);
  const number = CRICKET_NUMBERS[i]!;
  const sigma = SCATTER[level].careful;
  if (number === 25) return plan(bed(25, 2), sigma);
  // Only a steady hand gains by going for the thin treble.
  return plan(bed(number, sigma < 0.02 ? 3 : 1), sigma);
}

/** What a regular aims at in the present state of the game. */
export function botPlan(s: DartsState, level: Level): BotPlan {
  const { game } = s.config;
  if (isX01(game)) return planX01(s, level);
  if (game === 'cricket') return planCricket(s, level);
  if (game === 'clock') {
    const done = s.scores[activeSide(s)]!;
    return plan(done < 20 ? bed(done + 1, 1) : bed(25, 1), SCATTER[level].careful);
  }
  const t = s.target;
  return plan(t ? bed(t.number, t.multiplier ?? 1) : bed(20, 3), SCATTER[level].careful);
}

/** One throw of a regular. `random` gives values in [0, 1). */
export function botThrow(s: DartsState, level: Level, random: () => number): Release {
  const { aim, scatter } = botPlan(s, level);
  // Box and Muller: two even numbers make a normal scatter in x and y.
  const far = scatter * Math.sqrt(-2 * Math.log(1 - random()));
  const turn = 2 * Math.PI * random();
  const limit = (v: number, max: number): number => clamp(v, -max, max);
  return {
    aim: { x: limit(aim.x, AIM_LIMIT), y: limit(aim.y, AIM_LIMIT) },
    error: {
      x: limit(far * Math.cos(turn), ERROR_LIMIT),
      y: limit(far * Math.sin(turn), ERROR_LIMIT),
    },
  };
}
