import { describe, expect, it } from 'vitest';
import { Band } from '../../src/audio/band';
import { compose, perform, type Bar, type Note } from '../../src/audio/music';
import type { RecordId } from '../../src/audio/records';
import { TUNES } from '../../src/audio/tunes';
import { createRng } from '../../src/physics/dmath';

/** Each of the other records has to be unmistakably what it says it is. */

const GROOVES = ['chrome-cherry', 'paper-boats', 'orange-courtyard', 'till-closing'] as const;

const score = (id: RecordId): Bar[] => compose(id, createRng(6));
/** Bars of the choruses, without intro, ending and stop time. */
const body = (bars: Bar[]): Bar[] => bars.filter((b) => b.part === 'A' || b.part === 'B');
const of = (bar: Bar, voice: Note['voice']): Note[] => bar.notes.filter((n) => n.voice === voice);
const beats = (bar: Bar, voice: Note['voice']): number[] => of(bar, voice).map((n) => n.at);
const share = (bars: Bar[], test: (b: Bar) => boolean): number =>
  bars.filter(test).length / bars.length;
const mean = (list: number[]): number => list.reduce((a, b) => a + b, 0) / list.length;

/**
 * Where in the beat the sound of the first 90 seconds starts: how much the high part of the
 * signal rises, summed over twelfths of a beat.
 */
function onsets(id: RecordId): number[] {
  const [left] = new Band(id, 9).next(90);
  const beat = 60 / TUNES[id].bpm;
  const hop = 120;
  const bins = new Array<number>(12).fill(0);
  let before = 0;
  for (let i = 1, k = 0; i + hop <= left.length; i += hop, k++) {
    let energy = 0;
    for (let j = i; j < i + hop; j++) energy += (left[j]! - left[j - 1]!) ** 2;
    const level = Math.log(energy + 1e-7);
    if (k) {
      const time = (k * hop) / 24_000 - 0.045;
      bins[Math.floor(((time / beat) % 1) * 12 + 12.5) % 12]! += Math.max(0, level - before);
    }
    before = level;
  }
  return bins;
}

