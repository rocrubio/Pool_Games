import { describe, expect, it } from 'vitest';
import { playShot } from '../../src/physics/shot';
import { getTable } from '../../src/physics/table';
import { makeBall, type Ball, type Shot } from '../../src/physics/types';
import {
  activeSeat,
  canClaimFrame,
  canConcedeFrame,
  choose,
  claimFrame,
  concedeFrame,
  judge,
  placementAllows,
  rerack,
  startMatch,
  type MatchState,
} from '../../src/rules/match';
import { rackBalls, SNOOKER_COLOURS as C, snookerSpots } from '../../src/rules/racks';
import { reportShot, type ShotReport } from '../../src/rules/report';
import { judgeSnooker, newSnooker, nominable, pointsLeft } from '../../src/rules/snooker';
import {
  baulkLine,
  canReach,
  hasFullPath,
  isSnookered,
  isSnookeredBy,
} from '../../src/rules/snookerSight';
import { spotColour, spotColours } from '../../src/rules/spotting';
import type { Call, FrameState, SnookerState } from '../../src/rules/types';

const table = getTable('snooker');
const R = table.spec.ballRadius;
const SPOTS = snookerSpots();
const COLOURS = [16, 17, 18, 19, 20, 21];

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
const frame = (k: Partial<SnookerState> = {}, f: Partial<FrameState> = {}): FrameState => ({
  game: 'snooker',
  breaker: 0,
  phase: 'play',
  team: 0,
  order: [0, 0],
  placement: 'none',
  fouls: [0, 0],
  pushOutAllowed: false,
  snooker: { ...newSnooker(), ...k },
  ...f,
});
/** Cue ball in the open, colours on their spots, reds along the side. */
const layout = (reds: number, colours = COLOURS, cue = { x: 0.9, y: -0.5 }): Ball[] => [
  makeBall(0, cue.x, cue.y),
  ...Array.from({ length: reds }, (_, i) => makeBall(i + 1, 0.3 + 0.1 * i, 0.6)),
  ...colours.map((id) => {
    const p = Object.values(SPOTS)[id - 16]!;
    return makeBall(id, p.x, p.y);
  }),
];
const pots = (...ids: number[]) => ids.map((ball) => ({ ball, pocket: 2 }));
interface Opts {
  before?: Ball[];
  after?: Ball[];
  call?: Call;
  sixReds?: boolean;
  shot?: Partial<Shot>;
  coin?: 0 | 1;
}
const play = (s: FrameState, before: Ball[], r: Partial<ShotReport>, o: Opts = {}) => {
  const gone = [...(r.pocketed ?? []).map((p) => p.ball), ...(r.off ?? [])];
  if (r.cuePocketed || r.cueOff) gone.push(0);
  const after = (o.after ?? before).map((b) =>
    gone.includes(b.id) ? { ...b, state: 'pocketed' as const } : b,
  );
  return judgeSnooker(s, {
    table,
    before,
    after,
    report: report(r),
    call: o.call ?? {},
    shot: { angle: 0, power: 0.3, side: 0, top: 0, elevation: 0, ...o.shot },
    sixReds: o.sixReds ?? false,
    coin: o.coin ?? 1,
  });
};
const at = (balls: Ball[], id: number) => balls.find((b) => b.id === id)!;
const nominate = (ball: number) => ({ call: { ball } });

describe('snooker set-up', () => {
  it.each([15, 10, 6] as const)('racks %i reds behind the pink without touching it', (n) => {
    const balls = rackBalls('snooker', 1, n);
    expect(balls).toHaveLength(n + 7);
    const apex = Math.min(...balls.filter((b) => b.id > 0 && b.id <= 15).map((b) => b.x));
    expect(apex - SPOTS.pink.x).toBeGreaterThan(2 * R);
    expect(apex - SPOTS.pink.x).toBeLessThan(2 * R + 0.002);
  });
  it('starts in hand in the D, any point on or inside it', () => {
    const m = startMatch(table, { game: 'snooker', bestOf: 1, teams: [[0], [1]], reds: 15 }, 3);
    expect(m.frame).toMatchObject({ phase: 'play', placement: 'd', snooker: { on: 'red' } });
    const line = baulkLine(table);
    expect(placementAllows(table, m.frame, line, 0.1)).toBe(true);
    expect(placementAllows(table, m.frame, line - 0.2, 0)).toBe(true);
    expect(placementAllows(table, m.frame, line + 0.01, 0)).toBe(false);
    expect(placementAllows(table, m.frame, line - 0.2, 0.28)).toBe(false);
  });
});

