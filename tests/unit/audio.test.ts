import { describe, expect, it } from 'vitest';
import { BEDS, impulse, loop } from '../../src/audio/ambience';
import { Band } from '../../src/audio/band';
import { hertz, type Samples } from '../../src/audio/dsp';
import { has, parseChord, voice } from '../../src/audio/harmony';
import {
  BAND_RATE,
  bassNote,
  blow,
  feltNote,
  guitarNote,
  OVERLAP,
  rhodesNote,
  vibesNote,
} from '../../src/audio/instruments';
import { BEATS, chordAt, compose, perform, RANGES, swung, type Bar } from '../../src/audio/music';
import { RECORDS } from '../../src/audio/records';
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
  ] as const)('%s is in tune', (_, note, low, high) => {
    for (const pitch of [low, high]) {
      const s = note(pitch, 0.6, createRng(1));
      expect(s.every(Number.isFinite)).toBe(true);
      expect(Math.abs(off(s, hertz(pitch)))).toBeLessThan(6);
    }
  });

  it.each(['sax', 'trumpet'] as const)('%s is in tune and ends', (kind) => {
    const note = { at: 0, seconds: 1.5, pitch: 65, gain: 0.7, scoop: 0 };
    const s = blow(kind, [note], createRng(1));
    expect(s.every(Number.isFinite)).toBe(true);
    expect(Math.abs(off(s, hertz(65)))).toBeLessThan(15);
    expect(Math.abs(s.at(-1)!)).toBeLessThan(0.01);
  });
});

describe('music', () => {
  const ids = RECORDS.map((r) => r.id);
  const count = (bars: Bar[], part: string): number => bars.filter((b) => b.part === part).length;

  it('has the forms it claims', () => {
    const train = compose('slow-train', createRng(1));
    expect([count(train, 'A'), count(train, 'A2'), count(train, 'B')]).toEqual([16, 32, 16]);
    expect(count(compose('brass-rail', createRng(1)), 'A')).toBe(12 * 8);
    expect(count(compose('wet-streets', createRng(1)), 'A')).toBe(16 * 4);
  });

  it.each(ids)('%s stays in range, in time and in the harmony', (id) => {
    for (let seed = 1; seed <= 12; seed++) {
      const bars = compose(id, createRng(seed));
      const lead = bars.flatMap((b, bar) =>
        b.notes.filter((n) => n.voice === 'lead').map((n) => ({ ...n, bar, from: 4 * bar + n.at })),
      );
      lead.forEach((n, i) => {
        const [low, high] = RANGES[n.lead!];
        expect(n.pitch).toBeGreaterThanOrEqual(low);
        expect(n.pitch).toBeLessThanOrEqual(high);
        const now = chordAt(bars[n.bar]!.chords, n.at);
        const push = n.at >= 3.5 && n.bar + 1 < bars.length ? 1 : 0;
        const soon = chordAt(bars[n.bar + push]!.chords, push ? 0 : n.at + 0.5);
        const next = lead[i + 1];
        const leads = next && Math.abs(next.pitch - n.pitch) <= 2 && next.from - n.from <= 1;
        const fits = [now, soon].some((c) => has(c.scale, c, n.pitch) || has(c.tones, c, n.pitch));
        expect(fits || leads, `${id} bar ${n.bar} beat ${n.at} pitch ${n.pitch}`).toBe(true);
      });
      for (const { chords, notes } of bars) {
        for (const n of notes) {
          expect(n.at).toBeGreaterThanOrEqual(0);
          expect(n.at).toBeLessThan(BEATS);
          expect(n.gain).toBeGreaterThan(0);
          expect(n.gain).toBeLessThanOrEqual(1);
          if (n.voice === 'bass') {
            expect(n.pitch).toBeGreaterThanOrEqual(28);
            expect(n.pitch).toBeLessThanOrEqual(50);
          }
        }
        // Every bar with a bass starts on its root.
        const first = notes.find((n) => n.voice === 'bass');
        if (first?.at === 0) expect(first.pitch % 12).toBe(chords[0]!.chord.root);
      }
    }
  });

  it.each(ids)('%s never plays the same bar twice, and leaves room to breathe', (id) => {
    const bars = compose(id, createRng(4));
    expect(new Set(bars.map((b) => JSON.stringify(b.notes))).size).toBe(bars.length);
    const { notes, seconds } = perform(id, bars, createRng(5));
    const sung = notes.filter((n) => n.voice === 'lead').reduce((s, n) => s + n.seconds, 0);
    expect(sung / seconds).toBeGreaterThan(0.3);
    expect(sung / seconds).toBeLessThan(0.8);
  });

  it('moves the comping hand by small steps', () => {
    const chords = ['Fmaj9', 'Eb13#11', 'Dm9', 'Dbmaj9', 'Cm9', 'F13b9', 'Bbmaj9', 'Bbm6'];
    let last: number[] | undefined;
    for (const chord of chords.map(parseChord)) {
      const hand = voice(chord, last);
      expect(new Set(hand).size).toBe(4);
      if (last) {
        expect(mean(hand.map((p, i) => Math.abs(p - last![i]!)))).toBeLessThan(3.5);
      }
      last = hand;
    }
  });

  it('swings', () => {
    expect(swung(2.5, 1.75)).toBeCloseTo(2 + 1.75 / 2.75);
    expect(swung(2, 1.75)).toBe(2);
    expect(swung(2 + 1 / 3, 1.75)).toBeCloseTo(2 + 1 / 3);
  });

  it.each(ids)('%s renders the same for the same seed, without clipping', (id) => {
    const [a, b, c] = [9, 9, 10].map((seed) => new Band(id, seed).next(24)[0]) as Samples[];
    expect(a).toEqual(b);
    expect(a).not.toEqual(c);
    expect(a!.every(Number.isFinite)).toBe(true);
    expect(top(a!)).toBeLessThan(0.9);
    const loud = Math.sqrt(mean(Array.from(a!.subarray(8 * BAND_RATE), (v) => v * v)));
    expect(loud).toBeGreaterThan(0.05);
    expect(loud).toBeLessThan(0.16);
  });

  it('hands over in stretches that join', () => {
    const whole = new Band('slow-train', 2).next(3)[0];
    const band = new Band('slow-train', 2);
    const parts = [1, 2].map((s) => band.stretch(s)[0]);
    const edge = OVERLAP * BAND_RATE;
    expect(parts[1]!.slice(0, edge)).toEqual(parts[0]!.slice(-edge));
    expect(parts[1]!.slice(edge)).toEqual(whole.slice(BAND_RATE));
  });
});
