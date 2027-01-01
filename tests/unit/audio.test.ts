import { describe, expect, it } from 'vitest';
import { BEDS, impulse, loop } from '../../src/audio/ambience';
import { hertz, type Samples } from '../../src/audio/dsp';
import {
  BAND_RATE,
  bassNote,
  blow,
  feltNote,
  guitarNote,
  rhodesNote,
  vibesNote,
} from '../../src/audio/instruments';
import {
  flute,
  nylonNote,
  organNote,
  percussion,
  pianoNote,
  twangNote,
  type Percussion,
} from '../../src/audio/timbres';
import { EFFECTS, RATE, takes, type Effect } from '../../src/audio/samples';
import { createRng } from '../../src/physics/dmath';

/** Power spectrum by a radix-2 transform. */
function power(s: Samples, from: number, size: number): Float64Array {
  const re = new Float64Array(size);
  const im = new Float64Array(size);
  re.set(s.subarray(from, Math.min(s.length, from + size)));
  for (let i = 1, j = 0; i < size; i++) {
    let bit = size >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) [re[i], re[j]] = [re[j]!, re[i]!];
  }
  for (let len = 2; len <= size; len <<= 1) {
    for (let i = 0; i < size; i += len) {
      for (let k = 0; k < len / 2; k++) {
        const a = (-2 * Math.PI * k) / len;
        const p = i + k + len / 2;
        const x = re[p]! * Math.cos(a) - im[p]! * Math.sin(a);
        const y = re[p]! * Math.sin(a) + im[p]! * Math.cos(a);
        re[p] = re[i + k]! - x;
        im[p] = im[i + k]! - y;
        re[i + k]! += x;
        im[i + k]! += y;
      }
    }
  }
  return Float64Array.from({ length: size / 2 }, (_, i) => re[i]! ** 2 + im[i]! ** 2);
}

function centroid(s: Samples, rate = RATE, size = 8192): number {
  const p = power(s, 0, size);
  let sum = 0;
  let all = 0;
  p.forEach((v, i) => {
    sum += (v * i * rate) / size;
    all += v;
  });
  return sum / all;
}

const top = (s: Samples): number => s.reduce((m, v) => Math.max(m, Math.abs(v)), 0);

/** Seconds until the sound stays below a fraction of its peak. */
function fades(s: Samples, below: number): number {
  const limit = top(s) * below;
  let i = s.length - 1;
  while (i > 0 && Math.abs(s[i]!) < limit) i--;
  return i / RATE;
}

const mean = (list: number[]): number => list.reduce((a, b) => a + b, 0) / list.length;
const make = (name: Effect, layer: number): Samples[] => takes(name, layer, createRng(11));

describe('effects', () => {
  it.each(Object.keys(EFFECTS) as Effect[])('%s is clean', (name) => {
    for (let layer = 0; layer < EFFECTS[name].layers; layer++) {
      const all = make(name, layer);
      expect(new Set(all.map((s) => s.reduce((a, v) => a + v * v, 0))).size).toBe(all.length);
      for (const s of all) {
        expect(s.every(Number.isFinite)).toBe(true);
        expect(top(s)).toBeCloseTo(1, 4);
        if (name !== 'roll') expect(Math.abs(s.at(-1)!)).toBeLessThan(0.001);
      }
    }
  });

  it.each([
    ['click', 2, 2000, 5000, 0.03],
    ['strike', 1, 300, 1500, 0.06],
    ['cushion', 1, 80, 400, 0.09],
    ['slate', 0, 100, 900, 0.09],
    ['step', 0, 60, 500, 0.16],
    ['tick', 0, 300, 1500, 0.03],
    ['chalk', 0, 2000, 6000, 1.2],
    ['whump', 0, 40, 300, 0.2],
  ] as const)('%s has the right colour and length', (name, layer, low, high, longest) => {
    const all = make(name, layer);
    const colour = mean(all.map((s) => centroid(s)));
    expect(colour).toBeGreaterThan(low);
    expect(colour).toBeLessThan(high);
    expect(mean(all.map((s) => fades(s, 0.1)))).toBeLessThan(longest);
  });

  it.each(['click', 'strike', 'cushion', 'pocket', 'crack'] as const)(
    '%s gets brighter when harder',
    (name) => {
      const [soft, medium, hard] = [0, 1, 2].map((l) =>
        mean(make(name, l).map((s) => centroid(s))),
      );
      expect(medium!).toBeGreaterThan(soft!);
      expect(hard!).toBeGreaterThan(medium!);
    },
  );

  it.each(['woodWall', 'figure', 'rodStop'] as const)('%s gets brighter when harder', (name) => {
    const [soft, medium, hard] = [0, 1, 2].map((l) => mean(make(name, l).map((s) => centroid(s))));
    expect(medium!).toBeGreaterThan(soft!);
    expect(hard!).toBeGreaterThan(medium!);
  });

  it.each([
    ['woodWall', 250, 3000, 0.08],
    ['figure', 1000, 6000, 0.08],
    ['dartBoard', 100, 1200, 0.08],
    ['dartWire', 2000, 8000, 0.2],
    ['goalDrop', 60, 900, 0.7],
    ['bead', 900, 4500, 0.16],
  ] as const)('%s at the new games has the right colour and length', (name, low, high, longest) => {
    const all = make(name, 0);
    const colour = mean(all.map((s) => centroid(s)));
    expect(colour).toBeGreaterThan(low);
    expect(colour).toBeLessThan(high);
    expect(mean(all.map((s) => fades(s, 0.1)))).toBeLessThan(longest);
  });

  it('lets a potted ball run down the return for about a second', () => {
    for (const s of make('pocket', 1)) {
      expect(s.length / RATE).toBeGreaterThan(1);
      expect(s.length / RATE).toBeLessThan(1.8);
      expect(top(s.subarray(0.3 * RATE, 1 * RATE) as Samples)).toBeGreaterThan(0.04);
    }
  });
});