describe('order of play and scoring', () => {
  it('red, then any colour, then red', () => {
    const red = play(frame(), layout(3), { first: [1], pocketed: pots(1) });
    expect(red.state.snooker).toMatchObject({ points: [1, 0], on: 'colour', visit: 1 });
    expect(red.state.team).toBe(0);
    const black = play(red.state, layout(2), { first: [21], pocketed: pots(21) }, nominate(21));
    expect(black.state.snooker).toMatchObject({ points: [8, 0], on: 'red', visit: 8 });
    expect(at(black.balls, 21)).toMatchObject({ state: 'on', ...SPOTS.black });
  });
  it('several reds in one shot score one each', () => {
    const v = play(frame(), layout(4), { first: [1], pocketed: pots(1, 2, 3) });
    expect(v.state.snooker!.points).toEqual([3, 0]);
  });
  it('a miss of the pot passes the turn without a foul', () => {
    const v = play(frame(), layout(3), { first: [2] });
    expect(v.fouls).toEqual([]);
    expect(v.state).toMatchObject({ team: 1, snooker: { on: 'red' } });
  });
  it('the colour after the last red is spotted, then colours go in order and stay down', () => {
    const last = play(
      frame({ on: 'colour' }),
      layout(0),
      { first: [21], pocketed: pots(21) },
      nominate(21),
    );
    expect(last.state.snooker!.on).toBe(C.yellow);
    expect(at(last.balls, 21).state).toBe('on');
    const yellow = play(last.state, layout(0), { first: [16], pocketed: pots(16) });
    expect(yellow.state.snooker).toMatchObject({ on: C.green, points: [9, 0] });
    expect(at(yellow.balls, 16).state).toBe('pocketed');
  });
  it('missing the colour after the last red leaves yellow on', () => {
    const v = play(frame({ on: 'colour' }), layout(0), { first: [21] }, nominate(21));
    expect(v.state).toMatchObject({ team: 1, snooker: { on: C.yellow } });
  });
  it('counts the points left', () => {
    expect(pointsLeft('red', layout(15))).toBe(147);
    expect(pointsLeft('colour', layout(14))).toBe(14 * 8 + 7 + 27);
    expect(pointsLeft(C.pink, layout(0, [20, 21]))).toBe(13);
  });
});

