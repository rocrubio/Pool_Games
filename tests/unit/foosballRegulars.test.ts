import { describe, expect, it } from 'vitest';
import {
  createFoosBot,
  FOOSBALL_SKILL,
  FoosballMatch,
  playFoos,
  thinkFoos,
} from '../../src/foosball';

const LEVELS = ['easy', 'fair', 'medium', 'strong', 'hard'] as const;

// How the levels compare is measured apart, by `npm run test:ladder`.
describe('the regulars at foosball', () => {
  it('each level is better than the one below in every number of its hand and eye', () => {
    const skills = LEVELS.map((level) => FOOSBALL_SKILL[level]);
    for (let i = 1; i < skills.length; i++) {
      const [worse, better] = [skills[i - 1]!, skills[i]!];
      for (const key of ['reaction', 'error', 'lapse', 'holdBeyond', 'tapGap'] as const) {
        expect(better[key], key).toBeLessThan(worse[key]);
      }
      for (const key of ['lead', 'foresight'] as const) {
        expect(better[key], key).toBeGreaterThan(worse[key]);
      }
      expect(better.wind[0]).toBeGreaterThan(worse.wind[0]);
      expect(better.wind[1]).toBeGreaterThan(worse.wind[1]);
    }
  });

  it('the weakest takes part with all four bars, and goals are scored', () => {
    const match = FoosballMatch.start(
      { mode: '1v1', goals: 3, games: 1, computer: [true, true] },
      4,
    );
    const bots = [createFoosBot(0, 'easy', 1), createFoosBot(1, 'strong', 2)];
    const moved = new Set<number>();
    let goals = 0;
    while (match.state.phase !== 'over' && match.time < 900) {
      for (const e of playFoos(match, bots, 0.1)) if (e.type === 'goal') goals++;
      match.barsOf(0).forEach((i) => {
        if (match.state.sim.bars[i]!.s !== 0) moved.add(i);
      });
    }
    expect(moved.size).toBe(4);
    expect(goals).toBeGreaterThanOrEqual(3);
    expect(match.state.phase).toBe('over');
  });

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
    // No ball is left lying out of reach for the 15 seconds of a held one.
    expect(events.filter((e) => e.type === 'dead' && e.reason === 'held').length).toBe(0);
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
