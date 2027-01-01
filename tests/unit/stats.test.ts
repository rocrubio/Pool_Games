import { describe, expect, it } from 'vitest';
import { breakAfter, mySide, noStats, parseStats, record } from '../../src/game/stats';
import { getTable } from '../../src/physics/table';
import { concede, startMatch, type MatchState } from '../../src/rules/match';

const table = getTable('pool');
const doubles = startMatch(
  table,
  {
    game: '8-ball',
    bestOf: 3,
    teams: [
      [0, 2],
      [1, 3],
    ],
  },
  1,
);
const names = ['Me', 'Ann', 'Pal', 'Bo'];
const won = (m: MatchState, t: number, end = false): MatchState => ({
  ...m,
  score: m.score.map((n, i) => (i === t ? n + 1 : n)),
  frame: { ...m.frame, phase: 'over', winner: t },
  ...(end ? { winner: t } : {}),
});

describe('statistics', () => {
  it('keeps the regulars beaten for good', () => {
    const names = ['Me', 'Vesper', 'Ann', 'Tilly'];
    const s = record(noStats(), doubles, won(doubles, 0, true), [0], names, '2030-01-02T03:04:05Z');
    expect(s.beaten).toEqual(['8-ball Tilly', '8-ball Vesper']);
    expect(parseStats(JSON.stringify({ ...s, history: [] })).beaten).toEqual(s.beaten);
    expect(parseStats('{"beaten":["chess Vesper",3]}').beaten).toEqual([]);
  });

  it('counts frames and matches per game and per opponent', () => {
    const one = won(doubles, 0);
    const two = won(one, 1);
    const three = won(two, 0, true);
    let s = record(noStats(), doubles, one, [0], names, '2030-01-02T03:04:05Z');
    s = record(s, one, two, [0], names, '2030-01-02T03:04:05Z');
    s = record(s, two, three, [0], names, '2030-01-02T03:04:05Z');
    expect(s.games['8-ball']).toEqual({ frames: [2, 1], matches: [1, 0] });
    expect(Object.keys(s.opponents)).toEqual(['Ann', 'Bo']);
    expect(s.opponents.Bo).toEqual({ frames: [2, 1], matches: [1, 0] });
    expect(s.history).toEqual([
      {
        at: '2030-01-02T03:04:05Z',
        game: '8-ball',
        sides: [
          { names: 'Me & Pal', score: 2 },
          { names: 'Ann & Bo', score: 1 },
        ],
        won: true,
      },
    ]);
    expect(record(s, three, three, [0], names, '')).toBe(s);
    expect(parseStats(JSON.stringify(s))).toEqual(s);
  });

  it('counts a conceded match as lost, and only lists matches without a side of our own', () => {
    const end = concede(table, doubles, 0, 1);
    expect(record(noStats(), doubles, end, [2], names, '').games['8-ball']!.matches).toEqual([
      0, 1,
    ]);
    expect(mySide(doubles, [0, 1])).toBeUndefined();
    const shared = record(noStats(), doubles, end, [0, 1, 2, 3], names, '');
    expect(shared.games).toEqual({});
    expect(shared.history[0]).not.toHaveProperty('won');
    expect(record(noStats(), doubles, end, [], names, '').games).toEqual({});
  });

  it('copes with a rival named like a built-in', () => {
    const odd = ['Me', '__proto__', 'Pal', 'constructor'];
    const s = record(noStats(), doubles, won(doubles, 0), [0], odd, '');
    expect(s.opponents.constructor).toEqual({ frames: [1, 0], matches: [0, 0] });
    expect(({} as Record<string, unknown>).frames).toBeUndefined();
  });

  it('measures a snooker break', () => {
    const m = startMatch(getTable('snooker'), { game: 'snooker', bestOf: 1, teams: [[0], [1]] }, 1);
    const at = (visit: number, points: [number, number]): MatchState => ({
      ...m,
      frame: { ...m.frame, team: 0, snooker: { ...m.frame.snooker!, visit, points } },
    });
    expect(breakAfter(at(24, [30, 0]), at(31, [37, 0]))).toBe(31);
    expect(breakAfter(at(24, [30, 0]), at(0, [30, 4]))).toBe(0);
  });

  it.each([
    '',
    '{',
    'null',
    '[]',
    '7',
    '{"games":5,"opponents":[1],"history":{"a":1}}',
    '{"history":[null,{"at":"x"}],"highBreak":-2,"games":{"8-ball":{"frames":["a",1]}}}',
  ])('ignores corrupt data: %s', (text) => expect(parseStats(text)).toEqual(noStats()));
});
