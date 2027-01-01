import { describe, expect, it } from 'vitest';
import {
  advanceSim,
  barIndex,
  BARS,
  copySim,
  createSim,
  FOOSBALL_KEYS,
  packSim,
  PACKED_BYTES,
  powerOf,
  ROLES,
  simTime,
  SLIDE,
  SWING,
  unpackSim,
} from '../../src/foosball';
import { key, run, speed, table } from './foosballHelp';

const keeper = barIndex(0, 0);
const mid = barIndex(0, 2);
const theirMid = barIndex(1, 2);
const midX = BARS[mid]!.x;

describe('sliding', () => {
  it('a tap moves the bar one exact small step, at once', () => {
    const s = createSim();
    key(s, mid, 'up', true, 0);
    key(s, mid, 'up', false, 0.05);
    run(s, 0.03);
    expect(s.bars[mid]!.s).toBeGreaterThan(0.9 * SLIDE.tapStep);
    run(s, 0.3);
    expect(s.bars[mid]!.s).toBeCloseTo(SLIDE.tapStep, 4);
  });

  it('Shift makes a tap four times finer, and a run too', () => {
    const tap = createSim();
    key(tap, mid, 'up', true, 0, true);
    key(tap, mid, 'up', false, 0.05, true);
    run(tap, 0.3);
    expect(tap.bars[mid]!.s).toBeCloseTo(SLIDE.tapStep / SLIDE.fineFactor, 4);

    const held = (fine: boolean): number => {
      const s = createSim();
      key(s, keeper, 'up', true, 0, fine);
      run(s, 0.17);
      return s.bars[keeper]!.s;
    };
    expect(held(false) / held(true)).toBeGreaterThan(3.5);
    expect(held(false) / held(true)).toBeLessThan(4.5);
  });

  it('held, it speeds up and crosses wall to wall in about a quarter of a second', () => {
    BARS.forEach(({ side, role }, i) => {
      const s = createSim();
      key(s, i, 'down', true, 0);
      run(s, 1);
      const half = ROLES[role]!.travel / 2;
      expect(Math.abs(s.bars[i]!.s)).toBeCloseTo(half, 3);
      key(s, i, 'down', false);
      run(s, 0.2);
      const from = s.bars[i]!.s;
      key(s, i, 'up', true);
      const start = simTime(s);
      while (Math.abs(s.bars[i]!.s + from) > 0.005) run(s, 0.001);
      expect(simTime(s) - start).toBeGreaterThan(0.18);
      expect(simTime(s) - start).toBeLessThan(0.36);
      // Away from the player: +y for one side, -y for the other.
      expect(Math.sign(s.bars[i]!.s)).toBe(side === 0 ? 1 : -1);
    });
  });

  it('stops dead on release, without drifting', () => {
    for (const bar of [keeper, mid]) {
      const s = createSim();
      key(s, bar, 'up', true, 0);
      run(s, 0.17);
      const at = s.bars[bar]!.s;
      key(s, bar, 'up', false);
      run(s, 0.08);
      const rest = s.bars[bar]!.s;
      expect(rest - at).toBeGreaterThanOrEqual(0);
      expect(rest - at).toBeLessThan(bar === keeper ? 0.045 : 0.012);
      run(s, 1);
      expect(s.bars[bar]!.s).toBeCloseTo(rest, 4);
      expect(Math.abs(s.bars[bar]!.v)).toBeLessThan(1e-3);
    }
  });

  it('hits the rubber stop and bounces a little', () => {
    const s = createSim();
    key(s, mid, 'up', true, 0);
    const events = run(s, 0.6);
    expect(events.some((e) => e.type === 'stop' && e.bar === mid)).toBe(true);
    expect(s.bars[mid]!.s).toBeLessThanOrEqual(ROLES[2]!.travel / 2 + 1e-9);
  });

  it('several bars move at once and do not disturb each other', () => {
    const all = createSim();
    const one = createSim();
    for (const bar of [0, 1, 3, 5]) key(all, bar, 'up', true, 0);
    key(one, 3, 'up', true, 0);
    run(all, 0.2);
    run(one, 0.2);
    expect(all.bars[3]).toEqual(one.bars[3]);
    for (const bar of [0, 1, 5]) expect(all.bars[bar]!.s).toBeGreaterThan(0.02);
  });

  it('does not depend on how the time is cut into frames', () => {
    const play = (frame: number) => {
      const s = table(midX + 0.03, 0.01);
      key(s, mid, 'up', true, 0.013);
      key(s, mid, 'shoot', true, 0.05);
      key(s, mid, 'up', false, 0.21);
      key(s, mid, 'shoot', false, 0.4004);
      for (let t = frame; t < 1; t += frame) advanceSim(s, t);
      advanceSim(s, 1);
      return s;
    };
    const smooth = play(1 / 240);
    for (const frame of [1 / 60, 1 / 23, 0.0007, 0.5]) expect(play(frame)).toEqual(smooth);
  });
});

