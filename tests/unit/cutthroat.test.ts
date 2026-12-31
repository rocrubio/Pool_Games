import { describe, expect, it } from 'vitest';
import { getTable } from '../../src/physics/table';
import { makeBall, type Ball } from '../../src/physics/types';
import { judgeCutthroat, legalCutthroat, ownerOf } from '../../src/rules/cutthroat';
import { choose, concede, nextFrame, startMatch, type MatchState } from '../../src/rules/match';
import { rackBalls } from '../../src/rules/racks';
import { headString, type ShotReport } from '../../src/rules/report';
import type { FrameState } from '../../src/rules/types';

const table = getTable('pool');
const frame = (f: Partial<FrameState> = {}): FrameState => ({
  game: 'cutthroat',
  breaker: 0,
  phase: 'play',
  team: 0,
  order: [0, 0, 0],
  placement: 'none',
  fouls: [0, 0, 0],
  pushOutAllowed: false,
  ...f,
});
const ALL = Array.from({ length: 15 }, (_, i) => i + 1);
const layout = (on: number[]): Ball[] => [
  makeBall(0, headString(table) - 0.1, 0),
  ...ALL.map((id) => {
    const b = makeBall(id, -0.2 + 0.15 * (id % 8), -0.3 + 0.3 * Math.floor(id / 8));
    return on.includes(id) ? b : { ...b, state: 'pocketed' as const };
  }),
];
const judge = (s: FrameState, on: number[], r: Partial<ShotReport>) => {
  const before = layout(on);
  const gone = [...(r.pocketed ?? []).map((p) => p.ball), ...(r.off ?? [])];
  const after = before.map((b) => (gone.includes(b.id) ? { ...b, state: 'pocketed' as const } : b));
  return judgeCutthroat(table, s, before, after, {
    first: [],
    pocketed: [],
    off: [],
    cuePocketed: false,
    cueOff: false,
    railed: [],
    railAfterContact: false,
    crossedHeadString: true,
    doubleHit: false,
    touching: [],
    jumped: false,
    ...r,
  });
};
const pots = (...ids: number[]) => ids.map((ball) => ({ ball, pocket: 1 }));
const onTable = (balls: Ball[]) =>
  balls.filter((b) => b.id > 0 && b.state === 'on').map((b) => b.id);