describe('fouls and penalties', () => {
  const foulOf = (v: ReturnType<typeof play>) => {
    expect(v.state.choice?.team).toBe(1);
    return v.state.snooker!.points[1];
  };
  it('cue ball potted, off the table or hitting nothing: value of the ball on, at least 4', () => {
    expect(foulOf(play(frame(), layout(3), { first: [1], cuePocketed: true }))).toBe(4);
    expect(foulOf(play(frame(), layout(3), { first: [1], cueOff: true }))).toBe(4);
    expect(foulOf(play(frame(), layout(3), {}))).toBe(4);
    expect(foulOf(play(frame({ on: 20 }), layout(0, [20, 21]), {}))).toBe(6);
    const blue = play(
      frame({ on: 'colour' }),
      layout(3),
      { first: [19], cuePocketed: true },
      nominate(19),
    );
    expect(foulOf(blue)).toBe(5);
  });
  it('after the cue ball is potted the next shot is from the D', () => {
    expect(play(frame(), layout(3), { first: [1], cuePocketed: true }).state.choice!.inHand).toBe(
      'd',
    );
  });
  it('wrong ball first or potted: the higher of ball on and ball involved', () => {
    expect(foulOf(play(frame(), layout(3), { first: [21] }))).toBe(7);
    expect(foulOf(play(frame(), layout(3), { first: [16] }))).toBe(4);
    const v = play(frame(), layout(3), { first: [1], pocketed: pots(1, 20) });
    expect(foulOf(v)).toBe(6);
    expect(v.state.snooker!.points[0]).toBe(0);
    expect(at(v.balls, 20).state).toBe('on');
    expect(at(v.balls, 1).state).toBe('pocketed');
    const low = play(frame({ on: 'colour' }), layout(3), { first: [16] }, nominate(21));
    expect(foulOf(low)).toBe(7);
  });
  it('ball off the table: reds stay out, colours are spotted', () => {
    const v = play(frame(), layout(3), { first: [1], off: [1, 21] });
    expect(foulOf(v)).toBe(7);
    expect(at(v.balls, 1).state).not.toBe('on');
    expect(at(v.balls, 21).state).toBe('on');
  });
  it('two balls at once', () => {
    expect(foulOf(play(frame(), layout(3), { first: [1, 20] }))).toBe(6);
    expect(play(frame(), layout(3), { first: [1, 2] }).fouls).toEqual([]);
  });
  it('double hit, push and jump shot', () => {
    expect(foulOf(play(frame(), layout(3), { first: [1], doubleHit: true, doubleHitOn: 21 }))).toBe(
      7,
    );
    const push = play(frame(), layout(3), { first: [1], touching: [1] });
    expect(push.fouls[0]!.rule).toBe('push');
    const jump = play(frame({ on: 19 }), layout(0, [19, 20, 21]), { first: [19], jumped: true });
    expect(foulOf(jump)).toBe(5);
  });
  it('playing from outside the D', () => {
    const v = play(frame({}, { placement: 'd' }), layout(3), { first: [1] });
    expect(v.fouls[0]).toMatchObject({ rule: 'from-d', points: 4 });
  });
  it('seven: reds twice in a row, or a foul with no colour nominated', () => {
    const at = layout(3);
    const cue = at[0]!;
    const red = at[1]!;
    const angle = Math.atan2(red.y - cue.y, red.x - cue.x);
    const twice = play(
      frame({ on: 'colour' }),
      at,
      { first: [1] },
      { ...nominate(16), shot: { angle } },
    );
    expect(twice.fouls[0]).toMatchObject({ rule: 'seven', points: 7 });
    expect(foulOf(play(frame({ on: 'colour' }), at, { cuePocketed: true }))).toBe(7);
    // Aiming at the colour but catching a red on the way is an ordinary foul.
    const yellow = at.find((b) => b.id === 16)!;
    const aimed = Math.atan2(yellow.y - cue.y, yellow.x - cue.x);
    const clip = play(
      frame({ on: 'colour' }),
      at,
      { first: [1] },
      { ...nominate(16), shot: { angle: aimed } },
    );
    expect(foulOf(clip)).toBe(4);
  });
  it('only the highest penalty counts, and earlier points stay', () => {
    const v = play(frame({ points: [9, 2], visit: 9 }), layout(3), {
      first: [16],
      pocketed: pots(21),
      cuePocketed: true,
    });
    expect(v.state.snooker!.points).toEqual([9, 9]);
  });
});

