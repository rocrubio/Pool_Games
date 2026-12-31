import { describe, expect, it } from 'vitest';
import type { Level } from '../../src/bots/level';
import { frame, potRate, teams } from './botHelp';

describe('computer players', () => {
  it('each level pots a simple straight shot as often as it should', { timeout: 60_000 }, () => {
    const wanted: [Level, number, number][] = [
      ['easy', 0.4, 0.6],
      ['fair', 0.6, 0.8],
      ['medium', 0.78, 0.93],
      ['strong', 0.9, 0.99],
      ['hard', 0.97, 1],
    ];
    const rates = wanted.map(([level]) => potRate(level, 120));
    wanted.forEach(([level, low, high], i) => {
      expect(rates[i], level).toBeGreaterThanOrEqual(low);
      expect(rates[i], level).toBeLessThanOrEqual(high);
      if (i) expect(rates[i], level).toBeGreaterThan(rates[i - 1]!);
    });
  });
  it.each([
    ['8-ball', 2, 'medium'],
    ['8-ball', 4, 'easy'],
    ['8-ball', 2, 'fair'],
    ['8-ball', 2, 'strong'],
    ['8-ball', 2, 'hard'],
    ['9-ball', 2, 'fair'],
    ['9-ball', 2, 'strong'],
    ['9-ball', 2, 'easy'],
    ['9-ball', 2, 'medium'],
    ['9-ball', 2, 'hard'],
  ] as const)('%s with %i %s bots reaches a winner', { timeout: 120_000 }, (game, n, level) => {
    const r = frame({ game, bestOf: 1, teams: teams(n) }, Array(4).fill(level), 5);

    expect(r.winner).toBeDefined();
    expect(r.slowest).toBeLessThan(3000);
  });
});
