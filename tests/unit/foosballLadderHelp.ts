import { expect, it } from 'vitest';
import type { Level } from '../../src/bots/level';
import { createFoosBot, FoosballMatch, playFoos, type FoosConfig } from '../../src/foosball';

/** Seeds the regulars were not tuned on. */
const SEEDS = 7000;

export interface Tally {
  wins: number;
  losses: number;
  goals: number;
  dead: number;
}

/** One simulated 1v1 match, changing sides from one to the next. */
export function play(a: Level, b: Level, k: number, tally: Tally, goals: FoosConfig['goals'] = 5) {
  const match = FoosballMatch.start(
    { mode: '1v1', goals, games: 1, computer: [true, true] },
    SEEDS + k,
  );
  const side = (k % 2) as 0 | 1;
  const bots = [
    createFoosBot(side, a, SEEDS + k * 31),
    createFoosBot(1 - side, b, SEEDS + k * 57 + 1),
  ];
  for (const e of playFoos(match, bots, 900)) {
    if (e.type === 'dead') tally.dead++;
    if (e.type === 'goal') tally.goals++;
  }
  expect(match.state.winner).toBeDefined();
  if (match.state.winner === side) tally.wins++;
  else tally.losses++;
}

export const tally = (): Tally => ({ wins: 0, losses: 0, goals: 0, dead: 0 });

/**
 * One level against the one below, stopped as soon as one of them leads by 6 matches (at least 8
 * played, at most 30).
 */
export function beats(a: Level, b: Level): void {
  it(`${a} beats ${b} more often than not, with two goals or more for every dead ball`, () => {
    const t = tally();
    for (let k = 0; k < 30; k++) {
      if (k >= 8 && Math.abs(t.wins - t.losses) >= 6) break;
      play(a, b, k, t);
    }
    console.log(a, b, t);
    expect(t.wins).toBeGreaterThan(t.losses);
    expect(t.goals).toBeGreaterThanOrEqual(2 * t.dead);
  }, 900_000);
}
