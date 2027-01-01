import { describe, expect, it } from 'vitest';
import {
  BALL,
  barIndex,
  BARS,
  FOOSBALL_KEYS,
  FoosballMatch,
  packSim,
  unpackSim,
  type FoosEvent,
} from '../../src/foosball';

const mid = barIndex(0, 2);
const midX = BARS[mid]!.x;

/** A practice table with the ball lying `ahead` of the midfield. */
function lying(ahead: number): FoosballMatch {
  const m = FoosballMatch.start({ mode: 'practice', goals: 3, games: 1, computer: [] }, 1);
  while (m.state.phase !== 'play') m.advance(0.01);
  const ball = { x: midX + ahead, y: 0, z: BALL.radius, vx: 0, vy: 0, vz: 0 };
  Object.assign(m.state.sim.ball, ball, { wx: 0, wy: 0, wz: 0 });
  return m;
}

function press(m: FoosballMatch, code: string, down = true): void {
  expect(m.input(0, { ...FOOSBALL_KEYS[code]!, down })).toBe(true);
}

function run(m: FoosballMatch, seconds: number): FoosEvent[] {
  const events: FoosEvent[] = [];
  for (let t = 0; t < seconds - 1e-9; t += 0.01) events.push(...m.advance(0.01));
  return events;
}

function hold(m: FoosballMatch, code: string, seconds: number): void {
  press(m, code);
  run(m, seconds);
  press(m, code, false);
}

const speed = (m: FoosballMatch): number => Math.hypot(m.state.sim.ball.vx, m.state.sim.ball.vy);
const bar = (m: FoosballMatch, i = mid) => m.state.sim.bars[i]!;
/** The ball's place from the midfield bar. */
const ahead = (m: FoosballMatch): number => m.state.sim.ball.x - midX;

describe('tilting', () => {
  it('Space alone does nothing', () => {
    const m = lying(0.045);
    press(m, 'Space');
    run(m, 0.5);
    expect(bar(m).a).toBe(0);
    expect(bar(m).mode).toBe(0);
  });

  it('holds the ball still under a foot, and the slide takes it along', () => {
    const m = lying(0.045);
    press(m, 'Space');
    press(m, 'KeyS');
    run(m, 1);
    expect(bar(m).a).toBeGreaterThan(0.4);
    expect(speed(m)).toBeLessThan(0.01);
    const at = ahead(m);
    run(m, 2);
    expect(Math.abs(ahead(m) - at)).toBeLessThan(0.002);
    let far = 0;
    let worst = 0;
    for (const [code, seconds] of [
      ['KeyA', 0.6],
      ['KeyD', 1.4],
      ['KeyA', 0.9],
    ] as const) {
      press(m, code);
      for (let t = 0; t < seconds; t += 0.05) {
        run(m, 0.05);
        far = Math.max(far, Math.abs(m.state.sim.ball.y));
        worst = Math.max(worst, Math.abs(m.state.sim.ball.y - bar(m).s));
      }
      press(m, code, false);
      run(m, 1.2);
      expect(Math.abs(m.state.sim.ball.y - bar(m).s)).toBeLessThan(0.006);
      expect(speed(m)).toBeLessThan(0.01);
    }
    expect(far).toBeGreaterThan(0.04);
    expect(worst).toBeLessThan(0.015);
  });

  it.each([
    ['the shoot key', 'KeyS'],
    ['Space', 'Space'],
  ])('letting go of %s brings the players back gently, with no shot', (_, code) => {
    const m = lying(0.045);
    press(m, 'Space');
    press(m, 'KeyS');
    run(m, 1);
    press(m, code, false);
    const events: FoosEvent[] = [];
    let fastest = 0;
    for (let i = 0; i < 100; i++) {
      events.push(...run(m, 0.01));
      fastest = Math.max(fastest, speed(m));
    }
    expect(fastest).toBeLessThan(0.15);
    expect(events.some((e) => e.type === 'swing')).toBe(false);
    expect(bar(m).mode).toBe(0);
    expect(Math.abs(bar(m).a)).toBeLessThan(0.05);
    // No wind-up either, until the key is pressed again.
    run(m, 0.5);
    expect(Math.abs(bar(m).a)).toBeLessThan(0.05);
  });

  it.each([
    [-0.03, 0.25],
    [-0.045, 0.08],
    [-0.055, 0.08],
  ])('a ball %f m behind gets to the front: aside, wind up, back, let go', (behind, wind) => {
    const m = lying(behind);
    hold(m, 'KeyA', 0.15);
    run(m, 0.4);
    press(m, 'KeyS');
    run(m, wind);
    hold(m, 'KeyD', 0.15);
    run(m, 0.4);
    press(m, 'KeyS', false);
    let top = -1;
    for (let i = 0; i < 60; i++) {
      run(m, 0.01);
      top = Math.max(top, ahead(m));
    }
    expect(top).toBeGreaterThan(0.03);
  });

  it('works on several bars at once, and crosses the network', () => {
    const m = lying(0.3);
    press(m, 'Space');
    press(m, 'KeyW');
    press(m, 'KeyI');
    press(m, 'KeyS');
    run(m, 0.5);
    const held = [barIndex(0, 0), barIndex(0, 1), mid];
    for (const i of held) expect(bar(m, i).mode).toBe(4);
    expect(bar(m, barIndex(0, 3)).mode).toBe(0);
    const back = unpackSim(packSim(m.state.sim))!;
    for (const i of held) expect(back.bars[i]).toMatchObject({ mode: 4, tilt: true });
    press(m, 'Space', false);
    run(m, 1);
    for (const i of held) expect(bar(m, i).mode).toBe(0);
  });
});

describe('what another end sends', () => {
  it('cannot leave a key change waiting in the far future or past', () => {
    const m = lying(0.3);
    for (const t of [1e12, -1e12, NaN, Infinity]) {
      expect(m.input(0, { role: 2, key: 'up', down: true, t })).toBe(true);
    }
    for (const i of m.state.sim.queue) {
      expect(i.t).toBeGreaterThanOrEqual(m.time);
      expect(i.t).toBeLessThanOrEqual(m.time + 0.1);
    }
    run(m, 0.2);
    expect(m.state.sim.queue).toHaveLength(0);
  });

  it('a state that is not a match is refused', () => {
    const good = () => JSON.parse(JSON.stringify(lying(0).state));
    expect(FoosballMatch.from(good())).toBeDefined();
    expect(FoosballMatch.from(null)).toBeUndefined();
    expect(FoosballMatch.from({})).toBeUndefined();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const breaks: ((s: any) => void)[] = [
      (s) => (s.phase = 'x'),
      (s) => (s.goals = [0]),
      (s) => (s.seats = []),
      (s) => (s.timer = null),
      (s) => (s.sim.ball.x = null),
      (s) => s.sim.bars.pop(),
      (s) => (s.sim.bars[0].a = 'x'),
      (s) => (s.sim.queue = [{ bar: 99, t: 0 }]),
      (s) => delete s.sim,
    ];
    for (const change of breaks) {
      const s = good();
      change(s);
      expect(FoosballMatch.from(s), String(change)).toBeUndefined();
    }
  });
});
