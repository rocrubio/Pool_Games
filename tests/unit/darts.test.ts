import { describe, expect, it } from 'vitest';
import {
  activeSeat,
  activeSide,
  bed,
  bedAt,
  bedWords,
  checkout,
  DartsCore,
  ORDER,
  readDarts,
  seatAverage,
  sideAverage,
  spotOf,
  suggestion,
  type DartsConfig,
  type DartsState,
  type Multiplier,
} from '../../src/darts';

const config = (over: Partial<DartsConfig> = {}): DartsConfig => ({
  game: '501',
  doubleOut: true,
  bestOf: 1,
  teams: [[0], [1]],
  ...over,
});

/** "T20", "D16", "5", "25", "Bull" or "-" for a dart off the scoring area. */
function aimAt(name: string) {
  if (name === '-') return { x: 0, y: 0.19 };
  if (name === 'Bull') return spotOf(25, 2);
  if (name === '25') return spotOf(25, 1);
  const m = name[0] === 'T' ? 3 : name[0] === 'D' ? 2 : 1;
  return spotOf(Number(name.replace(/^[TD]/, '')), m);
}
const release = (name: string) => ({ aim: aimAt(name), error: { x: 0, y: 0 } });

/** Throws the darts in turn, whoever is up. */
function play(core: DartsCore, darts: string): DartsState {
  for (const name of darts.split(' ')) {
    expect(core.throwDart(activeSeat(core.state), release(name)), name).toBeDefined();
  }
  return core.state;
}

/** A match with side 0 to throw and every score set. */
function at(scores: number[], over: Partial<DartsConfig> = {}): DartsCore {
  const c = DartsCore.start(config(over), 1);
  return DartsCore.resume({ ...c.state, starter: 0, scores });
}

describe('board', () => {
  const r = (mm: number, degrees = 0) => {
    const a = (degrees * Math.PI) / 180;
    return bedAt((mm / 1000) * Math.sin(a), (mm / 1000) * Math.cos(a)).name;
  };

  it('has every ring edge', () => {
    const edges: [number, string][] = [
      [0, 'Bull'],
      [6.34, 'Bull'],
      [6.36, '25'],
      [15.89, '25'],
      [15.91, '20'],
      [98.99, '20'],
      [99.01, 'T20'],
      [106.99, 'T20'],
      [107.01, '20'],
      [161.99, '20'],
      [162.01, 'D20'],
      [169.99, 'D20'],
      [170.01, 'Miss'],
      [400, 'Miss'],
    ];
    for (const [mm, name] of edges) expect(r(mm), `${mm} mm`).toBe(name);
  });

  it('has every number in the standard order, with sharp sector edges', () => {
    ORDER.forEach((n, i) => {
      for (const off of [-8.9, 0, 8.9]) {
        expect(r(50, i * 18 + off)).toBe(`${n}`);
        expect(r(103, i * 18 + off)).toBe(`T${n}`);
        expect(r(166, i * 18 + off)).toBe(`D${n}`);
      }
      expect(r(50, i * 18 + 9.1)).toBe(`${ORDER[(i + 1) % 20]}`);
    });
    expect(bedAt(0.13, 0).name).toBe('6');
    expect(bedAt(0, -0.13).name).toBe('3');
    expect(bedAt(-0.13, 0).name).toBe('11');
  });

  it('finds the middle of every bed and values it', () => {
    for (const n of ORDER) {
      for (const m of [1, 2, 3] as Multiplier[]) {
        const p = spotOf(n, m);
        expect(bedAt(p.x, p.y)).toEqual(bed(n, m));
        expect(bed(n, m).value).toBe(n * m);
      }
    }
    for (const m of [1, 2] as Multiplier[]) {
      const p = spotOf(25, m);
      expect(bedAt(p.x, p.y).value).toBe(25 * m);
    }
    expect(bedAt(NaN, 0).value).toBe(0);
    expect(
      ['T20', 'D5', '7', '25', 'Bull', '-'].map((n) => bedWords(bedAt(aimAt(n).x, aimAt(n).y))),
    ).toEqual(['Treble 20', 'Double 5', '7', 'Twenty-five', 'Bull', 'No score']);
  });
});

