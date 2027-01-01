import { describe, expect, it } from 'vitest';
import { createFoosBot, FoosballMatch, playFoos, thinkFoos } from '../../src/foosball';
import { play, tally } from './foosballLadderHelp';

const LEVELS = ['easy', 'fair', 'medium', 'strong', 'hard'] as const;

describe('the regulars at foosball', () => {
  it('each against itself scores two goals or more for every dead ball', () => {
    for (const level of LEVELS) {
      const t = tally();
      play(level, level, 1, t);
      console.log(level, level, t);
      expect(t.goals).toBeGreaterThanOrEqual(5);
      expect(t.goals).toBeGreaterThanOrEqual(2 * t.dead);
    }
  }, 900_000);

  it('every other pair produces goals', () => {
    for (const [a, b] of [
      ['medium', 'easy'],
      ['strong', 'easy'],
      ['strong', 'fair'],
      ['hard', 'fair'],
      ['hard', 'medium'],
    ] as const) {
      const t = tally();
      play(a, b, 2, t, 3);
      expect(t.goals).toBeGreaterThanOrEqual(3);
    }
  }, 900_000);

  it('play a whole 2 against 2 match', () => {
    const match = FoosballMatch.start(
      { mode: '2v2', goals: 3, games: 1, computer: [true, true, true, true] },
      11,
    );
    const bots = LEVELS.slice(1).map((level, seat) => createFoosBot(seat, level, 40 + seat));
    playFoos(match, bots, 900);
    expect(match.state.phase).toBe('over');
    expect(match.state.goals[match.state.winner!]).toBe(3);
  }, 900_000);

  it('practise alone: the ball comes back through the side hole after every goal', () => {
    const match = FoosballMatch.start(
      { mode: 'practice', goals: 3, games: 1, computer: [true] },
      5,
    );
    const events = playFoos(match, [createFoosBot(0, 'strong', 9)], 240);
    const goals = events.filter((e) => e.type === 'goal').length;
    expect(goals).toBeGreaterThan(3);
    expect(events.filter((e) => e.type === 'rollin').length).toBeGreaterThanOrEqual(goals);
    expect(events.some((e) => e.type === 'match')).toBe(false);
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
