import { expect, it } from 'vitest';
import { LEVELS } from '../../src/bots/level';
import { frame, teams } from './botHelp';

it.each(LEVELS)('three %s bots finish cutthroat', { timeout: 120_000 }, (level) => {
  const r = frame({ game: 'cutthroat', bestOf: 1, teams: teams(3) }, Array(3).fill(level), 5);

  expect(r.winner).toBeDefined();
  expect(r.slowest).toBeLessThan(3000);
});
