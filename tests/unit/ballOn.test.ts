import { describe, expect, it } from 'vitest';
import { ballOn, practiceBallOn } from '../../src/game/ballOn';
import { getTable } from '../../src/physics/table';
import { startMatch, type MatchState } from '../../src/rules/match';
import { tableFor } from '../../src/rules/racks';
import type { FrameState, Game, SnookerState } from '../../src/rules/types';

const begin = (game: Game): MatchState => {
  const teams = game === 'cutthroat' ? [[0], [1], [2]] : [[0], [1]];
  return startMatch(getTable(tableFor(game)), { game, bestOf: 1, teams }, 3);
};
/** The same match with only these object balls left. */
const left = (m: MatchState, ids: number[], frame: Partial<FrameState> = {}): MatchState => ({
  ...m,
  frame: { ...m.frame, phase: 'play', ...frame },
  balls: m.balls.map((b) => (b.id && !ids.includes(b.id) ? { ...b, state: 'pocketed' } : b)),
});
const snooker = (ids: number[], k: Partial<SnookerState>): MatchState => {
  const m = begin('snooker');
  return left(m, ids, { snooker: { ...m.frame.snooker!, ...k } });
};

describe('the ball on', () => {
  it('is always the lowest in 9-ball, from the break on', () => {
    const m = begin('9-ball');
    expect(ballOn(m)).toBe(1);
    expect(ballOn(left(m, [4, 7, 9]))).toBe(4);
    expect(ballOn(left(m, [4, 7, 9]), { pushOut: true })).toBeUndefined();
  });

  it('is nothing while there is a choice', () => {
    expect(ballOn(begin('8-ball'))).toBeUndefined();
    expect(ballOn(begin('snooker'))).toBeUndefined();
    expect(ballOn(begin('cutthroat'))).toBeUndefined();
    expect(ballOn(snooker([1, 16, 17, 18], { on: 'colour' }))).toBeUndefined();
  });

  it('is the 8 once the group is gone', () => {
    const groups = ['solids', 'stripes'] as FrameState['groups'];
    const m = begin('8-ball');
    expect(ballOn(left(m, [3, 5, 8, 9], { team: 0, groups }))).toBeUndefined();
    expect(ballOn(left(m, [8, 9, 12], { team: 0, groups }))).toBe(8);
    expect(ballOn(left(m, [3, 8, 9], { team: 0, groups }))).toBe(3);
  });

  it('follows snooker: a named colour, the last red, the colours at the end', () => {
    expect(ballOn(snooker([1, 16, 20], { on: 'colour' }), { ball: 20 })).toBe(20);
    expect(ballOn(snooker([7, 16, 20], { on: 'red' }))).toBe(7);
    expect(ballOn(snooker([18, 19, 20, 21], { on: 18 }))).toBe(18);
  });

  it('is nothing with a free ball or when the frame is over', () => {
    expect(ballOn(snooker([7, 16, 20], { on: 'red', freeBall: true }))).toBeUndefined();
    const m = begin('9-ball');
    expect(ballOn(left(m, [9], { phase: 'over' }))).toBeUndefined();
  });

  it('is the lowest ball in 9-ball practice only', () => {
    const { balls } = left(begin('9-ball'), [2, 9]);
    expect(practiceBallOn('9-ball', balls)).toBe(2);
    expect(practiceBallOn('8-ball', balls)).toBeUndefined();
    expect(practiceBallOn('9-ball', balls.slice(0, 1))).toBeUndefined();
  });
});