describe('cutthroat', () => {
  it('racks 1, 6 and 11 in the corners', () => {
    const balls = rackBalls('cutthroat', 5);
    const sorted = balls.slice(1).sort((a, b) => a.x - b.x || a.y - b.y);
    const corners = [sorted[0]!, sorted[10]!, sorted[14]!].map((b) => b.id);
    expect(corners.sort((a, b) => a - b)).toEqual([1, 6, 11]);
    expect(sorted[0]).toMatchObject({ id: 1, x: table.halfL / 2 });
  });
  it('groups follow the turn order from the breaker', () => {
    const s = frame({ breaker: 2 });
    expect([1, 6, 11].map((id) => ownerOf(s, id))).toEqual([2, 0, 1]);
  });
  it('illegal break: racked again and broken by the same player', () => {
    const s = frame({ phase: 'break', placement: 'kitchen' });
    const v = judge(s, ALL, { first: [1], railed: [1, 2, 3] });
    expect(v.fouls).toEqual([]);
    expect(v.state.choice).toMatchObject({ team: 0, options: ['break-again'] });
    const ok = judge(s, ALL, { first: [1], railed: [1, 2, 3, 4] });
    expect(ok.state).toMatchObject({ phase: 'play', team: 1 });
    expect(judge(s, ALL, { first: [1], pocketed: pots(7) }).state.team).toBe(0);
  });
  it('the first ball must belong to a player still in', () => {
    expect(legalCutthroat(frame(), layout([1, 2, 6, 11]))).toEqual([6, 11]);
    const v = judge(frame(), ALL, { first: [2], railAfterContact: true });
    expect(v.fouls[0]!.rule).toBe('own-ball');
    expect(v.state).toMatchObject({ team: 1, placement: 'anywhere' });
  });
  it("another player's ball keeps the turn; only your own ends it without a foul", () => {
    expect(judge(frame(), ALL, { first: [7], pocketed: pots(7, 2) }).state.team).toBe(0);
    const own = judge(frame(), ALL, { first: [7], pocketed: pots(2) });
    expect(own.fouls).toEqual([]);
    expect(own.state).toMatchObject({ team: 1, placement: 'none' });
    expect(onTable(own.balls)).not.toContain(2);
  });
  it.each<[string, Partial<ShotReport>]>([
    ['scratch', { first: [7], cuePocketed: true }],
    ['own-ball', { first: [1], railAfterContact: true }],
    ['no-rail', { first: [7] }],
    ['off-table', { first: [7], off: [2] }],
    ['double-hit', { first: [7], railAfterContact: true, doubleHit: true }],
  ])('%s gives each opponent a ball back and ball in hand to the next', (rule, r) => {
    const v = judge(frame(), [1, 2, 7, 8, 12, 13], r);
    expect(v.fouls[0]!.rule).toBe(rule);
    expect(onTable(v.balls)).toEqual(expect.arrayContaining([6, 11]));
    expect(onTable(v.balls)).not.toContain(3);
    expect(v.state).toMatchObject({ team: 1, placement: 'anywhere' });
  });
  it("opponents' balls pocketed on a foul come back; the shooter's own stay down", () => {
    const v = judge(frame(), ALL, { first: [7], pocketed: pots(7, 12, 2), cuePocketed: true });
    expect(onTable(v.balls)).toEqual(ALL.filter((id) => id !== 2));
  });
  it('a player without balls is skipped, and a foul can bring them back', () => {
    expect(judge(frame(), [1, 11, 12], { first: [11], railAfterContact: true }).state.team).toBe(2);
    const v = judge(frame(), [1, 11, 12], { first: [11], cuePocketed: true });
    expect(onTable(v.balls)).toContain(6);
    expect(v.state.team).toBe(1);
  });
  it('the last player with balls wins; clearing everyone at once wins for the shooter', () => {
    const win = judge(frame(), [1, 7], { first: [7], pocketed: pots(7) });
    expect(win.state).toMatchObject({ phase: 'over', winner: 0 });
    const all = judge(frame(), [1, 7, 12], { first: [7], pocketed: pots(1, 7, 12) });
    expect(all.state).toMatchObject({ phase: 'over', winner: 0 });
    const self = judge(frame(), [1, 7, 12], { first: [7], pocketed: pots(1, 7) });
    expect(self.state).toMatchObject({ phase: 'over', winner: 2 });
  });
  it('potting your own last ball with two others in puts you out', () => {
    const v = judge(frame(), [1, 7, 8, 12], { first: [7], pocketed: pots(1, 7) });
    expect(v.state).toMatchObject({ phase: 'play', team: 1 });
    expect(v.rule).toBe('out');
  });

  const config = { game: 'cutthroat', bestOf: 3, teams: [[0], [1], [2]] } as const;
  const start = (): MatchState => {
    const m = startMatch(table, { ...config, teams: [[0], [1], [2]] }, 1);
    return { ...m, frame: { ...m.frame, breaker: 0, team: 0 } };
  };
  it('the starting player rotates each frame', () => {
    let m = start();
    for (const breaker of [1, 2, 0]) {
      m = nextFrame(table, { ...m, frame: { ...m.frame, phase: 'over', winner: 0 } }, 1);
      expect(m.frame).toMatchObject({ breaker, team: breaker });
    }
  });
  it('break-again keeps the same player and groups', () => {
    const m = start();
    const s = frame({
      phase: 'choice',
      choice: { team: 0, rule: 'break', options: ['break-again'] },
    });
    const n = choose(table, { ...m, frame: s }, 'break-again', 2);
    expect(n.frame).toMatchObject({ phase: 'break', team: 0, breaker: 0 });
  });
  it('one player conceding leaves the other two playing; two conceding ends the match', () => {
    const m = { ...start(), balls: layout(ALL), frame: frame() };
    const one = concede(table, m, 0, 1);
    expect(one.winner).toBeUndefined();
    expect(one.frame.team).toBe(1);
    expect(onTable(one.balls)).toEqual(ALL.slice(5));
    const next = nextFrame(table, { ...one, frame: { ...one.frame, phase: 'over', winner: 1 } }, 1);
    expect(next.balls.filter((b) => b.id > 0 && b.state === 'on')).toHaveLength(10);
    expect(concede(table, one, 1, 1).winner).toBe(2);
  });
});