describe('501 and 301', () => {
  it('counts every dart down, straight in', () => {
    const c = at([501, 501]);
    expect(play(c, 'T20').scores).toEqual([441, 501]);
    const s = play(c, '20 D20');
    expect(s.scores).toEqual([381, 501]);
    expect(s.last).toMatchObject({ seat: 0, scored: 120, bust: false });
    expect(s.message).toBe('Double 20. 120 scored, 381 left.');
    expect(activeSide(s)).toBe(1);
    expect(DartsCore.start(config({ game: '301' }), 1).state.scores).toEqual([301, 301]);
  });

  it.each([
    ['below zero', 30, 'T20', 'Bust: more than you had left.'],
    ['1 left', 21, '20', 'Bust: 1 left cannot be finished on a double.'],
    ['zero on a single', 20, '20', 'Bust: only a double or the bull can finish.'],
    ['zero on the outer bull', 25, '25', 'Bust: only a double or the bull can finish.'],
    ['zero on a treble', 60, 'T20', 'Bust: only a double or the bull can finish.'],
  ])('busts when %s and ends the visit at once', (_, score, dart, message) => {
    const s = play(at([score, 501]), dart);
    expect(s.scores).toEqual([score, 501]);
    expect(s.message).toBe(message);
    expect(s.last).toMatchObject({ bust: true, scored: 0 });
    expect(s.visit).toEqual([]);
    expect(activeSide(s)).toBe(1);
    expect(s.stats[0]).toMatchObject({ darts: 3, total: 0 });
  });

  it('takes back the whole visit on a late bust', () => {
    const s = play(at([100, 501]), '20 20 T20');
    expect(s.scores[0]).toBe(100);
    expect(s.stats[0]).toEqual({ darts: 3, total: 0, checkout: 0 });
  });

  it('finishes on a double or the inner bull with double out', () => {
    for (const [score, dart] of [
      [40, 'D20'],
      [50, 'Bull'],
      [2, 'D1'],
    ] as const) {
      const s = play(at([score, 501]), dart);
      expect(s).toMatchObject({ phase: 'over', winner: 0, legWinner: 0 });
      expect(s.stats[0]!.checkout).toBe(score);
    }
    const s = play(at([170, 501]), 'T20 T20 Bull');
    expect(s.stats[0]!.checkout).toBe(170);
    expect(s.message).toBe('Bull. Match won with 170!');
  });

  it('finishes with any dart when straight out, and may stand on 1', () => {
    const straight = { doubleOut: false };
    for (const [score, dart] of [
      [20, '20'],
      [60, 'T20'],
      [25, '25'],
    ] as const) {
      expect(play(at([score, 501], straight), dart).winner).toBe(0);
    }
    expect(play(at([21, 501], straight), '20').scores[0]).toBe(1);
    expect(play(at([19, 501], straight), '20').last?.bust).toBe(true);
  });

  it('suggests a finish for the darts left', () => {
    const c = at([100, 501]);
    expect(suggestion(c.state)?.map((b) => b.name)).toEqual(['T20', 'D20']);
    play(c, 'T20');
    expect(suggestion(c.state)?.map((b) => b.name)).toEqual(['D20']);
    expect(suggestion(at([169, 501]).state)).toBeUndefined();
    expect(suggestion(DartsCore.start(config({ game: 'cricket' }), 1).state)).toBeUndefined();
  });
});

