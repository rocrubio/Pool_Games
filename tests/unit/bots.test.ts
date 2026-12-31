import { describe, expect, it } from 'vitest';
import { frame, potRate, teams } from './botHelp';

describe('computer players', () => {
  it(
    'hard pots a simple straight shot at least 95% of the time, easy about half',
    { timeout: 60_000 },
    () => {
      const [hard, medium, easy] = [
        potRate('hard', 60),
        potRate('medium', 60),
        potRate('easy', 100),
      ];
      expect(hard).toBeGreaterThanOrEqual(0.95);
      expect(medium).toBeGreaterThan(easy);
      expect(easy).toBeGreaterThan(0.35);
      expect(easy).toBeLessThan(0.65);
    },
  );
  it.each([
    ['8-ball', 2, 'medium'],
    ['8-ball', 4, 'easy'],
    ['9-ball', 2, 'easy'],
    ['9-ball', 2, 'medium'],
    ['9-ball', 2, 'hard'],
    ['cutthroat', 3, 'easy'],
    ['cutthroat', 3, 'medium'],
    ['cutthroat', 3, 'hard'],
  ] as const)('%s with %i %s bots reaches a winner', { timeout: 120_000 }, (game, n, level) => {
    const r = frame({ game, bestOf: 1, teams: teams(n) }, Array(4).fill(level), 5);

    expect(r.winner).toBeDefined();
    expect(r.slowest).toBeLessThan(3000);
  });
});