/** Speed the ball leaves at after holding shoot so long, struck from just in front of the bar. */
function shot(hold: number, ahead = 0.025): number {
  const s = table(midX + ahead, 0);
  key(s, mid, 'shoot', true, 0);
  key(s, mid, 'shoot', false, hold);
  let best = 0;
  while (simTime(s) < hold + 0.08) {
    run(s, 0.001);
    best = Math.max(best, speed(s));
  }
  return best;
}

describe('shooting', () => {
  it('a full shot leaves at 9 to 12 m/s and a tap under 1 m/s', () => {
    for (const ahead of [0.02, 0.03]) {
      expect(shot(0.65, ahead)).toBeGreaterThan(9);
      expect(shot(0.65, ahead)).toBeLessThan(12);
      expect(shot(0.05, ahead)).toBeGreaterThan(0.2);
      expect(shot(0.05, ahead)).toBeLessThan(1);
    }
  });

  it('strength follows the winding time', () => {
    const speeds = [0.08, 0.2, 0.3, 0.4, 0.5, 0.6].map((hold) => shot(hold));
    for (let i = 1; i < speeds.length; i++) expect(speeds[i]!).toBeGreaterThan(speeds[i - 1]!);
    expect(powerOf(0.05)).toBe(0);
    expect(powerOf(SWING.windTime)).toBe(1);
  });

  it('swings back further the longer it is held, never past its stops, and comes back', () => {
    const s = createSim();
    key(s, mid, 'shoot', true, 0);
    run(s, 0.2);
    const early = s.bars[mid]!.a;
    run(s, 0.6);
    const full = s.bars[mid]!.a;
    expect(early).toBeLessThan(0);
    expect(full).toBeLessThan(early);
    expect(full).toBeGreaterThan(-SWING.backStop);
    key(s, mid, 'shoot', false);
    let front = 0;
    for (let i = 0; i < 400; i++) {
      run(s, 0.001);
      front = Math.max(front, s.bars[mid]!.a);
      expect(Math.abs(s.bars[mid]!.a)).toBeLessThanOrEqual(SWING.backStop + 1e-9);
    }
    // 80 to 100 degrees.
    expect(front).toBeGreaterThan((80 * Math.PI) / 180);
    expect(front).toBeLessThan((100 * Math.PI) / 180);
    run(s, 1);
    expect(s.bars[mid]!.a).toBeCloseTo(0, 3);
  });

  it('lets the ball pass beneath raised players', () => {
    for (const vx of [0.6, 2, 6]) {
      const s = table(midX - 0.11, 0);
      key(s, mid, 'shoot', true, 0);
      s.live = false;
      run(s, 0.6);
      s.live = true;
      s.ball.vx = vx;
      s.ball.wy = vx / 0.017;
      const events = run(s, 0.17 / vx);
      expect(events.filter((e) => e.bar === mid)).toEqual([]);
      expect(s.ball.x).toBeGreaterThan(midX + 0.04);
    }
  });

  it('a hanging player stops the same ball', () => {
    const s = table(midX - 0.11, 0, 2);
    const events = run(s, 0.1);
    expect(events.some((e) => e.type === 'foot' && e.bar === mid)).toBe(true);
    expect(s.ball.x).toBeLessThan(midX);
  });
});

describe('keys', () => {
  it('are the table of the rules, by position on the keyboard', () => {
    const rows = ['QWE', 'UIO', 'ASD', 'JKL'];
    rows.forEach((row, role) => {
      expect([...row].map((c) => FOOSBALL_KEYS[`Key${c}`])).toEqual([
        { role, key: 'up' },
        { role, key: 'shoot' },
        { role, key: 'down' },
      ]);
    });
    expect(Object.keys(FOOSBALL_KEYS)).toHaveLength(12);
  });
});

describe('network form', () => {
  it('packs the table small and gets it back', () => {
    const s = table(0.2, -0.1, 3.5, -1);
    key(s, mid, 'up', true, 0);
    key(s, theirMid, 'shoot', true, 0);
    run(s, 0.3);
    const bytes = packSim(s);
    expect(bytes.byteLength).toBe(PACKED_BYTES);
    expect(PACKED_BYTES).toBeLessThan(200);
    const back = unpackSim(bytes)!;
    expect(back.tick).toBe(s.tick);
    expect(back.ball.x).toBeCloseTo(s.ball.x, 3);
    expect(back.ball.vx).toBeCloseTo(s.ball.vx, 2);
    back.bars.forEach((b, i) => {
      expect(b.s).toBeCloseTo(s.bars[i]!.s, 4);
      expect(b.a).toBeCloseTo(s.bars[i]!.a, 3);
      expect([b.up, b.shoot, b.mode]).toEqual([s.bars[i]!.up, s.bars[i]!.shoot, s.bars[i]!.mode]);
    });
    // Both ends go on to nearly the same table.
    run(s, 0.1);
    run(back, 0.1);
    expect(back.bars[mid]!.s).toBeCloseTo(s.bars[mid]!.s, 3);
    expect(unpackSim(new Uint8Array(3))).toBeUndefined();
  });

  it('copies without sharing', () => {
    const s = table(0.1, 0.1);
    const c = copySim(s);
    run(c, 0.1);
    key(c, mid, 'up', true, 9);
    expect(s.tick).toBe(0);
    expect(s.queue).toEqual([]);
  });
});