describe('room', () => {
  it('loops without a seam and in lengths that do not line up', () => {
    const loops = BEDS.map((name) => loop(name, createRng(3)));
    expect(new Set(loops.map((l) => l.data.length / l.rate)).size).toBe(loops.length);
    for (const { data, rate } of loops) {
      expect(data.length / rate).toBeGreaterThan(20);
      expect(data.every(Number.isFinite)).toBe(true);
      expect(top(data)).toBeLessThanOrEqual(1.0001);
      let step = 0;
      for (let i = 1; i < data.length; i++)
        step = Math.max(step, Math.abs(data[i]! - data[i - 1]!));
      expect(Math.abs(data[0]! - data.at(-1)!)).toBeLessThanOrEqual(step);
    }
  });

  it('answers darkly and for under a second', () => {
    for (const side of impulse(RATE, createRng(2))) {
      expect(centroid(side, RATE, 32768)).toBeLessThan(3000);
      expect(fades(side, 0.03)).toBeLessThan(0.7);
    }
  });
});

describe('instruments', () => {
  /** Cents between the strongest partial near `hz` and `hz`. */
  function off(s: Samples, hz: number): number {
    const size = 1 << 15;
    const p = power(s, 1000, size);
    const width = BAND_RATE / size;
    let best = Math.round((hz * 0.95) / width);
    for (let i = best; i < (hz * 1.05) / width; i++) if (p[i]! > p[best]!) best = i;
    const [a, b, c] = [p[best - 1]!, p[best]!, p[best + 1]!].map(Math.log) as [
      number,
      number,
      number,
    ];
    return 1200 * Math.log2(((best + (0.5 * (a - c)) / (a - 2 * b + c)) * width) / hz);
  }

  it.each([
    ['bass', bassNote, 31, 48],
    ['guitar', guitarNote, 52, 72],
    ['electric piano', rhodesNote, 50, 80],
    ['felt piano', feltNote, 50, 80],
    ['vibraphone', vibesNote, 62, 84],
    ['nylon guitar', nylonNote, 52, 76],
    ['twang guitar', twangNote, 52, 76],
    ['bar-room piano', pianoNote, 50, 80],
  ] as const)('%s is in tune', (_, note, low, high) => {
    for (const pitch of [low, high]) {
      const s = note(pitch, 0.6, createRng(1));
      expect(s.every(Number.isFinite)).toBe(true);
      expect(Math.abs(off(s, hertz(pitch)))).toBeLessThan(6);
    }
  });

  it.each(['sax', 'trumpet', 'horn'] as const)('%s is in tune and ends', (kind) => {
    const note = { at: 0, seconds: 1.5, pitch: 65, gain: 0.7, scoop: 0 };
    const s = blow(kind, [note], createRng(1));
    expect(s.every(Number.isFinite)).toBe(true);
    expect(Math.abs(off(s, hertz(65)))).toBeLessThan(15);
    expect(Math.abs(s.at(-1)!)).toBeLessThan(0.01);
  });

  it('has a flute and an organ that are in tune and end', () => {
    const note = { at: 0, seconds: 1.5, pitch: 69, gain: 0.7, scoop: 0 };
    for (const s of [flute([note], createRng(1)), organNote(69, 1.5, createRng(1))]) {
      expect(s.every(Number.isFinite)).toBe(true);
      expect(top(s)).toBeLessThanOrEqual(1.2);
      expect(Math.abs(off(s, hertz(69)))).toBeLessThan(15);
      expect(Math.abs(s.at(-1)!)).toBeLessThan(0.01);
    }
  });

  it.each([
    ['clap', 800, 3500],
    ['palm', 500, 2800],
    ['cajon', 40, 600],
    ['cajonTop', 1500, 5500],
    ['shaker', 5000, 9000],
    ['brush', 1500, 4500],
    ['snare', 1000, 4500],
    ['slap', 1200, 4500],
  ] as const satisfies readonly (readonly [Percussion, number, number])[])(
    'gives the %s its own colour and lets it end',
    (kind, low, high) => {
      const s = percussion(kind, createRng(2));
      expect(s.every(Number.isFinite)).toBe(true);
      expect(top(s)).toBeCloseTo(1, 4);
      expect(Math.abs(s.at(-1)!)).toBeLessThan(0.001);
      const colour = centroid(s, BAND_RATE);
      expect(colour).toBeGreaterThan(low);
      expect(colour).toBeLessThan(high);
    },
  );
});
