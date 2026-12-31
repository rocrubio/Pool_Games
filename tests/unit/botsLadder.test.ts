import { expect, it } from 'vitest';
import type { Level } from '../../src/bots/level';
import { frame, teams } from './botHelp';

const FRAMES = 4;

it.each<[Level, Level]>([
  ['medium', 'easy'],
  ['strong', 'fair'],
  ['hard', 'medium'],
])('%s clearly beats %s, two levels below', { timeout: 200_000 }, (better, worse) => {
  let wins = 0;
  for (let i = 0; i < FRAMES; i++) {
    const seat = i % 2;
    const levels = seat ? [worse, better] : [better, worse];
    const r = frame({ game: '8-ball', bestOf: 1, teams: teams(2) }, levels, 1000 + i);
    if (r.winner === seat) wins++;
  }
  expect(wins).toBeGreaterThanOrEqual(3);
});