describe('checkout', () => {
  const impossible = [169, 168, 166, 165, 163, 162, 159];

  it('is right for every score with one, two and three darts, double out and straight', () => {
    const all = [0, 1, 2, 3].flatMap((m) =>
      m
        ? [
            ...ORDER.map((n) => bed(n, m as Multiplier)),
            ...(m < 3 ? [bed(25, m as Multiplier)] : []),
          ]
        : [],
    );
    for (const doubleOut of [true, false]) {
      // Every total that can really be finished, worked out the long way.
      let reach = new Set([0]);
      const can: Set<number>[] = [];
      let sums = new Set<number>();
      for (let darts = 1; darts <= 3; darts++) {
        for (const a of reach) {
          for (const b of all) if (!doubleOut || b.multiplier === 2) sums.add(a + b.value);
        }
        can.push(new Set(sums));
        reach = new Set([...reach].flatMap((a) => [a, ...all.map((b) => a + b.value)]));
        sums = new Set(sums);
      }
      for (let score = 1; score <= 181; score++) {
        for (let darts = 1; darts <= 3; darts++) {
          const way = checkout(score, darts, doubleOut);
          expect(!!way, `${score} in ${darts}`).toBe(can[darts - 1]!.has(score));
          if (!way) continue;
          expect(way.length).toBeLessThanOrEqual(darts);
          expect(way.reduce((n, b) => n + b.value, 0)).toBe(score);
          if (doubleOut) expect(way.at(-1)!.multiplier).toBe(2);
        }
      }
    }
    for (const n of impossible) expect(checkout(n, 3, true)).toBeUndefined();
  });

  it('chooses sensibly', () => {
    const names = (n: number, doubleOut = true) =>
      checkout(n, 3, doubleOut)
        ?.map((b) => b.name)
        .join(' ');
    expect(names(40)).toBe('D20');
    expect(names(32)).toBe('D16');
    expect(names(50)).toBe('Bull');
    expect(names(41)).toMatch(/^\d+ D\d+$/);
    expect(names(100)).toBe('T20 D20');
    expect(names(170)).toBe('T20 T20 Bull');
    expect(names(20, false)).toBe('20');
    expect(names(180, false)).toBe('T20 T20 T20');
  });
});

describe('cricket', () => {
  const start = (teams = [[0], [1]]) =>
    at(
      teams.map(() => 0),
      { game: 'cricket', teams },
    );

  it('counts marks: single 1, double 2, treble 3, outer bull 1, inner 2', () => {
    const s = play(start(), '20 D19 T18');
    expect(s.marks[0]).toEqual([1, 2, 3, 0, 0, 0, 0]);
    expect(s.last?.scored).toBe(6);
    const b = play(start(), '25 Bull 14');
    expect(b.marks[0]).toEqual([0, 0, 0, 0, 0, 0, 3]);
    expect(b.scores[0]).toBe(0);
  });

  it('scores on a closed number only while another side has it open', () => {
    const c = start();
    let s = play(c, 'T20 20 D20');
    expect(s.scores).toEqual([60, 0]);
    // Side 1 closes it: dead for both.
    s = play(c, 'T20 T20 -');
    expect(s.scores).toEqual([60, 0]);
    expect(s.message).toBe('No score, nothing for cricket.');
    s = play(c, 'T20');
    expect(s.scores).toEqual([60, 0]);
    expect(s.message).toBe('Treble 20, the 20 is done with.');
  });

  it('closes and scores with one dart, 25 for each further bull mark', () => {
    const c = start();
    expect(play(c, '20 20 T20').scores[0]).toBe(40);
    play(c, '- - -');
    const s = play(c, 'Bull Bull');
    expect(s.marks[0]![6]).toBe(3);
    expect(s.scores[0]).toBe(65);
    expect(s.message).toBe('Closed the bull, 25 points on the bull.');
  });

  const nearly = (scores: number[]) => {
    const c = start();
    return DartsCore.resume({
      ...c.state,
      scores,
      marks: [
        [3, 3, 3, 3, 3, 3, 2],
        [0, 0, 0, 0, 0, 0, 0],
      ],
    });
  };

  it('is won with everything closed and nobody ahead', () => {
    expect(play(nearly([10, 10]), '25').winner).toBe(0);
    expect(play(nearly([20, 10]), '25').winner).toBe(0);
  });

  it('is not won while another side has more points', () => {
    const c = nearly([0, 30]);
    expect(play(c, '25').winner).toBeUndefined();
    play(c, '- - - - -');
    // Scoring past the leader then wins it.
    expect(play(c, '20 20').winner).toBe(0);
  });
});

