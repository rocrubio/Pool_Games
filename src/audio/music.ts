/**
 * Slow lounge music, made up bar by bar: soft electric piano, bass, brushes and now and
 * then a few notes of melody. The progression and the phrases are original.
 */

export type Voice = 'keys' | 'bass' | 'brush' | 'lead';

export interface Note {
  voice: Voice;
  /** In beats from the start of the bar. */
  at: number;
  beats: number;
  /** MIDI number; ignored by the brushes. */
  pitch: number;
  gain: number;
}

export const BEATS = 4;
export const BEAT = 60 / 68;

interface Chord {
  root: number;
  keys: number[];
  scale: number[];
}

const PROGRESSION: Chord[] = [
  { root: 38, keys: [53, 57, 60, 64], scale: [62, 65, 67, 69, 72, 76] },
  { root: 43, keys: [53, 57, 59, 64], scale: [62, 64, 65, 69, 71, 74] },
  { root: 36, keys: [52, 55, 59, 62], scale: [64, 67, 69, 71, 74, 76] },
  { root: 45, keys: [55, 58, 61, 64], scale: [64, 67, 69, 70, 73, 76] },
  { root: 41, keys: [52, 57, 60, 67], scale: [64, 65, 67, 69, 72, 76] },
  { root: 46, keys: [50, 56, 60, 65], scale: [62, 65, 67, 68, 72, 74] },
  { root: 40, keys: [50, 55, 59, 66], scale: [62, 64, 67, 71, 74, 76] },
  { root: 45, keys: [55, 59, 61, 66], scale: [62, 64, 66, 69, 71, 73] },
];

const SWING = 2 / 3;

/** The notes of bar `n`. */
export function bar(n: number, rng: () => number): Note[] {
  const chord = PROGRESSION[n % PROGRESSION.length]!;
  const next = PROGRESSION[(n + 1) % PROGRESSION.length]!;
  const notes: Note[] = [];

  const play = (at: number, beats: number, gain: number): void =>
    chord.keys.forEach((pitch, i) =>
      notes.push({
        voice: 'keys',
        at: at + i * 0.018,
        beats,
        pitch,
        gain: gain * (0.9 + 0.2 * rng()),
      }),
    );
  play(0, 2.6, 0.5);
  if (rng() < 0.6) play(2 + SWING, 1.2, 0.32);

  const walk = [
    chord.root,
    chord.keys[1]! - 12,
    chord.keys[0]! - 12,
    next.root + (rng() < 0.5 ? 1 : -1),
  ];
  if (rng() < 0.45) notes.push({ voice: 'bass', at: 0, beats: 2.8, pitch: chord.root, gain: 0.8 });
  else
    walk.forEach((pitch, i) => notes.push({ voice: 'bass', at: i, beats: 0.95, pitch, gain: 0.7 }));

  for (let i = 0; i < BEATS; i++) {
    notes.push({ voice: 'brush', at: i, beats: 0.5, pitch: 0, gain: i % 2 ? 0.55 : 0.25 });
    if (rng() < 0.7)
      notes.push({ voice: 'brush', at: i + SWING, beats: 0.2, pitch: 0, gain: 0.18 });
  }

  // Phrases come in the second half of every four bars, and not always.
  if (n % 4 >= 2 && rng() < 0.7) {
    let k = Math.floor(rng() * chord.scale.length);
    for (let at = rng() < 0.5 ? 0 : SWING; at < BEATS - 0.4;) {
      const beats = rng() < 0.4 ? 1 + SWING : rng() < 0.5 ? 1 : SWING;
      notes.push({ voice: 'lead', at, beats, pitch: chord.scale[k]!, gain: 0.35 + 0.2 * rng() });
      k = Math.min(chord.scale.length - 1, Math.max(0, k + (rng() < 0.5 ? -1 : 1)));
      at += beats + (rng() < 0.3 ? 1 : 0);
    }
  }
  return notes;
}

export const hertz = (pitch: number): number => 440 * 2 ** ((pitch - 69) / 12);