describe('styles', () => {
  it.each(GROOVES)('%s has a rhythm section of its own, without brushes on jazz', (id) => {
    const voices = new Set(score(id).flatMap((b) => b.notes.map((n) => n.voice)));
    expect(voices.has('comp')).toBe(false);
    expect(voices.has('swish')).toBe(false);
    expect(voices.has('ride')).toBe(false);
  });

  it.each(GROOVES)('%s changes how densely it is played', (id) => {
    const busy = body(score(id)).map((b) => b.notes.filter((n) => n.voice !== 'lead').length);
    // Chorus by chorus: the fullest one against the barest.
    const length = id === 'chrome-cherry' ? 12 : 8;
    const choruses = Array.from({ length: busy.length / length }, (_, i) =>
      mean(busy.slice(i * length, (i + 1) * length)),
    );
    expect(Math.max(...choruses)).toBeGreaterThan(1.2 * Math.min(...choruses));
  });

  it.each(['chrome-cherry', 'paper-boats', 'orange-courtyard'] as const)(
    '%s is in straight eighths',
    (id) => {
      const { notes } = perform(id, score(id), createRng(1));
      const beat = 60 / TUNES[id].bpm;
      // Strummed strings are left out: a stroke takes its time from one to the next.
      const between = notes
        .filter((n) => n.voice !== 'strum')
        .map((n) => ((n.time - 0.05) / beat) % 1)
        .filter((p) => p > 0.4 && p < 0.72);
      expect(between.length).toBeGreaterThan(100);
      expect(Math.abs(mean(between) - 0.5)).toBeLessThan(0.02);
      const heard = onsets(id);
      // Half way through the beat, not two thirds of the way.
      expect(heard[6]!).toBeGreaterThan(1.5 * heard[8]!);
    },
  );

  it('counts the soul ballad in threes', () => {
    const bars = body(score('till-closing'));
    for (const bar of bars) {
      const hats = of(bar, 'hat');
      expect(of(bar, 'arp').length).toBe(12);
      expect(of(bar, 'organ').length).toBeGreaterThanOrEqual(4);
      // The quietest chorus has no cymbal.
      if (!hats.length) continue;
      expect(hats.map((n) => Math.round(n.at * 3))).toEqual([...Array(12).keys()]);
      const first = hats.filter((_, i) => i % 3 === 0).map((n) => n.gain);
      const others = hats.filter((_, i) => i % 3).map((n) => n.gain);
      expect(Math.min(...first)).toBeGreaterThan(Math.max(...others));
    }
    expect(share(bars, (b) => of(b, 'hat').length === 12)).toBeGreaterThan(0.75);
    // The backbeat falls on the second and fourth of the four slow beats.
    expect(share(bars, (b) => beats(b, 'brush').concat(beats(b, 'snare')).includes(1))).toBe(1);
    expect(bars.some((b) => of(b, 'horns').length > 0)).toBe(true);
    const heard = onsets('till-closing');
    expect(heard[8]!).toBeGreaterThan(1.2 * heard[6]!);
  });

  it('rocks in twelve bars, with a hard backbeat, boogie, slaps and stops', () => {
    const all = score('chrome-cherry');
    const bars = body(all);
    expect(bars.slice(0, 12).map((b) => b.chords[0]!.chord.name)).toEqual(
      'A7 A7 A7 A7 D7 D7 A7 A7 E7 D7 A7 E7'.split(' '),
    );
    const stopped = bars.filter((b) => b.notes.filter((n) => n.voice === 'hat').length === 0);
    expect(stopped.length).toBe(8);
    for (const bar of stopped)
      expect(bar.notes.filter((n) => n.voice !== 'lead').every((n) => n.at === 0)).toBe(true);
    for (const bar of bars.filter((b) => !stopped.includes(b))) {
      expect(beats(bar, 'snare')).toEqual(expect.arrayContaining([1, 3]));
      expect(beats(bar, 'slap')).toEqual([0.5, 1.5, 2.5, 3.5]);
      expect(of(bar, 'piano').length).toBeGreaterThanOrEqual(8);
      const back = of(bar, 'snare').filter((n) => n.at === 1 || n.at === 3);
      expect(Math.min(...back.map((n) => n.gain))).toBeGreaterThan(0.6);
    }
    // The twang guitar opens the record on its own theme.
    expect(all[0]!.notes.some((n) => n.lead === 'twang')).toBe(true);
  });

  it('plays the bossa nova with rim, shaker, syncopation and bass on one and three', () => {
    const bars = body(score('paper-boats'));
    for (const bar of bars) {
      expect(beats(bar, 'bass')).toEqual(expect.arrayContaining([0, 2]));
      expect([8, 16]).toContain(of(bar, 'shaker').length);
      expect(of(bar, 'rim').length).toBeGreaterThanOrEqual(2);
      expect(beats(bar, 'strum').some((at) => at % 1 >= 0.5)).toBe(true);
      expect(of(bar, 'snare').length).toBe(0);
    }
    const leads = new Set(bars.flatMap((b) => b.notes.map((n) => n.lead)));
    expect(leads).toContain('flute');
    expect(leads).toContain('nylon');
  });

  it('claps the rumba on and off the beat over an Andalusian cadence', () => {
    const all = score('orange-courtyard');
    expect(all.slice(0, 4).map((b) => b.chords[0]!.chord.name)).toEqual(['Am', 'G', 'F', 'E7b9']);
    const bars = body(all);
    for (const bar of bars) {
      expect(beats(bar, 'clap')).toEqual(expect.arrayContaining([0.5, 1.5, 2.5, 3.5]));
      expect(beats(bar, 'palm')).toEqual(expect.arrayContaining([0, 1, 2, 3]));
    }
    expect(share(bars, (b) => of(b, 'cajon').length > 0)).toBeGreaterThan(0.6);
    // Six strings' worth of strokes, many to the bar, except in the stop time.
    expect(share(bars, (b) => of(b, 'strum').length >= 40)).toBeGreaterThan(0.9);
    // Ornaments: notes a sixteenth long in the melody.
    expect(bars.some((b) => of(b, 'lead').filter((n) => n.beats <= 0.25).length >= 4)).toBe(true);
    // One chorus is left to the hands and the guitars.
    expect(bars.filter((b) => of(b, 'lead').length === 0).length).toBeGreaterThanOrEqual(8);
  });
});
