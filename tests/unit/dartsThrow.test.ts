import { describe, expect, it } from 'vitest';
import {
  BEST_MOMENT,
  BULL_HEIGHT,
  flightOf,
  Hand,
  LINE_DISTANCE,
  MIN_PRESS,
  readRelease,
  releaseError,
  ringAt,
  spotOf,
  bedAt,
  landingOf,
} from '../../src/darts';
import { createRng } from '../../src/physics/dmath';

const aim = { x: 0, y: 0 };

/** Furthest the hand strays from the aim over a minute. */
function spread(level: number, hand = new Hand(1), from = 0, to = 60): number {
  let max = 0;
  for (let t = from; t < to; t += 0.01) {
    const p = hand.point(t, aim, level);
    max = Math.max(max, Math.hypot(p.x, p.y));
  }
  return max;
}

describe('sway', () => {
  it('is soft and smooth', () => {
    const hand = new Hand(2);
    expect(spread(0)).toBeLessThan(0.007);
    expect(spread(0)).toBeGreaterThan(0.002);
    let last = hand.point(0, aim);
    for (let t = 1 / 60; t < 20; t += 1 / 60) {
      const p = hand.point(t, aim);
      expect(Math.hypot(p.x - last.x, p.y - last.y)).toBeLessThan(0.0006);
      last = p;
    }
  });

  it('grows with the drink level to 3.5 times', () => {
    expect(spread(0.5) / spread(0)).toBeCloseTo(2.25, 5);
    expect(spread(1) / spread(0)).toBeCloseTo(3.5, 5);
    expect(spread(9)).toBeCloseTo(spread(1), 9);
  });

  it('does not visibly come round again', () => {
    const hand = new Hand(3);
    const path = (from: number) =>
      Array.from({ length: 40 }, (_, i) => hand.point(from + i / 10, aim));
    const first = path(0);
    for (let from = 1; from < 120; from += 0.5) {
      const apart = path(from).reduce(
        (n, p, i) => n + Math.hypot(p.x - first[i]!.x, p.y - first[i]!.y),
        0,
      );
      expect(apart / 40).toBeGreaterThan(0.0003);
    }
  });

  it('is calmer for 2 s with Shift and then has to recover', () => {
    const hand = new Hand(1);
    const plain = new Hand(1);
    expect(hand.steady(10)).toBe(true);
    const size = (h: Hand, t: number) => Math.hypot(h.point(t, aim).x, h.point(t, aim).y);
    expect(size(hand, 11) / size(plain, 11)).toBeCloseTo(0.3);
    expect(size(hand, 13)).toBeCloseTo(size(plain, 13), 9);
    expect(hand.readyAt()).toBe(16);
    expect(hand.steady(15.9)).toBe(false);
    expect(hand.steady(16)).toBe(true);
    // Let go after half a second: a quarter of the recovery.
    hand.letGo(16.5);
    expect(hand.readyAt()).toBe(17.5);
    expect(size(hand, 17) / size(plain, 17)).toBeCloseTo(1);
  });
});

