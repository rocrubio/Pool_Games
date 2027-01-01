import { describe, expect, it } from 'vitest';
import {
  BALL,
  barIndex,
  BARS,
  FoosballMatch,
  packSim,
  unpackSim,
  readKeptFoosball,
  RULES,
  TABLE,
  type FoosConfig,
  type FoosEvent,
} from '../../src/foosball';

const config = (over: Partial<FoosConfig> = {}): FoosConfig => ({
  mode: '1v1',
  goals: 3,
  games: 1,
  computer: [],
  ...over,
});
const start = (over: Partial<FoosConfig> = {}, seed = 1) => FoosballMatch.start(config(over), seed);

function run(m: FoosballMatch, seconds: number): FoosEvent[] {
  const events: FoosEvent[] = [];
  for (let t = 0; t < seconds - 1e-9; t += 0.05) events.push(...m.advance(0.05));
  return events;
}
const of = (events: FoosEvent[], type: FoosEvent['type']) => events.filter((e) => e.type === type);

/** Waits for the ball to be in play. */
function serve(m: FoosballMatch): void {
  while (m.state.phase !== 'play') m.advance(0.01);
}

/** Puts the ball somewhere, as it is. */
function drop(m: FoosballMatch, x: number, y = 0, vx = 0, vy = 0): void {
  Object.assign(m.state.sim.ball, { x, y, z: BALL.radius, vx, vy, vz: 0 });
  Object.assign(m.state.sim.ball, { wx: -vy / BALL.radius, wy: vx / BALL.radius, wz: 0 });
}

/** Rolls the ball into the goal that `side` attacks, from behind the keeper. */
function score(m: FoosballMatch, side: 0 | 1): FoosEvent[] {
  serve(m);
  m.state.sim.protect = -1;
  const dir = side === 0 ? 1 : -1;
  drop(m, dir * 0.575, 0.05, dir * 1.5);
  return run(m, 0.8);
}

describe('the first ball', () => {
  it('rolls in through the side hole at the middle line, with a seeded random push', () => {
    const first = (seed: number) => {
      const m = start({}, seed);
      expect(m.stopped).toBe(true);
      const events: FoosEvent[] = [];
      while (!of(events, 'rollin').length) events.push(...m.advance(0.001));
      return { ...m.state.sim.ball };
    };
    const a = first(7);
    expect(a.x).toBe(0);
    expect(a.y).toBeLessThan(-TABLE.width / 2 + 0.03);
    expect(a.vy).toBeGreaterThan(0.5);
    expect(Math.abs(a.vx)).toBeGreaterThanOrEqual(0.1);
    expect(first(7)).toEqual(a);
    expect(first(8)).not.toEqual(a);
    const sides = Array.from({ length: 40 }, (_, i) => Math.sign(first(i).vx));
    expect(sides).toContain(1);
    expect(sides).toContain(-1);
  });
});