describe('after a foul', () => {
  const m = (s: FrameState, balls: Ball[]): MatchState => ({
    config: {
      game: 'snooker',
      bestOf: 1,
      teams: [
        [0, 2],
        [1, 3],
      ],
      reds: 15,
    },
    score: [0, 0],
    frameNumber: 1,
    frame: s,
    balls,
  });
  it('the opponent plays or makes the same player play again', () => {
    const v = play(frame(), layout(3), { first: [1], cuePocketed: true });
    // As the match does it: the offender's side moves on in its order.
    const s = m({ ...v.state, order: [1, 0] }, v.balls);
    expect(s.frame.choice!.options).toEqual(['play', 'play-again']);
    const next = choose(table, s, 'play', 1);
    expect(next.frame).toMatchObject({ team: 1, placement: 'd', phase: 'play' });
    expect(at(next.balls, 0).state).toBe('on');
    const again = choose(table, s, 'play-again', 1);
    expect(again.frame).toMatchObject({ team: 0, placement: 'd' });
    expect(activeSeat(again)).toBe(0);
  });

  describe('foul and a miss', () => {
    it('is called when a ball on could be hit, and the position can be put back', () => {
      const before = layout(3);
      const v = play(
        frame(),
        before,
        { first: [21] },
        { after: layout(3, COLOURS, { x: 0, y: 0.3 }) },
      );
      expect(v.rule).toBe('miss');
      expect(v.state.choice!.options).toEqual(['play', 'play-again', 'replace']);
      const back = choose(table, m({ ...v.state, order: [1, 0] }, v.balls), 'replace', 1);
      expect(back.frame).toMatchObject({ team: 0, snooker: { on: 'red', misses: 1 } });
      expect(at(back.balls, 0)).toMatchObject({ x: 0.9, y: -0.5 });
      expect(activeSeat(back)).toBe(0);
    });
    it('is not called when a side needs penalty points, before or because of the shot', () => {
      const need = play(frame({ points: [0, 30], on: 21 }), layout(0, [20, 21]), {});
      expect(need.state.choice!.options).not.toContain('replace');
      const because = play(frame({ points: [0, 9], on: 20 }), layout(0, [20, 21]), {});
      expect(because.state.choice!.options).not.toContain('replace');
    });
    it('is not called after a legal first contact', () => {
      const v = play(frame(), layout(3), { first: [1], cuePocketed: true });
      expect(v.state.choice!.options).not.toContain('replace');
    });
    it('is not called when the ball on cannot be hit', () => {
      const ring = Array.from({ length: 6 }, (_, i) => {
        const a = (i * Math.PI) / 3;
        return makeBall(16 + i, 2 * R * Math.cos(a), 2 * R * Math.sin(a));
      });
      const boxed = [makeBall(0, 1, 0.5), makeBall(1, 0, 0), ...ring];
      expect(canReach(table, boxed, [1])).toBe(false);
      expect(canReach(table, boxed, [16])).toBe(true);
      expect(play(frame(), boxed, {}).state.choice!.options).not.toContain('replace');
    });
    it('with a full-ball path: second miss warns, whatever the score; third loses', () => {
      const second = play(frame({ misses: 1, points: [0, 200] }), layout(3), {});
      expect(second.message).toContain('Warning');
      expect(second.state.snooker!.misses).toBe(2);
      const third = play(frame({ misses: 2 }), layout(3), {});
      expect(third.state).toMatchObject({ phase: 'over', winner: 1 });
      expect(third.rule).toBe('miss-frame');
    });
    it('any choice but putting the balls back ends the sequence', () => {
      const v = play(frame({ misses: 1 }), layout(3), {});
      for (const id of ['play', 'play-again'] as const) {
        expect(choose(table, m(v.state, v.balls), id, 1).frame.snooker!.misses).toBe(0);
      }
      expect(play(frame({ misses: 2 }), layout(3), { first: [1] }).state.snooker!.misses).toBe(0);
    });
  });

  describe('free ball', () => {
    // The black hides the only red from the cue ball.
    const red = makeBall(1, 1.4, 0.4);
    const wall = makeBall(21, 1.2, 0.4);
    const snookered = [
      makeBall(0, 0.9, 0.4),
      red,
      wall,
      ...layout(0, [16, 17, 18, 19, 20]).slice(1),
    ];
    it('is given only when snookered', () => {
      expect(
        play(frame(), layout(3), { first: [21] }, { after: snookered }).state.snooker!.freeBall,
      ).toBe(true);
      expect(play(frame(), layout(3), { first: [21] }).state.snooker!.freeBall).toBe(false);
    });
    it('is lost when the offender plays again', () => {
      const v = play(frame(), layout(3), { first: [21] }, { after: snookered });
      expect(choose(table, m(v.state, v.balls), 'play', 1).frame.snooker!.freeBall).toBe(true);
      expect(choose(table, m(v.state, v.balls), 'play-again', 1).frame.snooker!.freeBall).toBe(
        false,
      );
    });
    const s = frame({ freeBall: true });
    it('counts as the ball on, is spotted, and a colour comes next', () => {
      expect(nominable(s, snookered)).toEqual([21, 16, 17, 18, 19, 20]);
      const v = play(s, snookered, { first: [21], pocketed: pots(21) }, nominate(21));
      expect(v.state.snooker).toMatchObject({ points: [1, 0], on: 'colour' });
      expect(at(v.balls, 21).state).toBe('on');
      const both = play(s, snookered, { first: [21], pocketed: pots(21, 1) }, nominate(21));
      expect(both.state.snooker!.points).toEqual([2, 0]);
    });
    it('on a colour, free ball and ball on together score once', () => {
      const k = frame({ freeBall: true, on: 19 });
      const v = play(
        k,
        layout(0, [19, 20, 21]),
        { first: [20], pocketed: pots(19, 20) },
        nominate(20),
      );
      expect(v.state.snooker).toMatchObject({ points: [5, 0], on: 20 });
      expect(at(v.balls, 20).state).toBe('on');
      expect(at(v.balls, 19).state).toBe('pocketed');
    });
    it('hitting it second is a foul; together with a ball on is not', () => {
      const v = play(s, snookered, { first: [1] }, nominate(21));
      expect(v.fouls[0]).toMatchObject({ rule: 'not-on', points: 4 });
      const after = layout(1);
      expect(play(s, snookered, { first: [21, 1] }, { ...nominate(21), after }).fouls).toEqual([]);
    });
    it('snookering the opponent behind it is a foul, except with only pink and black', () => {
      const v = play(s, snookered, { first: [21] }, nominate(21));
      expect(v.fouls[0]).toMatchObject({ rule: 'free-ball', points: 4 });
      const two = [makeBall(0, 0, 0), makeBall(20, 1, 0), makeBall(21, 0.5, 0)];
      const ok = play(frame({ freeBall: true, on: 20 }), two, { first: [21] }, nominate(21));
      expect(ok.fouls).toEqual([]);
    });
  });
});

