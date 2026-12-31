import { expect, it } from 'vitest';
import { frame, teams } from './botHelp';

it.each([
  ['easy', 15],
  ['fair', 6],
  ['medium', 6],
  ['strong', 6],
  ['hard', 6],
] as const)('%s bots finish snooker with %i reds', { timeout: 200_000 }, (level, reds) => {
  const r = frame(
    { game: 'snooker', bestOf: 1, reds, teams: teams(2) },
    [level, level],
    9,
    600,
    100,
  );

  expect(r.winner).toBeDefined();
  expect(r.slowest).toBeLessThan(3000);
});
