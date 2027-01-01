import { describe, expect, it } from 'vitest';
import { Band } from '../../src/audio/band';
import type { Samples } from '../../src/audio/dsp';
import { has, parseChord, voice } from '../../src/audio/harmony';
import { BAND_RATE, OVERLAP } from '../../src/audio/instruments';
import { BEATS, chordAt, compose, perform, RANGES, swung, type Bar } from '../../src/audio/music';
import { RECORDS } from '../../src/audio/records';
import { createRng } from '../../src/physics/dmath';

const top = (s: Samples): number => s.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
const mean = (list: number[]): number => list.reduce((a, b) => a + b, 0) / list.length;

describe('music', () => {
  const ids = RECORDS.map((r) => r.id);
  const count = (bars: Bar[], part: string): number => bars.filter((b) => b.part === part).length;

  it('has the forms it claims', () => {
    const train = compose('slow-train', createRng(1));
    expect([count(train, 'A'), count(train, 'A2'), count(train, 'B')]).toEqual([16, 32, 16]);
    expect(count(compose('brass-rail', createRng(1)), 'A')).toBe(12 * 8);
    expect(count(compose('wet-streets', createRng(1)), 'A')).toBe(16 * 4);
    expect(count(compose('chrome-cherry', createRng(1)), 'A')).toBe(12 * 11);
    const boats = compose('paper-boats', createRng(1));
    expect([count(boats, 'A'), count(boats, 'B')]).toEqual([72, 24]);
    const yard = compose('orange-courtyard', createRng(1));
    expect([count(yard, 'A'), count(yard, 'B')]).toEqual([64, 24]);
    const closing = compose('till-closing', createRng(1));
    expect([count(closing, 'A'), count(closing, 'B')]).toEqual([32, 16]);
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

  it('has seven records, each with a title and a line of its own', () => {
    expect(ids.length).toBe(7);
    for (const key of ['id', 'title', 'about'] as const)
      expect(new Set(RECORDS.map((r) => r[key])).size).toBe(7);
  });

  it.each(ids)('%s is about as long as a record', (id) => {
    const { seconds } = perform(id, compose(id, createRng(1)), createRng(1));
    expect(seconds).toBeGreaterThan(180);
    expect(seconds).toBeLessThan(250);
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