describe('snookered', () => {
  const cue = makeBall(0, 0, 0);
  it('needs both edges of a ball on clear', () => {
    expect(isSnookered(table, [cue, makeBall(1, 1, 0)], [1], false)).toBe(false);
    const half = [cue, makeBall(1, 1, 0), makeBall(21, 0.5, 2.5 * R)];
    expect(isSnookered(table, half, [1], false)).toBe(true);
    expect(hasFullPath(table, half, [1])).toBe(true);
    const wide = [cue, makeBall(1, 1, 0), makeBall(21, 0.5, 4 * R)];
    expect(isSnookered(table, wide, [1], false)).toBe(false);
  });
  it('a red never hides another red, and one open red is enough', () => {
    const line = [cue, makeBall(1, 1, 0), makeBall(2, 0.5, 0)];
    expect(isSnookered(table, line, [1, 2], false)).toBe(false);
    const one = [cue, makeBall(1, 1, 0), makeBall(21, 0.5, 0), makeBall(2, 0, 0.5)];
    expect(isSnookered(table, one, [1, 2], false)).toBe(false);
  });
  it('in hand: only if hidden from every point of the D', () => {
    const line = baulkLine(table);
    const open = [makeBall(0, 0, 0), makeBall(1, line + 0.6, 0), makeBall(21, line + 0.3, 0)];
    expect(isSnookered(table, open, [1], true)).toBe(false);
    const wall = Array.from({ length: 9 }, (_, i) => makeBall(16 + i, line + 0.5, (i - 4) * 2 * R));
    expect(
      isSnookered(table, [makeBall(0, 0, 0), makeBall(1, line + 0.56, 0), ...wall], [1], true),
    ).toBe(true);
  });
  it('the nearest blocking ball is the one that counts', () => {
    const two = [cue, makeBall(1, 1.4, 0), makeBall(20, 0.4, 0), makeBall(21, 0.8, 0)];
    expect(isSnookeredBy(table, two, [1], 20)).toBe(true);
    expect(isSnookeredBy(table, two, [1], 21)).toBe(false);
  });
});