describe('goals', () => {
  it('count once the ball has dropped and stayed in the box', () => {
    const m = start();
    const events = score(m, 0);
    expect(of(events, 'goal').map((e) => e.side)).toEqual([0]);
    expect(m.state.goals).toEqual([1, 0]);
    expect(m.state.phase).toBe('kickoff');
    expect(m.state.kickoff).toBe(1);
  });

  it('do not count for a ball that comes out again', () => {
    const m = start();
    serve(m);
    drop(m, 0.64, 0.08, 9);
    Object.assign(m.state.sim.ball, { z: 0.035, vz: 1.2, wy: 0 });
    const events = run(m, 0.6);
    expect(of(events, 'goal')).toEqual([]);
    expect(m.state.phase).toBe('play');
    expect(m.state.sim.ball.x).toBeLessThan(0.6);
  });

  for (const goals of RULES.goals) {
    it(`a game goes to ${goals}`, () => {
      const m = start({ goals });
      let events: FoosEvent[] = [];
      for (let i = 0; i < goals; i++) {
        expect(m.state.phase).not.toBe('over');
        events = score(m, 1);
        if (m.state.phase === 'kickoff') kick(m);
      }
      expect(of(events, 'match').map((e) => e.side)).toEqual([1]);
      expect(m.state.winner).toBe(1);
      // A finished match is kept as finished.
      expect(m.keep()).toMatchObject({ winner: 1, games: [0, 1] });
      expect(FoosballMatch.resume(m.keep(), 2).state.phase).toBe('over');
    });
  }

  it('best of 3 needs two games, and the next starts after a break', () => {
    const m = start({ games: 3 });
    const game = (side: 0 | 1): FoosEvent[] => {
      let events: FoosEvent[] = [];
      for (let i = 0; i < 3; i++) {
        events = score(m, side);
        if (m.state.phase === 'kickoff') kick(m);
      }
      return events;
    };
    expect(of(game(0), 'game')).toHaveLength(1);
    expect(m.state.phase).toBe('between');
    expect(m.stopped).toBe(true);
    expect(m.keep().goals).toEqual([0, 0]);
    run(m, RULES.gameBreak);
    expect(m.state.goals).toEqual([0, 0]);
    game(1);
    run(m, RULES.gameBreak);
    const last = game(0);
    expect(of(last, 'match')).toHaveLength(1);
    expect(m.state.games).toEqual([2, 1]);
  });
});

/** The conceding midfield presses shoot, and the ball rolls to its feet. */
function kick(m: FoosballMatch): FoosEvent[] {
  const seat = m.state.seats.findIndex(
    (s) => s.side === m.state.kickoff && (s.half === 'all' || s.half === 'attack'),
  );
  m.input(seat, { role: 2, key: 'shoot', down: true });
  m.input(seat, { role: 2, key: 'shoot', down: false });
  return run(m, 1);
}

describe('the kick-off', () => {
  it('waits behind the midfield of the side that let the goal in', () => {
    const m = start();
    score(m, 0);
    const bar = barIndex(1, 2);
    const x = m.state.sim.ball.x;
    expect((x - BARS[bar]!.x) * -1).toBeLessThan(0);
    run(m, 5);
    expect(m.state.sim.ball.x).toBe(x);
    // Only that midfield's shoot key starts it.
    m.input(0, { role: 2, key: 'shoot', down: true });
    m.input(1, { role: 3, key: 'shoot', down: true });
    run(m, 0.5);
    expect(m.state.rolling).toBe(false);
  });

  it('rolls to the feet on the press, which does not wind the bar up', () => {
    const m = start();
    score(m, 0);
    const bar = barIndex(1, 2);
    expect(m.input(1, { role: 2, key: 'shoot', down: true })).toBe(true);
    run(m, 0.2);
    expect(m.state.sim.bars[bar]!.mode).toBe(0);
    expect(m.state.sim.bars[bar]!.a).toBeCloseTo(0, 6);
    m.input(1, { role: 2, key: 'shoot', down: false });
    run(m, 0.8);
    expect(m.state.phase).toBe('play');
    const ahead = (m.state.sim.ball.x - BARS[bar]!.x) * -1;
    expect(ahead).toBeCloseTo(RULES.kickoffAhead, 3);
    expect(m.state.sim.protect).toBe(1);
  });

  it("is nobody else's until the midfield side has touched it", () => {
    const m = start();
    score(m, 0);
    kick(m);
    const theirs = barIndex(0, 3);
    // Sent at the other side's attack, it goes straight through them.
    drop(m, BARS[theirs]!.x + 0.1, 0.08, -1.5);
    let events = run(m, 0.1);
    expect(events.filter((e) => e.bar === theirs)).toEqual([]);
    expect(m.state.sim.ball.x).toBeLessThan(BARS[theirs]!.x);
    // A ball in the goal before that touch counts for nothing.
    drop(m, -0.575, 0.05, -1.5);
    m.state.sim.protect = 1;
    events = run(m, 0.8);
    expect(of(events, 'goal')).toEqual([]);
    expect(of(events, 'dead')).toHaveLength(1);
  });

  it("is everybody's after that touch", () => {
    const m = start();
    score(m, 0);
    kick(m);
    m.input(1, { role: 2, key: 'shoot', down: true });
    run(m, 0.06);
    m.input(1, { role: 2, key: 'shoot', down: false });
    run(m, 0.15);
    expect(m.state.sim.protect).toBe(-1);
  });
});

