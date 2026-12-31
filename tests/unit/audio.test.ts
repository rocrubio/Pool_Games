import { describe, expect, it } from 'vitest';
import { bar, BEATS } from '../../src/audio/music';
import * as samples from '../../src/audio/samples';
import { createRng } from '../../src/physics/dmath';

describe('sound', () => {
  const { RATE, ...effects } = samples;
  it.each(Object.entries(effects))('%s is audible, never clips and ends softly', (name, make) => {
    const s = make();
    expect(s.length / RATE).toBeLessThan(4);
    const peak = s.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
    expect(peak).toBeGreaterThan(0.5);
    expect(peak).toBeLessThanOrEqual(1.0001);
    if (name !== 'roll') expect(Math.abs(s.at(-1)!)).toBeLessThan(0.02);
  });

  it('writes varied bars that stay in range and in time', () => {
    const rng = createRng(3);
    const bars = Array.from({ length: 64 }, (_, n) => bar(n, rng));
    expect(new Set(bars.map((b) => JSON.stringify(b))).size).toBe(64);
    for (const n of bars.flat()) {
      expect(n.at).toBeGreaterThanOrEqual(0);
      expect(n.at).toBeLessThan(BEATS);
      expect(n.gain).toBeLessThanOrEqual(1);
      if (n.voice !== 'brush') {
        expect(n.pitch).toBeGreaterThan(30);
        expect(n.pitch).toBeLessThan(80);
      }
    }
    expect(bars.flat().some((n) => n.voice === 'lead')).toBe(true);
  });
});