describe('touching ball', () => {
  it('playing away from a touching ball that is on needs no contact', () => {
    expect(play(frame(), layout(3), { touching: [1] }).fouls).toEqual([]);
    expect(play(frame(), layout(3), { touching: [21] }).fouls[0]!.rule).toBe('cue-ball');
  });
  it('the report finds it, and tells a push from playing away', () => {
    const balls = [makeBall(0, 0, 0), makeBall(1, 2 * R, 0), makeBall(21, 0.5, 0.5)];
    const go = (angle: number) => {
      const shot: Shot = { angle, power: 0.1, side: 0, top: 0, elevation: 0 };
      return reportShot(table, balls, shot, playShot(table, balls, { shot, chalk: 1, seed: 1 }));
    };
    expect(go(Math.PI)).toMatchObject({ touching: [1], first: [] });
    expect(go(0)).toMatchObject({ touching: [1], first: [1] });
  });
});

describe('jump shot', () => {
  const go = (balls: Ball[], s: Partial<Shot>) => {
    const shot: Shot = { angle: 0, power: 0.6, side: 0, top: 0, elevation: 0, ...s };
    return reportShot(table, balls, shot, playShot(table, balls, { shot, chalk: 1, seed: 1 }));
  };
  it('flying over a ball is one; a flat shot past or through balls is not', () => {
    const balls = [makeBall(0, 0, 0), makeBall(1, 0.2, 0), makeBall(2, 1.2, 0)];
    const over = go(balls, { elevation: 0.9, power: 0.8 });
    expect(over.first).not.toEqual([1]);
    expect(over.jumped).toBe(true);
    expect(go(balls, {}).jumped).toBe(false);
    expect(go(balls, { angle: 0.35 }).jumped).toBe(false);
  });
});

describe('spotting colours', () => {
  it('own spot, then the highest free spot', () => {
    const taken = [
      ...layout(0, [17, 18, 19, 20]),
      makeBall(21, 0, 0.5),
      makeBall(1, SPOTS.black.x, 0),
    ];
    expect(at(spotColour(table, taken, 21), 21)).toMatchObject({
      x: SPOTS.yellow.x,
      y: SPOTS.yellow.y,
    });
  });
  it('the highest value goes first', () => {
    const balls = [
      makeBall(1, SPOTS.black.x, 0),
      makeBall(2, SPOTS.pink.x, 0),
      makeBall(20, 0, 0.5),
      makeBall(21, 0, 0.4),
    ];
    const v = spotColours(table, balls, [20, 21]);
    expect(at(v, 21)).toMatchObject(SPOTS.blue);
    expect(at(v, 20)).toMatchObject(SPOTS.brown);
  });
  it('all taken: as near as possible towards the top cushion, touching nothing', () => {
    const full = Object.values(SPOTS).map((p, i) => makeBall(i + 1, p.x, p.y));
    const v = at(spotColour(table, [...full, makeBall(19, 0, 0.6)], 19), 19);
    expect(v.y).toBe(0);
    expect(v.x).toBeGreaterThan(2 * R);
    expect(v.x).toBeLessThan(2 * R + 0.003);
  });
});

