import { pick, type Rng } from './dsp';

/** Chords, their colours and how a hand moves from one to the next. */

interface Quality {
  /** The four notes the comping hand plays, in semitones above the root. */
  voicing: readonly number[];
  /** Tones that sound at rest over the chord. */
  tones: readonly number[];
  /** Notes a melody may pass through. */
  scale: readonly number[];
}

const QUALITIES = {
  maj9: { voicing: [4, 7, 11, 2], tones: [0, 4, 7, 11, 2, 9], scale: [0, 2, 4, 7, 9, 11] },
  '69': { voicing: [4, 7, 9, 2], tones: [0, 4, 7, 9, 2], scale: [0, 2, 4, 7, 9, 11] },
  m9: { voicing: [3, 7, 10, 2], tones: [0, 3, 7, 10, 2], scale: [0, 2, 3, 5, 7, 9, 10] },
  m6: { voicing: [3, 7, 9, 2], tones: [0, 3, 7, 9, 2], scale: [0, 2, 3, 5, 7, 9, 11] },
  '13': { voicing: [4, 9, 10, 2], tones: [0, 4, 7, 10, 2, 9], scale: [0, 2, 4, 7, 9, 10] },
  '13#11': { voicing: [4, 9, 10, 2], tones: [0, 4, 7, 10, 2, 9], scale: [0, 2, 4, 6, 7, 9, 10] },
  '13b9': { voicing: [4, 9, 10, 1], tones: [0, 4, 7, 10, 1, 9], scale: [0, 1, 3, 4, 6, 7, 9, 10] },
  '7alt': { voicing: [4, 8, 10, 3], tones: [0, 4, 10, 1, 3, 8], scale: [0, 1, 3, 4, 6, 8, 10] },
  m7b5: { voicing: [3, 6, 10, 0], tones: [0, 3, 6, 10], scale: [0, 3, 5, 6, 8, 10] },
  dim7: { voicing: [0, 3, 6, 9], tones: [0, 3, 6, 9], scale: [0, 2, 3, 5, 6, 8, 9, 11] },
  // Plain chords, for the guitars of the rumba and the rock and roll.
  '': { voicing: [0, 4, 7, 0], tones: [0, 4, 7], scale: [0, 2, 4, 5, 7, 9, 11] },
  m: { voicing: [0, 3, 7, 0], tones: [0, 3, 7], scale: [0, 2, 3, 5, 7, 8, 9, 10] },
  '7': { voicing: [4, 7, 10, 0], tones: [0, 4, 7, 10], scale: [0, 2, 3, 4, 5, 6, 7, 9, 10] },
  '7b9': { voicing: [4, 7, 10, 1], tones: [0, 4, 7, 10, 1], scale: [0, 1, 4, 5, 7, 8, 10] },
} as const satisfies Record<string, Quality>;

const LETTERS: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

export interface Chord extends Quality {
  name: string;
  /** Pitch class of the root, 0 is C. */
  root: number;
}

export function parseChord(name: string): Chord {
  const match = /^([A-G])(b|#)?(.*)$/.exec(name);
  const quality = QUALITIES[match?.[3] as keyof typeof QUALITIES];
  if (!match || !quality) throw new Error(`Unknown chord ${name}`);
  const root = LETTERS[match[1]!]! + (match[2] === 'b' ? -1 : match[2] === '#' ? 1 : 0);
  return { name, root: (root + 12) % 12, ...quality };
}

/** 'C4' is 60. */
export function parsePitch(name: string): number {
  const match = /^([A-G])(b|#)?(\d)$/.exec(name);
  if (!match) throw new Error(`Unknown note ${name}`);
  const shift = match[2] === 'b' ? -1 : match[2] === '#' ? 1 : 0;
  return LETTERS[match[1]!]! + shift + 12 * (Number(match[3]) + 1);
}

/** The chords of one bar and where in it each begins. */
export type Chords = { at: number; chord: Chord }[];

export const chordAt = (chords: Chords, at: number): Chord =>
  (chords.filter((c) => c.at <= at + 1e-6).at(-1) ?? chords[0]!).chord;

export const has = (set: readonly number[], chord: Chord, pitch: number): boolean =>
  set.includes((((pitch - chord.root) % 12) + 12) % 12);

/** The nearest pitch that belongs to `set`, looking first in the direction `way`. */
export function nearest(
  set: readonly number[],
  chord: Chord,
  pitch: number,
  way: number,
  avoid?: number,
): number {
  const up = way >= 0 ? 1 : -1;
  for (let d = 0; d < 12; d++) {
    for (const p of [pitch + d * up, pitch - d * up]) {
      if (p !== avoid && has(set, chord, p)) return p;
    }
  }
  return pitch;
}

/** The voicing that moves the hand least from the last one. */
export function voice(chord: Chord, last: readonly number[] | undefined, centre = 59): number[] {
  const classes = chord.voicing.map((t) => (chord.root + t) % 12).sort((a, b) => a - b);
  let best: number[] = [];
  let least = Infinity;
  for (let octave = 3; octave <= 5; octave++) {
    for (let k = 0; k < 4; k++) {
      const notes = classes.map((c, i) => 12 * octave + c + (i < k ? 12 : 0)).sort((a, b) => a - b);
      const middle = notes.reduce((s, n) => s + n, 0) / 4;
      const travel = last ? notes.reduce((s, n, i) => s + Math.abs(n - last[i]!), 0) : 0;
      // Low close intervals sound muddy.
      const mud = notes[0]! < 50 ? 6 * (50 - notes[0]!) : 0;
      const cost = travel + 1.1 * Math.abs(middle - centre) + mud;
      if (cost < least) {
        least = cost;
        best = notes;
      }
    }
  }
  return best;
}

const LOW = 28;
const HIGH = 50;

/** The root in the range of the double bass, close to `near`. */
export function bassRoot(chord: Chord, near: number): number {
  let best = LOW;
  for (let p = LOW; p <= HIGH - 3; p++) {
    if (p % 12 !== chord.root) continue;
    if (Math.abs(p - near) < Math.abs(best - near) || best % 12 !== chord.root) best = p;
  }
  return best;
}

/**
 * Notes for `beats` quarter notes over a chord, ending a step away from the next root, so that
 * each change is announced.
 */
export function walk(chord: Chord, next: Chord, beats: number, from: number, rng: Rng): number[] {
  const root = bassRoot(chord, from);
  if (beats === 1) return [root];
  const target = bassRoot(next, root);
  const side = target > root ? -1 : 1;
  const leads = [target + side, target + side, target - side, target + 2 * side, target + 7];
  const lead = pick(
    rng,
    leads.filter((p) => p >= LOW && p <= HIGH && p !== root),
  );
  const line = [root];
  const way = target === root ? (root > 39 ? -1 : 1) : Math.sign(target - root);
  // Arpeggio or scale, always towards where the line is going.
  const set = rng() < 0.55 ? chord.tones.slice(0, 4) : chord.scale;
  for (let i = 1; i < beats - 1; i++) {
    const last = line.at(-1)!;
    const step = nearest(set, chord, last + way * (set === chord.scale ? 1 : 3), way, last);
    line.push(step < LOW || step > HIGH ? nearest(set, chord, last - way * 3, -way, last) : step);
  }
  if (line.at(-1) === lead) line[line.length - 1] = nearest(chord.tones, chord, lead + 3, 1, lead);
  line.push(lead ?? root);
  return line;
}