describe('the ring and the release', () => {
  it('closes to the best moment and opens again', () => {
    expect(ringAt(0)).toBe(1);
    expect(ringAt(BEST_MOMENT)).toBe(0);
    expect(ringAt(BEST_MOMENT / 2)).toBeCloseTo(0.5);
    expect(ringAt(BEST_MOMENT + 0.4)).toBeCloseTo(0.5);
    expect(ringAt(9)).toBe(1);
  });

  it('errs mostly in height by how far from the moment: early low, late high', () => {
    expect(releaseError(BEST_MOMENT).y).toBeCloseTo(0);
    expect(releaseError(BEST_MOMENT - 0.1).y).toBeCloseTo(-0.02);
    const late = releaseError(BEST_MOMENT + 0.1);
    expect(late.y).toBeCloseTo(0.02);
    expect(Math.abs(late.x)).toBeLessThan(Math.abs(late.y) / 4);
    expect(releaseError(100).y).toBe(0.25);
  });

  it('throws nothing on a very short press, a cancel or no press', () => {
    const hand = new Hand(1);
    expect(hand.ring(0)).toBeUndefined();
    expect(hand.release(1, aim)).toBeUndefined();
    hand.press(1);
    expect(hand.ring(1 + BEST_MOMENT)).toBe(0);
    expect(hand.release(1 + MIN_PRESS - 0.01, aim)).toBeUndefined();
    hand.press(2);
    hand.cancel();
    expect(hand.release(3, aim)).toBeUndefined();
  });

  it('gives data that passes the check, with the sway in the aim', () => {
    const hand = new Hand(4);
    hand.press(5);
    const r = hand.release(5 + BEST_MOMENT, spotOf(20, 3), 1)!;
    expect(r.aim).toEqual(hand.point(6, spotOf(20, 3), 1));
    expect(r.error.y).toBeCloseTo(0);
    expect(readRelease(JSON.parse(JSON.stringify(r)))).toEqual(r);
    hand.press(7);
    expect(readRelease(hand.release(99, { x: 2, y: -2 }))).toBeDefined();
  });
});

describe('flight', () => {
  it('goes from the line to the landing point and sticks with a slight tilt', () => {
    const r = { aim: spotOf(20, 3), error: { x: 0.01, y: -0.02 } };
    const f = flightOf(r);
    expect(f.stuck).toBe(true);
    expect(f.at(0).z).toBe(LINE_DISTANCE);
    const end = f.at(f.duration);
    expect(end.x).toBeCloseTo(landingOf(r).x);
    expect(end.y).toBeCloseTo(landingOf(r).y);
    expect(end.z).toBeCloseTo(0);
    expect(end.pitch).toBeLessThan(0);
    expect(end.pitch).toBeGreaterThan(-0.5);
    // An arc: it rises and comes down again.
    expect(f.at(f.hit / 2).y).toBeGreaterThan((f.at(0).y + end.y) / 2);
    expect(f.at(99)).toEqual(end);
    expect(f.at(-1)).toEqual(f.at(0));
  });

  it('falls to the floor when it misses the board', () => {
    const f = flightOf({ aim: { x: 0.25, y: 0.1 }, error: aim });
    expect(f.stuck).toBe(false);
    expect(f.duration).toBeGreaterThan(f.hit);
    expect(f.at(f.hit).z).toBeCloseTo(0);
    const end = f.at(f.duration);
    expect(end.y).toBeCloseTo(-BULL_HEIGHT);
    expect(end.z).toBeGreaterThan(0);
    expect(end.pitch).toBeCloseTo(-Math.PI / 2);
  });
});

describe('a sober player with good timing', () => {
  it('hits the treble 20 often but not always', () => {
    // Aim off by 5 mm and release off by 40 ms (standard deviations), plus the real sway.
    const random = createRng(8);
    const normal = () => Math.sqrt(-2 * Math.log(1 - random())) * Math.cos(2 * Math.PI * random());
    const hand = new Hand(9);
    const target = spotOf(20, 3);
    const darts = 30000;
    let hits = 0;
    let points = 0;
    for (let i = 0; i < darts; i++) {
      const at = i * 3.7;
      const held = BEST_MOMENT + 0.04 * normal();
      hand.press(at);
      const aimed = { x: target.x + 0.005 * normal(), y: target.y + 0.005 * normal() };
      const p = landingOf(hand.release(at + held, aimed)!);
      const b = bedAt(p.x, p.y);
      points += b.value;
      if (b.name === 'T20') hits++;
    }
    const rate = hits / darts;
    const average = (points / darts) * 3;
    expect(rate).toBeGreaterThan(0.2);
    expect(rate).toBeLessThan(0.45);
    expect(average).toBeGreaterThan(70);
    expect(average).toBeLessThan(110);
    process.stdout.write(`T20 rate ${rate.toFixed(3)}, average ${average.toFixed(1)}\n`);
  });
});
