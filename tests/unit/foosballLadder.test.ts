import { describe, expect, it } from 'vitest';
import { createFoosBot, FoosballMatch, playFoos, thinkFoos } from '../../src/foosball';
import { ladder } from './foosballLadderHelp';

// Neighbouring pairs are in the two other ladder files, so that the three run side by side.
describe('the regulars at foosball', () => {
  it('the strongest beats the weakest at least 9 times in 10', () => {
    const r = ladder('hard', 'easy', 24);
    expect(r.wins + r.losses).toBe(24);
    expect(r.wins).toBeGreaterThanOrEqual(22);
  }, 900_000);

  it('every other pair produces goals', () => {
    for (const [a, b] of [
      ['medium', 'easy'],
      ['strong', 'easy'],
      ['strong', 'fair'],
      ['hard', 'fair'],
      ['hard', 'medium'],
    ] as const) {
      const r = ladder(a, b, 1);
      expect(r.goals[0]! + r.goals[1]!).toBeGreaterThanOrEqual(5);
    }
  }, 900_000);

  it('they wait a natural moment before kicking off', () => {
    const match = FoosballMatch.start(
      { mode: '1v1', goals: 3, games: 1, computer: [true, true] },
      1,
    );
    const bots = [createFoosBot(0, 'medium', 1), createFoosBot(1, 'medium', 2)];
    let goal: number | undefined;
    let roll: number | undefined;
    while (roll === undefined && match.time < 600) {
      for (const e of playFoos(match, bots, 0.01)) {
        if (e.type === 'goal') goal = e.t;
        if (e.type === 'roll') roll = e.t;
      }
    }
    expect(roll! - goal!).toBeGreaterThan(0.7);
    expect(roll! - goal!).toBeLessThan(2);
  }, 900_000);

  it('they only send key changes, for their own bars', () => {
    const match = FoosballMatch.start(
      { mode: '2v2', goals: 3, games: 1, computer: [true, true, true, true] },
      3,
    );
    const bot = createFoosBot(1, 'hard', 5);
    let sent = 0;
    for (let i = 0; i < 600; i++) {
      const before = JSON.stringify(match.state);
      const inputs = thinkFoos(bot, match);
      expect(JSON.stringify(match.state)).toBe(before);
      for (const input of inputs) {
        expect([2, 3]).toContain(input.role);
        expect(match.input(bot.seat, input)).toBe(true);
        sent++;
      }
      match.advance(0.01);
    }
    expect(sent).toBeGreaterThan(0);
  });
});
