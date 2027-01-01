import { describe, expect, it } from 'vitest';
import { ladder } from './foosballLadderHelp';

describe('each regular beats the one below more often than not', () => {
  for (const [a, b] of [
    ['strong', 'medium'],
    ['hard', 'strong'],
  ] as const) {
    it(`${a} over ${b}`, () => {
      const r = ladder(a, b, 24);
      expect(r.wins).toBeGreaterThan(r.losses);
    }, 900_000);
  }
});
