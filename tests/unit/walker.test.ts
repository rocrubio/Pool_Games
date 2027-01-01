import { describe, expect, test } from 'vitest';
import { GIRTH, stuck, Walker, type Steering } from '../../src/game/walker';
import { ARRIVALS, ROOM, START, TABLES } from '../../src/render/room/plan';

const keys = (ahead: number, side = 0, fast = false): Steering => ({ ahead, side, fast });
const walk = (w: Walker, seconds: number, to: Steering, people = [] as never[]): void => {
  for (let t = 0; t < seconds; t += 1 / 60) w.step(1 / 60, to, people);
};
/** The same numbers every time. */
const dice = (seed: number) => (): number => {
  seed = (seed * 16807) % 2147483647;
  return seed / 2147483647;
};

describe('walking', () => {
  test('starts on free floor', () => {
    expect(stuck(START)).toBe(false);
  });

  test('the people of a room come in apart on free floor', () => {
    for (const a of ARRIVALS) expect(stuck(a)).toBe(false);
    for (const [i, a] of ARRIVALS.entries()) {
      for (const b of ARRIVALS.slice(i + 1)) {
        expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThan(1);
        // Neither stands in the middle of what the other looks at.
        const [dx, dz] = [b.x - a.x, b.z - a.z];
        const ahead = (dx * Math.sin(a.turn) + dz * Math.cos(a.turn)) / Math.hypot(dx, dz);
        expect(Math.abs(ahead)).toBeLessThan(0.5);
      }
    }
  });

  test('goes where the eyes look, and to the right of it', () => {
    const w = new Walker();
    w.place(-3.2, 4.5, Math.PI);
    walk(w, 0.3, keys(1));
    expect(w.z).toBeLessThan(4.4);
    expect(w.ahead).toBeGreaterThan(0.5);
    // Facing north, the right hand is in the east.
    w.place(-3.2, 4.5, Math.PI);
    walk(w, 0.3, keys(0, 1));
    expect(w.x).toBeGreaterThan(-3.1);
    expect(Math.abs(w.ahead)).toBeLessThan(1e-6);
  });

  test('dragging to the right looks to the right, and the head does not roll over', () => {
    const w = new Walker();
    w.place(2.9, 7.3, Math.PI);
    w.look(100, 0);
    expect(Math.sin(w.turn)).toBeGreaterThan(0);
    w.look(0, 1e5);
    expect(w.pitch).toBeGreaterThan(-Math.PI / 2);
    w.look(0, -1e5);
    expect(w.pitch).toBeLessThan(Math.PI / 2);
  });

  test('stops at a table and slides along its side', () => {
    const t = TABLES.eight;
    const w = new Walker();
    w.place(t.x, t.z + t.hz + 0.7, Math.PI);
    walk(w, 2, keys(1));
    expect(w.z).toBeGreaterThan(t.z + t.hz + GIRTH - 0.01);
    expect(w.speed).toBeLessThan(0.3);
    const x = w.x;
    w.turn = Math.PI - 0.8;
    walk(w, 0.8, keys(1));
    expect(w.x - x).toBeGreaterThan(0.4);
  });

  test('never gets into anything or stuck, whatever the keys', () => {
    for (let seed = 1; seed <= 12; seed++) {
      const roll = dice(seed * 977);
      const w = new Walker();
      for (let i = 0; i < 120; i++) {
        w.look((roll() - 0.5) * 900, 0);
        const to = keys(Math.round(roll() * 2 - 0.6), Math.round(roll() * 2 - 1), roll() > 0.5);
        const dt = roll() > 0.8 ? 0.1 : 1 / 60;
        for (let n = 0; n < 25; n++) {
          w.step(dt, to);
          expect(stuck(w), JSON.stringify([seed, i, w.x, w.z])).toBe(false);
        }
      }
      // Some direction is always open.
      const from = { x: w.x, z: w.z };
      const far = [0, 1, 2, 3, 4, 5, 6, 7].map((k) => {
        w.place(from.x, from.z, (k * Math.PI) / 4);
        walk(w, 0.6, keys(1));
        return Math.hypot(w.x - from.x, w.z - from.z);
      });
      expect(Math.max(...far)).toBeGreaterThan(0.3);
    }
  });

  test('walls hold at any speed', () => {
    const w = new Walker();
    w.step(0.5, keys(1, 0, true));
    for (let i = 0; i < 40; i++) w.step(0.5, keys(-1, 0, true));
    expect(w.x).toBeLessThan(ROOM.east);
    expect(w.z).toBeLessThan(ROOM.south);
  });

  test('people slow you down but let you by', () => {
    const w = new Walker();
    w.place(-3.2, 6.5, Math.PI);
    const someone = [{ x: -3.2, z: 5.5, r: 0.24 }];
    for (let i = 0; i < 240; i++) w.step(1 / 60, keys(1), someone);
    expect(w.z).toBeLessThan(5.2);
  });

  test('is put on the nearest free floor', () => {
    const w = new Walker();
    w.place(TABLES.nine.x, TABLES.nine.z, 0);
    expect(stuck(w)).toBe(false);
  });
});