describe('dead balls', () => {
  it('still for 3 s where no bar reaches: in again through the side hole', () => {
    const m = start();
    serve(m);
    // Only the crown of the floor keeps it from rolling; hold it there.
    let events: FoosEvent[] = [];
    for (let i = 0; i < 400 && !events.length; i++) {
      drop(m, 0.15, 0.1);
      events = of(m.advance(0.01), 'dead');
      if (i < 280) expect(events).toEqual([]);
    }
    expect(events.map((e) => e.reason)).toEqual(['still']);
    expect(m.state.sim.live).toBe(false);
    expect(of(run(m, 2), 'rollin')).toHaveLength(1);
  });

  it('a ball somebody can reach stays theirs, but not for more than 15 s', () => {
    const m = start();
    serve(m);
    const x = BARS[barIndex(0, 2)]!.x - 0.045;
    let dead: FoosEvent[] = [];
    let waited = 0;
    while (!dead.length && waited < 20) {
      drop(m, x, 0.15);
      dead = of(m.advance(0.1), 'dead');
      waited += 0.1;
    }
    expect(dead.map((e) => e.reason)).toEqual(['held']);
    expect(waited).toBeGreaterThan(14.8);
    expect(waited).toBeLessThan(15.3);
  });

  it('off the table', () => {
    const m = start();
    serve(m);
    drop(m, 0, 0.3, 0, 3);
    m.state.sim.ball.z = 0.22;
    expect(of(run(m, 0.2), 'dead').map((e) => e.reason)).toEqual(['off']);
  });
});

describe('pause', () => {
  it('stops everything until any player goes on, after a count of 3', () => {
    const m = start();
    serve(m);
    m.input(0, { role: 2, key: 'up', down: true });
    m.advance(0.05);
    expect(m.pause(0)).toBe(true);
    expect(of(m.advance(0.01), 'pause').map((e) => e.seat)).toEqual([0]);
    const ball = { ...m.state.sim.ball };
    const time = m.time;
    expect(m.input(1, { role: 2, key: 'up', down: true })).toBe(false);
    run(m, 10);
    expect(m.state.sim.ball).toEqual(ball);
    expect(m.time).toBe(time);
    // Nothing is left held down.
    expect(m.state.sim.bars.some((b) => b.up || b.down || b.shoot)).toBe(false);
    expect(m.unpause(1)).toBe(true);
    expect(run(m, RULES.countdown - 0.1)).toEqual([]);
    expect(m.time).toBe(time);
    expect(of(run(m, 0.2), 'resume')).toHaveLength(1);
    expect(m.time).toBeGreaterThan(time);
  });
});

