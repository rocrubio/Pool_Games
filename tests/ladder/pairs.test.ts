import { describe, expect, it } from 'vitest';
import { play, tally } from './help';

const LEVELS = ['easy', 'fair', 'medium', 'strong', 'hard'] as const;

describe('the regulars at foosball', () => {
  it('each against itself scores two goals or more for every dead ball', () => {
    for (const level of LEVELS) {
      const t = tally();
      play(level, level, 1, t);
      console.log(level, level, t);
      expect(t.goals).toBeGreaterThanOrEqual(5);
      expect(t.goals).toBeGreaterThanOrEqual(2 * t.dead);
    }
  }, 900_000);

  it('every other pair produces goals', () => {
    for (const [a, b] of [
      ['medium', 'easy'],
      ['strong', 'easy'],
      ['strong', 'fair'],
      ['hard', 'fair'],
      ['hard', 'medium'],
    ] as const) {
      const t = tally();
      play(a, b, 2, t, 3);
      expect(t.goals).toBeGreaterThanOrEqual(3);
    }
  }, 900_000);
});