describe('round the clock', () => {
  const start = (teams = [[0], [1]]) =>
    at(
      teams.map(() => 0),
      { game: 'clock', teams },
    );

  it('goes 1 to 20 in order, any ring one step', () => {
    const c = start();
    const s = play(c, '2 D1 T2');
    expect(s.scores[0]).toBe(2);
    expect(s.message).toBe('Treble 2. Next: 3.');
    expect(s.last?.scored).toBe(2);
  });

  it('ends on the bull, outer or inner', () => {
    for (const dart of ['25', 'Bull']) {
      const c = at([19, 0], { game: 'clock' });
      expect(play(c, '20').message).toBe('20. Next: the bull.');
      expect(play(c, dart)).toMatchObject({ winner: 0, phase: 'over' });
    }
  });

  it('is shared by a team', () => {
    const c = start([
      [0, 2],
      [1, 3],
    ]);
    const s = play(c, '1 2 3 - - - 4');
    expect(activeSeat(s)).toBe(2);
    expect(s.scores[0]).toBe(4);
  });
});

describe('practice', () => {
  const start = () => DartsCore.start(config({ game: 'practice', teams: [[0]] }), 3);

  it('counts the average and the hits on the target, and resets', () => {
    const c = start();
    expect(c.setTarget({ number: 20, multiplier: 3 })).toBe(true);
    let s = play(c, 'T20 20 T20 T20');
    expect(s.hits).toBe(3);
    expect(seatAverage(s, 0)).toBe(150);
    expect(c.setTarget({ number: 20 })).toBe(true);
    expect(c.state.hits).toBe(0);
    expect(play(c, '20 D20').hits).toBe(2);
    expect(c.setTarget(undefined)).toBe(true);
    expect(c.reset()).toBe(true);
    s = c.state;
    expect([s.hits, s.visit.length, s.scores[0], seatAverage(s, 0)]).toEqual([0, 0, 0, 0]);
  });

  it('refuses bad targets, and is only for practice', () => {
    const c = start();
    expect(c.setTarget({ number: 21 })).toBe(false);
    expect(c.setTarget({ number: 25, multiplier: 3 })).toBe(false);
    const other = DartsCore.start(config(), 1);
    expect(other.setTarget({ number: 1 })).toBe(false);
    expect(other.reset()).toBe(false);
  });
});