describe('two against two', () => {
  it('one holds keeper and defence, the other midfield and attack', () => {
    const m = start({ mode: '2v2' });
    expect(m.state.seats).toEqual([
      { side: 0, half: 'defence' },
      { side: 0, half: 'attack' },
      { side: 1, half: 'defence' },
      { side: 1, half: 'attack' },
    ]);
    expect(m.barsOf(0)).toEqual([0, 1]);
    expect(m.barsOf(3)).toEqual([4, 2]);
    expect(m.input(0, { role: 2, key: 'up', down: true })).toBe(false);
    expect(m.input(1, { role: 2, key: 'up', down: true })).toBe(true);
  });

  it('a swap needs the partner and waits for a stop of play', () => {
    const m = start({ mode: '2v2' });
    serve(m);
    expect(m.askSwap(0)).toBe(true);
    run(m, 0.1);
    expect(m.state.seats[0]!.half).toBe('defence');
    m.askSwap(1);
    expect(m.state.swaps[0]).toBe(true);
    expect(m.state.seats[0]!.half).toBe('defence');
    drop(m, 0, 0.3, 0, 3);
    m.state.sim.ball.z = 0.22;
    const events = run(m, 0.2);
    expect(of(events, 'swap').map((e) => e.side)).toEqual([0]);
    expect(m.state.seats.map((s) => s.half)).toEqual(['attack', 'defence', 'defence', 'attack']);
  });

  it('happens at once when play is stopped, and a computer partner always agrees', () => {
    const m = start({ mode: '2v2', computer: [false, false, false, true] });
    m.askSwap(2);
    expect(m.state.seats[2]!.half).toBe('attack');
    expect(m.state.seats[3]!.half).toBe('defence');
    expect(start().askSwap(0)).toBe(false);
  });
});

describe('practice', () => {
  it('is one player, the other bars still, with a ball back on a key and no winner', () => {
    const m = start({ mode: 'practice' });
    expect(m.state.seats).toHaveLength(1);
    expect(m.input(1, { role: 2, key: 'up', down: true })).toBe(false);
    serve(m);
    expect(m.putBack()).toBe(true);
    expect(of(run(m, 2), 'rollin')).toHaveLength(1);
    for (let i = 0; i < 4; i++) score(m, 0);
    expect(m.state.goals).toEqual([4, 0]);
    expect(m.state.winner).toBeUndefined();
    expect(start().putBack()).toBe(false);
    expect(start({ mode: 'practice', side: 1 }).state.seats[0]!.side).toBe(1);
  });
});

describe('a kept match', () => {
  it('keeps the score and goes on with a fresh ball through the side hole', () => {
    const m = start({ mode: '2v2', goals: 5, games: 3 });
    score(m, 0);
    const kept = readKeptFoosball(JSON.parse(JSON.stringify(m.keep())))!;
    const again = FoosballMatch.resume(kept, 9);
    expect(again.state.goals).toEqual([1, 0]);
    expect(again.state.phase).toBe('rollin');
    expect(of(run(again, 2), 'rollin')).toHaveLength(1);
    expect(readKeptFoosball({ ...kept, goals: [9, 0] })).toBeUndefined();
    expect(readKeptFoosball({ ...kept, config: { mode: 'x' } })).toBeUndefined();
    expect(readKeptFoosball(null)).toBeUndefined();
  });

  it('the state is plain data that another end can go on from', () => {
    const m = start();
    serve(m);
    const copy = FoosballMatch.from(JSON.parse(JSON.stringify(m.state)))!;
    run(m, 1);
    run(copy, 1);
    expect(copy.state).toEqual(m.state);
  });
});

describe('practice', () => {
  it('holds the other bars up, level, through play, a new ball, the network and keeping', () => {
    const m = start({ mode: 'practice', side: 1 });
    const theirs = BARS.flatMap((b, i) => (b.side === 0 ? [i] : []));
    const up = (match: FoosballMatch): void => {
      for (const i of theirs) expect(match.state.sim.bars[i]!.a).toBeCloseTo(Math.PI / 2, 2);
    };
    up(m);
    serve(m);
    run(m, 1);
    m.putBack();
    run(m, 2);
    up(m);
    up(FoosballMatch.from(JSON.parse(JSON.stringify(m.state)))!);
    up(FoosballMatch.resume(m.keep(), 2));
    const back = unpackSim(packSim(m.state.sim))!;
    for (const i of theirs) expect(back.bars[i]!.mode).toBe(6);
    for (const b of start().state.sim.bars) expect(b.mode).toBe(0);
  });
});
