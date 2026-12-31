import { expect, it } from 'vitest';
import { frame, teams } from './botHelp';

it('hard beats easy in at least 8 of 10 frames of 8-ball', { timeout: 200_000 }, () => {
  let wins = 0;
  for (let i = 0; i < 10; i++) {
    const hard = i % 2;
    const r = frame(
      { game: '8-ball', bestOf: 1, teams: teams(2) },
      hard ? ['easy', 'hard'] : ['hard', 'easy'],
      100 + i,
    );

    if (r.winner === hard) wins++;
  }
  expect(wins).toBeGreaterThanOrEqual(8);
});