describe('turns, teams and legs', () => {
  it('goes A1, B1, A2, B2 with one score for a team', () => {
    const c = at([501, 501], {
      teams: [
        [0, 2],
        [1, 3],
      ],
    });
    const seats: number[] = [];
    for (let i = 0; i < 5; i++) {
      seats.push(activeSeat(c.state));
      play(c, '20 20 20');
    }
    expect(seats).toEqual([0, 1, 2, 3, 0]);
    expect(c.state.scores).toEqual([321, 381]);
    expect(sideAverage(c.state, 0)).toBe(60);
    expect(seatAverage(c.state, 2)).toBe(60);
  });

  it('lets only the seat whose turn it is throw', () => {
    const c = at([501, 501]);
    expect(c.throwDart(1, release('20'))).toBeUndefined();
    expect(c.throwDart(0, release('20'))?.dart.bed.name).toBe('20');
  });

  it('starts at random from the seed', () => {
    const starters = new Set(
      Array.from({ length: 40 }, (_, i) => DartsCore.start(config(), i).state.starter),
    );
    expect(starters.size).toBe(2);
    expect(DartsCore.start(config(), 5).state).toEqual(DartsCore.start(config(), 5).state);
  });

  it.each([
    [2, 1, 1],
    [2, 3, 2],
    [2, 5, 3],
    [3, 5, 3],
    [4, 3, 2],
  ] as const)(
    'with %i sides, best of %i needs %i legs and the start goes round',
    (n, bestOf, need) => {
      const teams = Array.from({ length: n }, (_, i) => [i]);
      let c = DartsCore.start(config({ teams, bestOf }), 2);
      const starters: number[] = [];
      while (c.state.winner === undefined) {
        starters.push(c.state.starter);
        // Side 0 takes out 40 as soon as it is up.
        while (activeSide(c.state) !== 0) play(c, '- - -');
        c = DartsCore.resume({ ...c.state, scores: c.state.scores.map(() => 40) });
        play(c, 'D20');
        if (c.state.winner === undefined) {
          expect(c.throwDart(activeSeat(c.state), release('20'))).toBeUndefined();
          expect(c.nextLeg()).toBe(true);
          expect(c.state.scores).toEqual(teams.map(() => 501));
        }
      }
      expect(c.state.legs[0]).toBe(need);
      expect(c.nextLeg()).toBe(false);
      starters.forEach((s, i) => expect(s).toBe((starters[0]! + i) % n));
    },
  );

  it('rejects setups that are not allowed', () => {
    const bad: Partial<DartsConfig>[] = [
      { teams: [[0]] },
      { teams: [[0], [1], [2], [3], [4]] },
      { teams: [[0, 1], [2]] },
      { teams: [[0], [2]] },
      { game: 'practice' },
      { bestOf: 7 as 5 },
    ];
    for (const over of bad) expect(() => DartsCore.start(config(over), 1)).toThrow();
  });
});

describe('saving', () => {
  it('goes on exactly after being sent or stored', () => {
    for (const game of ['501', 'cricket', 'clock'] as const) {
      const c = DartsCore.start(config({ game, bestOf: 3 }), 4);
      play(c, 'T20 20 1 2 D19');
      const saved = readDarts(JSON.parse(JSON.stringify(c.state)));
      expect(saved).toBeDefined();
      const d = DartsCore.resume(saved!);
      expect(play(d, 'T18 3 Bull')).toEqual(play(c, 'T18 3 Bull'));
    }
  });

  it('refuses a state that makes no sense', () => {
    const c = DartsCore.start(config(), 1);
    play(c, '20');
    const s = c.state;
    const bad: unknown[] = [
      undefined,
      null,
      7,
      {},
      { ...s, config: { ...s.config, game: '401' } },
      { ...s, scores: [501] },
      { ...s, scores: [502, 501] },
      { ...s, starter: 2 },
      { ...s, phase: 'done' },
      { ...s, stats: [] },
      { ...s, marks: [[4], [0]] },
      { ...s, visit: [{ ...s.visit[0], bed: bed(20, 3) }] },
      { ...s, visit: [{ at: { x: 'a', y: 0 } }] },
      { ...s, winner: 0 },
    ];
    for (const v of bad) expect(readDarts(v)).toBeUndefined();
    expect(readDarts(s)).toBe(s);
  });

  it('refuses bad throw data from another computer', () => {
    const c = at([501, 501]);
    const zero = { x: 0, y: 0 };
    const bad: unknown[] = [
      undefined,
      null,
      'x',
      {},
      { aim: zero },
      { aim: { x: NaN, y: 0 }, error: zero },
      { aim: zero, error: { x: Infinity, y: 0 } },
      { aim: { x: 0.6, y: 0 }, error: zero },
      { aim: zero, error: { x: 0, y: 0.31 } },
      { aim: { x: '0', y: 0 }, error: zero },
    ];
    for (const v of bad) expect(c.throwDart(0, v)).toBeUndefined();
    expect(c.state.visit).toEqual([]);
  });
});
