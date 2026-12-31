import { describe, expect, it } from 'vitest';
import { getTable } from '../../src/physics/table';
import { playShot } from '../../src/physics/shot';
import { makeBall, type Ball, type Shot } from '../../src/physics/types';
import { obviousCall } from '../../src/rules/autoCall';
import { callable, judgeEight, legalEight } from '../../src/rules/eightBall';
import {
  activeSeat,
  choose,
  concede,
  judge,
  nextFrame,
  placementAllows,
  rerack,
  spotNearest,
  spotRequest,
  startMatch,
  swapOrder,
  type MatchConfig,
  type MatchState,
} from '../../src/rules/match';
import { judgeNine } from '../../src/rules/nineBall';
import { headString, isDoubleHit, reportShot, type ShotReport } from '../../src/rules/report';
import { spotBall } from '../../src/rules/spotting';
import type { Call, FrameState, Game } from '../../src/rules/types';

const table = getTable('pool');
const R = table.spec.ballRadius;
const HEAD = headString(table);
const FOOT = table.halfL / 2;

const report = (r: Partial<ShotReport>): ShotReport => ({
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
const frame = (game: Game, f: Partial<FrameState> = {}): FrameState => ({
  game,
  breaker: 0,
  phase: 'play',
  team: 0,
  order: [0, 0],
  placement: 'none',
  fouls: [0, 0],
  pushOutAllowed: false,
  ...f,
});
/** Object balls on a spread-out grid, cue ball behind the head string. */
const layout = (ids: number[]): Ball[] => [
  makeBall(0, HEAD - 0.1, 0),
  ...ids.map((id, i) => makeBall(id, 0.1 + 0.15 * (i % 7), -0.3 + 0.2 * Math.floor(i / 7))),
];
const down = (balls: Ball[], ...ids: number[]): Ball[] =>
  balls.map((b) => (ids.includes(b.id) ? { ...b, state: 'pocketed' as const } : b));
const pots = (...ids: number[]) => ids.map((ball) => ({ ball, pocket: 2 }));

const ALL = Array.from({ length: 15 }, (_, i) => i + 1);
const STRIPES = ALL.slice(8);
const eight = (f: Partial<FrameState>, on: number[], r: Partial<ShotReport>, call: Call = {}) => {
  const before = layout(on);
  const gone = (r.pocketed ?? []).map((p) => p.ball);
  return judgeEight(table, frame('8-ball', f), before, down(before, ...gone), report(r), call);
};
const nine = (f: Partial<FrameState>, on: number[], r: Partial<ShotReport>, call: Call = {}) => {
  const before = layout(on);
  const gone = (r.pocketed ?? []).map((p) => p.ball);
  return judgeNine(table, frame('9-ball', f), before, down(before, ...gone), report(r), call);
};
const stateOf = (balls: Ball[], id: number) => balls.find((b) => b.id === id)!;

describe('8-ball break', () => {
  const brk = (r: Partial<ShotReport>) =>
    eight({ phase: 'break', placement: 'kitchen' }, ALL, { first: [1], ...r });

  it('continues on an open table after a pot, whatever dropped', () => {
    const v = brk({ pocketed: pots(3, 12) });
    expect(v.state).toMatchObject({ phase: 'play', team: 0 });
    expect(v.state.groups).toBeUndefined();
  });
  it('passes the turn after a dry break with 4 balls to a rail', () => {
    expect(brk({ railed: [1, 2, 3, 4] }).state).toMatchObject({ phase: 'play', team: 1 });
  });
  it('illegal break: accept, break, or make the offender break', () => {
    const v = brk({ railed: [1, 2, 3] });
    expect(v.fouls).toEqual([]);
    expect(v.state.choice).toEqual({
      team: 1,
      rule: 'break',
      options: ['accept', 'break-self', 'break-again'],
    });
  });
  it('8 on a clean break: breaker spots it or breaks again', () => {
    expect(brk({ pocketed: pots(8) }).state.choice).toMatchObject({
      team: 0,
      options: ['spot-continue', 'break-again'],
    });
  });
  it('8 on a foul break: opponent spots it from behind the string or breaks', () => {
    expect(brk({ pocketed: pots(8), cuePocketed: true }).state.choice).toMatchObject({
      team: 1,
      options: ['spot-kitchen', 'break-self'],
    });
  });
  it('ball off the table: stays out, 8 is spotted, opponent chooses', () => {
    const v = brk({ off: [8, 5], railed: [1, 2, 3, 4] });
    expect(v.state.choice).toMatchObject({ team: 1, options: ['accept', 'kitchen'] });
    expect(stateOf(v.balls, 8)).toMatchObject({ state: 'on', x: FOOT, y: 0 });
  });
  it('scratch: ball in hand behind the head string, as there is no position to accept', () => {
    expect(brk({ cuePocketed: true, railed: [1, 2, 3, 4] }).state).toMatchObject({
      phase: 'play',
      team: 1,
      placement: 'kitchen',
    });
  });
});

describe('8-ball groups and turns', () => {
  it('the called ball decides the group, even if the other kind drops too', () => {
    const v = eight({ team: 1 }, ALL, { first: [9], pocketed: pots(3, 9) }, { ball: 9, pocket: 2 });
    expect(v.state).toMatchObject({ team: 1, groups: ['solids', 'stripes'] });
  });
  it('an uncalled ball or the wrong pocket leaves the table open and passes the turn', () => {
    for (const call of [
      { ball: 9, pocket: 2 },
      { ball: 3, pocket: 4 },
    ]) {
      const v = eight({}, ALL, { first: [3], pocketed: pots(3) }, call);
      expect(v.state).toMatchObject({ team: 1, placement: 'none' });
      expect(v.state.groups).toBeUndefined();
      expect(v.fouls).toEqual([]);
    }
  });
  it('safety passes the turn and keeps the ball down', () => {
    const v = eight(
      { groups: ['solids', 'stripes'] },
      ALL,
      { first: [3], pocketed: pots(3) },
      { ball: 3, pocket: 2, safety: true },
    );
    expect(v.state.team).toBe(1);
    expect(stateOf(v.balls, 3).state).toBe('pocketed');
    expect(v.rule).toBe('safety');
  });
  it('any ball but the 8 is legal on an open table', () => {
    const v = eight({}, ALL, { first: [8], railAfterContact: true });
    expect(v.fouls[0]!.rule).toBe('wrong-ball');
    expect(legalEight(frame('8-ball'), layout(ALL))).not.toContain(8);
  });
  it('a missing group can be claimed on an open table to shoot the 8', () => {
    const on = [...STRIPES, 8];
    expect(callable(frame('8-ball'), layout(on))).toContain(8);
    const won = eight({}, on, { first: [8], pocketed: pots(8) }, { ball: 8, pocket: 2 });
    expect(won.state.winner).toBe(0);
    const miss = eight({}, on, { first: [8], railAfterContact: true }, { ball: 8, pocket: 2 });
    expect(miss.fouls).toEqual([]);
    expect(miss.state).toMatchObject({ phase: 'play', team: 1 });
    expect(miss.state.groups).toBeUndefined();
  });
});

describe('8-ball fouls give ball in hand anywhere', () => {
  const groups: FrameState['groups'] = ['solids', 'stripes'];
  it.each<[string, Partial<ShotReport>]>([
    ['scratch', { first: [1], cuePocketed: true }],
    ['scratch', { first: [1], cueOff: true, railAfterContact: true }],
    ['wrong-ball', { first: [9], railAfterContact: true }],
    ['wrong-ball', {}],
    ['no-rail', { first: [1] }],
    ['off-table', { first: [1], off: [1], railAfterContact: true }],
    ['double-hit', { first: [1], railAfterContact: true, doubleHit: true }],
  ])('%s', (rule, r) => {
    const v = eight({ groups }, ALL, r);
    expect(v.fouls.map((f) => f.rule)).toContain(rule);
    expect(v.state).toMatchObject({ team: 1, placement: 'anywhere', phase: 'play' });
    expect(v.message).toContain('Foul');
  });
  it('a pot on a foul does not count and does not keep the turn', () => {
    const v = eight(
      {},
      ALL,
      { first: [3], pocketed: pots(3), cuePocketed: true },
      { ball: 3, pocket: 2 },
    );
    expect(v.state.team).toBe(1);
    expect(v.state.groups).toBeUndefined();
  });
  it('a ball off the table is not also a missing rail', () => {
    expect(eight({ groups }, ALL, { first: [1], off: [1] }).fouls).toHaveLength(1);
    expect(eight({ groups }, ALL, { first: [1], cuePocketed: true }).fouls).toHaveLength(1);
  });
  it('a tie between a legal and an illegal ball is legal', () => {
    expect(eight({ groups }, ALL, { first: [9, 1], railAfterContact: true }).fouls).toEqual([]);
  });
  it('from behind the head string: placement and direction', () => {
    const before = [makeBall(0, HEAD - 0.3, 0), makeBall(1, HEAD - 0.1, 0), makeBall(9, 0.5, 0)];
    const s = frame('8-ball', { groups, placement: 'kitchen' });
    const r = report({ first: [1], railAfterContact: true, crossedHeadString: false });
    expect(judgeEight(table, s, before, before, r, {}).fouls[0]!.rule).toBe('head-string');
    const back = { ...r, crossedHeadString: true };
    expect(judgeEight(table, s, before, before, back, {}).fouls).toEqual([]);
    const onLine = [makeBall(0, HEAD, 0), ...before.slice(1)];
    expect(judgeEight(table, s, onLine, onLine, back, {}).fouls[0]!.rule).toBe('placement');
  });
  it('has no three-foul rule', () => {
    const v = eight({ groups, fouls: [5, 5] }, ALL, { first: [9], railAfterContact: true });
    expect(v.state.phase).toBe('play');
  });
});

describe('8-ball end of frame', () => {
  const groups: FrameState['groups'] = ['solids', 'stripes'];
  const call = { ball: 8, pocket: 2 };
  it('wins with the 8 in the called pocket', () => {
    const v = eight({ groups }, [8, ...STRIPES], { first: [8], pocketed: pots(8) }, call);
    expect(v.state).toMatchObject({ phase: 'over', winner: 0 });
  });
  it.each<[string, number[], Partial<ShotReport>, Call]>([
    ['on a foul', [8, 9], { first: [8], pocketed: pots(8), cuePocketed: true }, call],
    ['early', [1, 8, 9], { first: [1], pocketed: pots(8) }, { ball: 1, pocket: 2 }],
    [
      'with the last group ball',
      [1, 8, 9],
      { first: [1], pocketed: pots(1, 8) },
      { ball: 1, pocket: 2 },
    ],
    ['in the wrong pocket', [8, 9], { first: [8], pocketed: pots(8) }, { ball: 8, pocket: 0 }],
    ['on a safety', [8, 9], { first: [8], pocketed: pots(8) }, { ...call, safety: true }],
    ['off the table', [8, 9], { first: [8], off: [8] }, call],
  ])('loses with the 8 %s', (_, on, r, c) => {
    const v = eight({ groups }, on, r, c);
    expect(v.state).toMatchObject({ phase: 'over', winner: 1 });
    expect(v.rule).toBe('lose-eight');
  });
});

describe('9-ball break', () => {
  const NINE = ALL.slice(0, 9);
  const brk = (r: Partial<ShotReport>, past = 0) => {
    const before = layout(NINE);
    const gone = (r.pocketed ?? []).map((p) => p.ball);
    const after = down(before, ...gone).map((b) =>
      b.id > 0 && b.id <= past ? { ...b, x: HEAD - 0.2, y: b.id * 0.06 } : b,
    );
    const s = frame('9-ball', { phase: 'break', placement: 'kitchen' });
    return judgeNine(table, s, before, after, report({ first: [1], ...r }), {});
  };
  it('must hit the 1 first and send 4 balls to a rail or pocket one', () => {
    expect(brk({ first: [2], railed: [1, 2, 3, 4] }).fouls[0]!.rule).toBe('wrong-ball');
    const v = brk({ railed: [1, 2, 3] }, 3);
    expect(v.fouls[0]!.rule).toBe('break');
    expect(v.state).toMatchObject({ team: 1, placement: 'anywhere', fouls: [1, 0] });
  });
  it('three-ball rule counts pocketed balls and balls past the head string', () => {
    const short = brk({ pocketed: pots(5), railed: [1, 2, 3, 4] }, 1);
    expect(short.state.choice).toEqual({
      team: 1,
      rule: 'three-ball',
      options: ['accept', 'hand-back'],
    });
    const ok = brk({ pocketed: pots(5), railed: [1, 2, 3, 4] }, 2);
    expect(ok.state).toMatchObject({ phase: 'play', team: 0, pushOutAllowed: true });
    const dry = brk({ railed: [1, 2, 3, 4] }, 3);
    expect(dry.state).toMatchObject({ phase: 'play', team: 1, pushOutAllowed: true });
  });
  it('the 9 wins on a good break, and is spotted when the three-ball rule or a foul applies', () => {
    expect(brk({ pocketed: pots(9) }, 2).state.winner).toBe(0);
    for (const v of [
      brk({ pocketed: pots(9) }, 1),
      brk({ pocketed: pots(9), cuePocketed: true }),
    ]) {
      expect(v.state.winner).toBeUndefined();
      expect(stateOf(v.balls, 9)).toMatchObject({ state: 'on', y: 0 });
    }
  });
});

describe('9-ball play', () => {
  const on = [2, 3, 5, 9];
  it('any legal pot keeps the turn; a miss passes it', () => {
    expect(nine({}, on, { first: [2], pocketed: pots(5) }).state.team).toBe(0);
    expect(nine({}, on, { first: [2], railAfterContact: true }).state.team).toBe(1);
  });
  it('the 9 wins on any legal shot', () => {
    expect(nine({}, on, { first: [2], pocketed: pots(9) }).state.winner).toBe(0);
  });
  it.each<[string, Partial<ShotReport>]>([
    ['wrong-ball', { first: [3], railAfterContact: true }],
    ['no-rail', { first: [2] }],
    ['scratch', { first: [2], cuePocketed: true }],
    ['off-table', { first: [2], off: [3], railAfterContact: true }],
    ['double-hit', { first: [2], railAfterContact: true, doubleHit: true }],
  ])('%s is a foul with ball in hand anywhere', (rule, r) => {
    const v = nine({}, on, r);
    expect(v.fouls[0]!.rule).toBe(rule);
    expect(v.state).toMatchObject({ team: 1, placement: 'anywhere', fouls: [1, 0] });
  });
  it('only the 9 is spotted after leaving the table', () => {
    const before = layout(on);
    const after = before.map((b) =>
      b.id === 9 || b.id === 3 ? { ...b, state: 'off' as const } : b,
    );
    const r = report({ first: [2], off: [3, 9], railAfterContact: true });
    const v = judgeNine(table, frame('9-ball'), before, after, r, {});
    expect(stateOf(v.balls, 9).state).toBe('on');
    expect(stateOf(v.balls, 3).state).toBe('off');
  });
  it('push-out: no contact or rail needed, opponent chooses, the 9 is spotted', () => {
    const v = nine({ pushOutAllowed: true }, on, { pocketed: pots(9) }, { pushOut: true });
    expect(v.fouls).toEqual([]);
    expect(v.state.choice).toMatchObject({ team: 1, options: ['play', 'hand-back'] });
    expect(stateOf(v.balls, 9).state).toBe('on');
  });
  it('push-out: other fouls still apply, and it is only for the shot after the break', () => {
    const scratch = nine({ pushOutAllowed: true }, on, { cuePocketed: true }, { pushOut: true });
    expect(scratch.fouls[0]!.rule).toBe('scratch');
    expect(nine({}, on, {}, { pushOut: true }).fouls[0]!.rule).toBe('wrong-ball');
  });
  it('three fouls in a row lose, with a warning at two; a clean shot resets', () => {
    const foul = { first: [3], railAfterContact: true };
    const two = nine({ fouls: [1, 0] }, on, foul);
    expect(two.message).toContain('two fouls');
    const three = nine({ fouls: [2, 0] }, on, foul);
    expect(three.state).toMatchObject({ phase: 'over', winner: 1 });
    expect(three.rule).toBe('three-fouls');
    const clean = nine({ fouls: [2, 1] }, on, { first: [2], railAfterContact: true });
    expect(clean.state.fouls).toEqual([0, 1]);
  });
});

describe('spotting', () => {
  it('uses the foot spot, then towards the foot rail, then towards the head', () => {
    const ball = makeBall(9, 0, 0.5);
    expect(stateOf(spotBall(table, [ball], 9), 9)).toMatchObject({ x: FOOT, y: 0 });
    const one = spotBall(table, [ball, makeBall(1, FOOT, 0)], 9);
    expect(stateOf(one, 9).x).toBeCloseTo(FOOT + 2 * R, 6);
    const line = Array.from({ length: 12 }, (_, i) => makeBall(i + 10, FOOT + i * 2 * R, 0));
    const full = spotBall(table, [ball, ...line.filter((b) => b.x < table.halfL - R)], 9);
    expect(stateOf(full, 9).x).toBeCloseTo(FOOT - 2 * R, 6);
  });
  it('touches object balls but not the cue ball', () => {
    const b = spotBall(table, [makeBall(9, 0, 0.5), makeBall(0, FOOT, 0)], 9);
    expect(stateOf(b, 9).x - FOOT).toBeGreaterThan(2 * R + 0.0005);
  });
});

describe('shot report from real physics', () => {
  const shot = (s: Partial<Shot>): Shot => ({
    angle: 0,
    power: 0.3,
    side: 0,
    top: 0,
    elevation: 0,
    ...s,
  });
  const run = (balls: Ball[], s: Partial<Shot>) => {
    const full = shot(s);
    return reportShot(
      table,
      balls,
      full,
      playShot(table, balls, { shot: full, chalk: 1, seed: 1 }),
    );
  };
  it('records first contact, rails and the head string', () => {
    const r = run([makeBall(0, HEAD - 0.1, 0), makeBall(4, 0.2, 0), makeBall(5, 0.6, 0.4)], {});
    expect(r).toMatchObject({ first: [4], crossedHeadString: true, railAfterContact: true });
    expect(r.railed).toContain(4);
  });
  it('a ball frozen to a rail must leave it and come back', () => {
    const y = table.halfW - R;
    const frozen = [makeBall(0, 0.5, y - 0.2), makeBall(4, 0.5, y)];
    const soft = run(frozen, { angle: Math.PI / 2, power: 0.085 });
    expect(soft.first).toEqual([4]);
    expect(soft.railAfterContact).toBe(false);
    const free = [makeBall(0, 0.5, y - 0.2), makeBall(4, 0.5, y - 0.003)];
    expect(run(free, { angle: Math.PI / 2, power: 0.085 }).railed).toEqual([4]);
  });
  it('double hit needs a small gap, a full hit and a flat cue; a touching ball is legal', () => {
    const at = (gap: number, y = 0) => [makeBall(0, 0, 0), makeBall(1, 2 * R + gap, y)];
    expect(isDoubleHit(table, at(0.003), shot({}))).toBe(true);
    expect(isDoubleHit(table, at(0), shot({}))).toBe(false);
    expect(isDoubleHit(table, at(0.006), shot({}))).toBe(false);
    expect(isDoubleHit(table, at(0.003), shot({ elevation: Math.PI / 4 }))).toBe(false);
    expect(isDoubleHit(table, at(0.003), shot({ angle: 0.6 }))).toBe(false);
    expect(isDoubleHit(table, at(0.003), shot({ angle: 0.4 }))).toBe(true);
    expect(isDoubleHit(table, at(0.003), shot({ angle: Math.PI }))).toBe(false);
  });
  it('suggests the obvious ball and pocket', () => {
    const p = table.pockets[2]!;
    const ball = makeBall(3, 0.8, 0.2);
    const d = Math.atan2(p.y - ball.y, p.x - ball.x);
    const cue = makeBall(0, ball.x - 0.5 * Math.cos(d), ball.y - 0.5 * Math.sin(d));
    expect(obviousCall(table, [cue, ball], d, [3])).toEqual({ ball: 3, pocket: 2 });
    expect(obviousCall(table, [cue, ball], d, [4])).toBeUndefined();
  });
});

describe('match', () => {
  const doubles: MatchConfig = {
    game: '8-ball',
    bestOf: 3,
    teams: [
      [0, 2],
      [1, 3],
    ],
  };
  const start = (c: Partial<MatchConfig> = {}): MatchState => {
    const m = startMatch(table, { ...doubles, ...c }, 1);
    return { ...m, frame: { ...m.frame, breaker: 0, team: 0 } };
  };
  /** A soft shot that touches nothing: always a foul outside the break. */
  const miss = (m: MatchState) => {
    const s: Shot = { angle: Math.PI, power: 0.02, side: 0, top: 0, elevation: 0 };
    const sim = playShot(table, m.balls, { shot: s, chalk: 1, seed: 1 });
    return judge(table, m, s, sim, {}).match;
  };

  it('first break is random', () => {
    const teams = Array.from({ length: 30 }, (_, i) => startMatch(table, doubles, i).frame.team);
    expect(new Set(teams).size).toBe(2);
  });
  it('doubles rotate A1, B1, A2, B2 and start again', () => {
    let m = choose(table, miss(start()), 'accept', 1);
    const seats = [0];
    for (let i = 0; i < 5; i++) {
      seats.push(activeSeat(m));
      m = miss(m);
    }
    expect(seats).toEqual([0, 1, 2, 3, 0, 1]);
  });
  it('a player who keeps the turn keeps shooting', () => {
    const m = { ...start(), frame: frame('8-ball') };
    const p = table.pockets[1]!;
    const balls = [makeBall(0, 0, 0.2), makeBall(3, 0, 0.4), makeBall(12, 0.9, -0.3)];
    const s: Shot = { angle: Math.PI / 2, power: 0.15, side: 0, top: 0, elevation: 0 };
    const sim = playShot(table, balls, { shot: s, chalk: 1, seed: 1 });
    const { match, verdict } = judge(table, { ...m, balls }, s, sim, { ball: 3, pocket: p.id });
    expect(verdict.fouls).toEqual([]);
    expect(activeSeat(match)).toBe(0);
    expect(match.frame.groups).toEqual(['solids', 'stripes']);
  });
  it('break choices: accept, re-rack for either side', () => {
    const m = miss(start());
    expect(m.frame.choice!.team).toBe(1);
    expect(choose(table, m, 'accept', 2).frame).toMatchObject({ phase: 'play', team: 1 });
    expect(choose(table, m, 'break-self', 2).frame).toMatchObject({ phase: 'break', team: 1 });
    const again = choose(table, m, 'break-again', 2);
    expect(again.frame).toMatchObject({ phase: 'break', team: 0, breaker: 0 });
    expect(activeSeat(again)).toBe(0);
    expect(choose(table, m, 'hand-back', 2)).toBe(m);
  });
  it('9-ball hand-back: the breaker may push out only after the three-ball rule', () => {
    for (const rule of ['three-ball', 'push-out'] as const) {
      const m = {
        ...start({ game: '9-ball' }),
        frame: frame('9-ball', {
          phase: 'choice',
          choice: { team: 1, rule, options: ['accept', 'play', 'hand-back'] },
        }),
      };
      expect(choose(table, m, 'hand-back', 1).frame).toMatchObject({
        team: 0,
        pushOutAllowed: rule === 'three-ball',
      });
      expect(choose(table, m, 'accept', 1).frame).toMatchObject({ team: 1, pushOutAllowed: false });
    }
  });
  it('after a hand-back the same player shoots, not the partner', () => {
    const s: Shot = { angle: Math.PI, power: 0.02, side: 0, top: 0, elevation: 0 };
    const m = { ...start({ game: '9-ball' }), frame: frame('9-ball', { pushOutAllowed: true }) };
    const sim = playShot(table, m.balls, { shot: s, chalk: 1, seed: 1 });
    const pushed = judge(table, m, s, sim, { pushOut: true }).match;
    expect(activeSeat(pushed)).toBe(1);
    const back = choose(table, pushed, 'hand-back', 1);
    expect(activeSeat(back)).toBe(0);
    expect(activeSeat(miss(back))).toBe(1);
    expect(activeSeat(miss(miss(back)))).toBe(2);
  });
  it('8 on the break: spotted, with the cue ball where the option says', () => {
    const m = start();
    const balls = m.balls.map((b) =>
      b.id === 8 || b.id === 0 ? { ...b, state: 'pocketed' as const } : b,
    );
    const st = frame('8-ball', {
      phase: 'choice',
      choice: { team: 1, rule: 'eight-on-break', options: ['spot-kitchen', 'break-self'] },
    });
    const n = choose(table, { ...m, balls, frame: st }, 'spot-kitchen', 1);
    expect(n.frame).toMatchObject({ team: 1, placement: 'kitchen' });
    expect(stateOf(n.balls, 8).state).toBe('on');
    expect(stateOf(n.balls, 0).x).toBeLessThan(HEAD);
  });
  it('limits where the cue ball may be placed', () => {
    const k = frame('8-ball', { placement: 'kitchen' });
    expect(placementAllows(table, k, HEAD - 0.001)).toBe(true);
    expect(placementAllows(table, k, HEAD)).toBe(false);
    expect(placementAllows(table, { ...k, placement: 'anywhere' }, 1)).toBe(true);
    expect(placementAllows(table, { ...k, placement: 'none' }, HEAD - 0.1)).toBe(false);
  });
  it('spots the nearest ball when every legal ball is behind the head string', () => {
    const st = frame('8-ball', { placement: 'kitchen', groups: ['solids', 'stripes'] });
    const balls = [
      makeBall(0, HEAD - 0.4, 0),
      makeBall(1, HEAD - 0.2, 0.2),
      makeBall(2, HEAD - 0.1, -0.2),
      makeBall(9, 0.5, 0.2),
    ];
    const m = { ...start(), balls, frame: st };
    expect(spotRequest(table, m)).toBe(2);
    expect(stateOf(spotNearest(table, m).balls, 2)).toMatchObject({ x: FOOT, y: 0 });
    const line = { ...m, balls: [...balls.slice(0, 3), makeBall(3, HEAD, 0.4)] };
    expect(spotRequest(table, line)).toBeUndefined();
  });
  it('best of 3: breaks alternate and two frames win', () => {
    let m = start();
    const win = (s: MatchState): MatchState => {
      const balls = [makeBall(0, 0, 0.2), makeBall(8, 0, 0.4)];
      const st = {
        ...s.frame,
        phase: 'play' as const,
        team: 0 as const,
        placement: 'none' as const,
      };
      const ready = { ...s, balls, frame: { ...st, groups: ['solids', 'stripes'] as const } };
      const sh: Shot = { angle: Math.PI / 2, power: 0.15, side: 0, top: 0, elevation: 0 };
      const sim = playShot(table, balls, { shot: sh, chalk: 1, seed: 1 });
      return judge(table, ready as unknown as MatchState, sh, sim, { ball: 8, pocket: 1 }).match;
    };
    m = win(m);
    expect(m.score).toEqual([1, 0]);
    expect(m.winner).toBeUndefined();
    m = nextFrame(table, swapOrder(m, 0), 5);
    expect(m).toMatchObject({ frameNumber: 2, frame: { breaker: 1, team: 1, phase: 'break' } });
    expect(m.config.teams[0]).toEqual([2, 0]);
    m = win(m);
    expect(m.winner).toBe(0);
    expect(nextFrame(table, m, 1)).toBe(m);
  });
  it('re-rack keeps the breaker; conceding ends the match', () => {
    const m = miss(start());
    expect(rerack(table, m, 3).frame).toMatchObject({ phase: 'break', team: 0 });
    expect(concede(table, m, 0, 1).winner).toBe(1);
  });
});
