import { describe, expect, it } from 'vitest';
import { play, tally } from './foosballLadderHelp';

describe('the strongest regular against the weakest', () => {
  /*
   * "About 8 times in 10", by a sequential probability ratio test of 8 in 10 against 6 in 10, with
   * a one in ten chance of error either way. Undecided after 40 matches, 7 in 10 are asked for.
   */
  it('wins about 8 matches in 10, with two goals or more for every dead ball', () => {
    const t = tally();
    const bound = Math.log(9);
    let ratio = 0;
    for (let k = 0; k < 40 && Math.abs(ratio) < bound; k++) {
      const before = t.wins;
      play('hard', 'easy', k, t);
      ratio += t.wins > before ? Math.log(0.8 / 0.6) : Math.log(0.2 / 0.4);
    }
    console.log('hard easy', t);
    const played = t.wins + t.losses;
    expect(ratio >= bound || (ratio > -bound && t.wins >= 0.7 * played)).toBe(true);
    expect(t.goals).toBeGreaterThanOrEqual(2 * t.dead);
  }, 900_000);
});