describe('end of frame', () => {
  const black = layout(0, [21]);
  it('potting the black ends it', () => {
    const v = play(frame({ on: 21, points: [20, 26] }), black, { first: [21], pocketed: pots(21) });
    expect(v.state).toMatchObject({ phase: 'over', winner: 0 });
  });
  it('a foul on the black ends it, even for the side ahead before it', () => {
    const v = play(frame({ on: 21, points: [26, 20] }), black, { first: [21], cuePocketed: true });
    expect(v.state).toMatchObject({ phase: 'over', winner: 1 });
  });
  it('level scores: black re-spotted, a random side plays from the D, first score decides', () => {
    const tie = play(
      frame({ on: 21, points: [20, 27] }),
      black,
      { first: [21], pocketed: pots(21) },
      { coin: 1 },
    );
    expect(tie.state).toMatchObject({
      phase: 'play',
      team: 1,
      placement: 'd',
      snooker: { decider: true },
    });
    expect(at(tie.balls, 21)).toMatchObject({ state: 'on', ...SPOTS.black });
    const foul = play({ ...tie.state, placement: 'none' }, black, {});
    expect(foul.state).toMatchObject({ phase: 'over', winner: 0 });
  });
  const match = (k: Partial<SnookerState>, balls: Ball[]): MatchState => ({
    config: { game: 'snooker', bestOf: 1, teams: [[0], [1]] },
    score: [0, 0],
    frameNumber: 1,
    frame: frame(k),
    balls,
  });
  it('can be claimed with only the black left and a lead of more than 7', () => {
    expect(canClaimFrame(match({ on: 21, points: [27, 20] }, black))).toBe(false);
    const m = match({ on: 21, points: [28, 20] }, black);
    expect(canClaimFrame(m)).toBe(true);
    expect(claimFrame(m).winner).toBe(0);
    expect(canClaimFrame(match({ points: [28, 20] }, layout(1)))).toBe(false);
  });
  it('a frame can be conceded only by a side that needs penalty points', () => {
    const m = match({ on: 20, points: [0, 14] }, layout(0, [20, 21]));
    expect(canConcedeFrame(m, 0)).toBe(true);
    expect(canConcedeFrame(m, 1)).toBe(false);
    expect(concedeFrame(m, 0).score).toEqual([0, 1]);
    expect(canConcedeFrame(match({ on: 20, points: [0, 13] }, layout(0, [20, 21])), 0)).toBe(false);
  });
  it('a re-rack during the re-spotted black only resets the black', () => {
    const m = match({ on: 21, points: [27, 27], decider: true }, [
      makeBall(0, 0, 0),
      makeBall(21, 0, 0.3),
    ]);
    const n = rerack(table, m, 1);
    expect(n.frame.snooker!.points).toEqual([27, 27]);
    expect(at(n.balls, 21)).toMatchObject(SPOTS.black);
    expect(n.balls).toHaveLength(2);
  });
});

describe('6 reds', () => {
  const six = { sixReds: true };
  it('warns at the fourth miss and changes the options at the fifth', () => {
    // No full path here, so the three-miss rule does not come first.
    const hidden = [makeBall(0, 0, 0), makeBall(1, 1, 0), makeBall(21, 0.5, 0)];
    const fourth = play(frame({ missRun: 3 }), hidden, {}, six);
    expect(fourth.message).toContain('Warning');
    expect(fourth.state.choice!.options).toContain('replace');
    const fifth = play(frame({ missRun: 4 }), hidden, {}, six);
    expect(fifth.state.choice!.options).toEqual(['play', 'play-again', 'cue-anywhere']);
    const m: MatchState = {
      config: { game: 'snooker', bestOf: 1, teams: [[0], [1]], reds: 6 },
      score: [0, 0],
      frameNumber: 1,
      frame: { ...fifth.state, snooker: { ...fifth.state.snooker!, freeBall: true } },
      balls: fifth.balls,
    };
    expect(choose(table, m, 'cue-anywhere', 1).frame).toMatchObject({
      team: 1,
      placement: 'anywhere',
      snooker: { freeBall: false, missRun: 0 },
    });
  });
  it('the opponent may not be snookered behind the nominated colour', () => {
    const balls = [makeBall(0, 0, 0), makeBall(1, 1, 0), makeBall(21, 0.5, 0)];
    const s = frame({ on: 'colour' });
    const v = play(s, balls, { first: [21] }, { ...six, ...nominate(21) });
    expect(v.fouls[0]).toMatchObject({ rule: 'six-reds', points: 7 });
    expect(play(s, balls, { first: [21] }, nominate(21)).fouls).toEqual([]);
  });
});

it('a whole shot through the match engine', () => {
  const m: MatchState = {
    ...startMatch(table, { game: 'snooker', bestOf: 1, teams: [[0], [1]], reds: 15 }, 1),
    balls: [makeBall(0, 0, 0.5), makeBall(1, 0, 0.7), makeBall(21, 1.4, 0)],
  };
  m.frame = { ...m.frame, team: 0, placement: 'none' };
  const shot: Shot = { angle: Math.PI / 2, power: 0.15, side: 0, top: 0, elevation: 0 };
  const sim = playShot(table, m.balls, { shot, chalk: 1, seed: 1 });
  const { match } = judge(table, m, shot, sim, {});
  expect(match.frame).toMatchObject({ team: 0, snooker: { points: [1, 0], on: 'colour' } });
});
