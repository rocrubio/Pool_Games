import { describe, expect, it } from 'vitest';
import { Band } from '../../src/audio/band';
import type { Samples } from '../../src/audio/dsp';
import { BAND_RATE } from '../../src/audio/instruments';
import { compose, perform } from '../../src/audio/music';
import { RECORDS, type RecordId } from '../../src/audio/records';
import { createRng } from '../../src/physics/dmath';

/** Every record from its first note, through its end, into the next performance. */

const R = BAND_RATE;
const STRETCH = 3;

/** One of the two filters of the loudness standard (BS.1770), run over the samples. */
function filter(s: ArrayLike<number>, b: number[], a: number[]): Float64Array {
  const out = new Float64Array(s.length);
  let s1 = 0;
  let s2 = 0;
  for (let i = 0; i < s.length; i++) {
    const x = s[i]!;
    const y = b[0]! * x + s1;
    s1 = b[1]! * x - a[0]! * y + s2;
    s2 = b[2]! * x - a[1]! * y;
    out[i] = y;
  }
  return out;
}

/** The ear's weighting: more for the highs, little for the deep bass. */
function weighted(s: Samples): Float64Array {
  let k = Math.tan((Math.PI * 1681.974) / R);
  let q = 0.70718;
  const high = 10 ** (4 / 20);
  const mid = high ** 0.49967;
  let a0 = 1 + k / q + k * k;
  const shelved = filter(
    s,
    [
      (high + (mid * k) / q + k * k) / a0,
      (2 * (k * k - high)) / a0,
      (high - (mid * k) / q + k * k) / a0,
    ],
    [(2 * (k * k - 1)) / a0, (1 - k / q + k * k) / a0],
  );
  k = Math.tan((Math.PI * 38.135) / R);
  q = 0.50033;
  a0 = 1 + k / q + k * k;
  return filter(shelved, [1, -2, 1], [(2 * (k * k - 1)) / a0, (1 - k / q + k * k) / a0]);
}

/** Integrated loudness in LUFS, quiet blocks left out. */
function loudness(left: Samples, right: Samples): number {
  const [l, r] = [weighted(left), weighted(right)];
  const block = 0.4 * R;
  const power: number[] = [];
  for (let from = 0; from + block <= l.length; from += block) {
    let sum = 0;
    for (let i = from; i < from + block; i++) sum += l[i]! ** 2 + r[i]! ** 2;
    power.push(sum / block);
  }
  const level = (p: number): number => -0.691 + 10 * Math.log10(p);
  const average = (list: number[]): number => list.reduce((a, b) => a + b, 0) / list.length;
  const heard = power.filter((p) => level(p) > -70);
  const gate = level(average(heard)) - 10;
  return level(average(heard.filter((p) => level(p) > gate)));
}

function play(id: RecordId) {
  const rng = createRng(9);
  const { seconds } = perform(id, compose(id, rng), rng);
  const band = new Band(id, 9);
  const count = Math.ceil((seconds + 16) / STRETCH);
  const sides = [new Float32Array(count * STRETCH * R), new Float32Array(count * STRETCH * R)];
  const started = performance.now();
  for (let i = 0; i < count; i++) {
    band.next(STRETCH).forEach((side, k) => sides[k]!.set(side, i * STRETCH * R));
  }
  const took = (performance.now() - started) / 1000;
  const [left, right] = sides as [Samples, Samples];
  const end = Math.round(seconds * R);
  return { left, right, seconds, end, speed: (count * STRETCH) / took };
}

const rms = (s: Samples, from: number, to: number): number => {
  const part = s.subarray(Math.round(from * R), Math.round(to * R));
  return Math.sqrt(part.reduce((a, v) => a + v * v, 0) / part.length);
};

/** What the jazz records measure, in LUFS. */
const JAZZ = -17;

describe('records, start to end and round again', () => {
  it.each(RECORDS.map((r) => r.id))('%s', (id) => {
    const { left, right, seconds, end, speed } = play(id);
    for (const side of [left, right]) {
      let peak = 0;
      let step = 0;
      let seam = 0;
      for (let i = 1; i < side.length; i++) {
        const jump = Math.abs(side[i]! - side[i - 1]!);
        peak = Math.max(peak, Math.abs(side[i]!));
        if (i % (STRETCH * R) === 0) seam = Math.max(seam, jump);
        else step = Math.max(step, jump);
      }
      expect(side.every(Number.isFinite)).toBe(true);
      expect(peak).toBeLessThan(0.9);
      // No jump where one stretch meets the next that the music does not make by itself.
      expect(seam).toBeLessThanOrEqual(step);
    }
    // Equally loud.
    const loud = loudness(left.subarray(0, end) as Samples, right.subarray(0, end) as Samples);
    expect(Math.abs(loud - JAZZ)).toBeLessThan(1);
    // It ends, there is a pause, and it begins again.
    expect(rms(left, seconds + 3, seconds + 3.9)).toBeLessThan(0.01);
    expect(rms(left, seconds + 5, seconds + 15)).toBeGreaterThan(0.02);
    // Many times faster than it is heard.
    expect(speed).toBeGreaterThan(8);
  });
});
