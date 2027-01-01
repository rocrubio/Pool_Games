import { describe, expect, it } from 'vitest';
import { LEVELS, type Level } from '../../src/bots/level';
import {
  activeSeat,
  botPlan,
  botThrow,
  DartsCore,
  readDarts,
  readRelease,
  type DartsConfig,
  type DartsGame,
  type DartsState,
} from '../../src/darts';
import { createRng } from '../../src/physics/dmath';

const GAMES: DartsGame[] = ['501', '301', 'cricket', 'clock'];

/** Plays one match of regulars to the end and returns the number of darts. */
function finish(config: DartsConfig, levels: Level[], seed: number): [DartsState, number] {
  const random = createRng(seed);
  const core = DartsCore.start(config, seed);
  let darts = 0;
  while (core.state.winner === undefined && darts < 3000) {
    if (core.nextLeg()) continue;
    const seat = activeSeat(core.state);
    const release = botThrow(core.state, levels[seat]!, random);
    expect(readRelease(release)).toBeDefined();
    core.throwDart(seat, release);
    darts++;
  }
  return [core.state, darts];
}

describe('the regulars', () => {
  it.each(LEVELS)('%s finishes every game, both ways out', (level) => {
    for (const game of GAMES) {
      for (const doubleOut of [true, false]) {
        for (let seed = 0; seed < 5; seed++) {
          const config: DartsConfig = { game, doubleOut, bestOf: 1, teams: [[0], [1]] };
          const [s] = finish(config, [level, level], seed);
          expect(s.winner, `${game} ${seed}`).toBeDefined();
          expect(readDarts(JSON.parse(JSON.stringify(s)))).toBeDefined();
        }
      }
    }
  });

  it('finish matches of three and four sides and of pairs', () => {
    const setups = [
      [[0], [1], [2]],
      [[0], [1], [2], [3]],
      [
        [0, 2],
        [1, 3],
      ],
    ];
    for (const game of GAMES) {
      for (const teams of setups) {
        const [s] = finish({ game, doubleOut: true, bestOf: 3, teams }, [...LEVELS], 3);
        expect(s.winner).toBeDefined();
      }
    }
  });

  // Average for three darts at 501, and the most darts one side should need on average.
  it.each([
    ['easy', 25, 75],
    ['fair', 35, 55],
    ['medium', 45, 45],
    ['strong', 60, 32],
    ['hard', 80, 24],
  ] as const)('%s averages about %i', (level, wanted, most) => {
    const config: DartsConfig = { game: '501', doubleOut: true, bestOf: 1, teams: [[0], [1]] };
    let total = 0;
    let darts = 0;
    for (let seed = 0; seed < 300; seed++) {
      const [s] = finish(config, [level, level], seed);
      for (const p of s.stats) {
        total += p.total;
        darts += p.darts;
      }
    }
    expect((total / darts) * 3).toBeGreaterThan(wanted - 3);
    expect((total / darts) * 3).toBeLessThan(wanted + 3);
    expect(darts / 600).toBeLessThan(most);
  });

  it('aim sensibly', () => {
    const at = (game: DartsGame, over: Partial<DartsState>) => {
      const c = DartsCore.start({ game, doubleOut: true, bestOf: 1, teams: [[0], [1]] }, 1);
      return { ...c.state, starter: 0, ...over };
    };
    const name = (s: DartsState, level: Level = 'hard') => botPlan(s, level).bed.name;
    expect(name(at('501', {}))).toBe('T20');
    expect(name(at('501', {}), 'easy')).toBe('Bull');
    expect(name(at('501', { scores: [40, 40] }))).toBe('D20');
    // 1 dart left and 45 to go: leave 32 with a single 13.
    const dart = { at: { x: 0, y: 0.19 }, bed: botPlan(at('501', {}), 'hard').bed, gain: 0 };
    expect(name(at('501', { scores: [45, 40], visit: [dart, dart] }))).toBe('13');
    expect(name(at('cricket', {}))).toBe('T20');
    expect(name(at('cricket', {}), 'easy')).toBe('20');
    const marks = [
      [3, 0, 0, 0, 0, 0, 0],
      [0, 0, 0, 0, 0, 0, 0],
    ];
    expect(name(at('cricket', { marks }))).toBe('T19');
    expect(name(at('cricket', { marks, scores: [0, 40] }))).toBe('T20');
    expect(name(at('clock', { scores: [6, 0] }))).toBe('7');
    expect(name(at('clock', { scores: [20, 0] }))).toBe('25');
  });
});
