import { between, type Rng } from './dsp';
import { bassRoot, chordAt, nearest, voice, type Chord, type Chords } from './harmony';
import type { Note } from './music';

/** The rhythm sections of the records that are not jazz: each plays its own patterns. */

export type GrooveName = 'rock' | 'bossa' | 'rumba' | 'soul';

export interface Hand {
  last: number[] | undefined;
}

/** What the players see of the bar in front of them. */
export interface Moment {
  chords: Chords;
  next: Chord;
  section: 'intro' | 'body' | 'ending';
  /** Bar within the section, and how many it has. */
  bar: number;
  of: number;
  heat: number;
  /** The band hits once and leaves the soloist alone for the first four bars. */
  stops: boolean;
  hand: Hand;
  rng: Rng;
}

export type Cell = readonly (readonly [number, number])[];

export interface Phrases {
  calls: readonly Cell[];
  answers: readonly Cell[];
}

export interface Groove {
  /** What the improvising lead's ideas are made of. */
  phrases: Phrases;
  play(m: Moment): Note[];
  /** The last chord. */
  end(chord: Chord, hand: Hand, rng: Rng): Note[];
}

type Voice = Note['voice'];

/** Collects the notes of one bar. */
function pad(rng: Rng) {
  const notes: Note[] = [];
  const add = (voice: Voice, at: number, beats: number, pitch: number, gain: number): void => {
    const held = Math.min(1, Math.max(0.01, gain * between(rng, 0.9, 1.08)));
    notes.push({ voice, at, beats, pitch, gain: held });
  };
  return {
    notes,
    add,
    hit: (kind: Voice, at: number, gain: number): void => add(kind, at, 0.5, 0, gain),
  };
}

/** Notes of a guitar chord from the lowest string up. */
export function shape(chord: Chord): number[] {
  const low = 40 + ((chord.root - 40 + 120) % 12);
  const classes = new Set([0, ...chord.voicing].map((t) => (chord.root + t) % 12));
  const out = [low];
  for (let p = low + 5; out.length < 5; p++) if (classes.has(p % 12)) out.push(p);
  return out;
}

const rock: Groove = {
  phrases: {
    calls: [
      [
        [0, 0.5],
        [0.5, 0.5],
        [1, 0.5],
        [1.5, 0.5],
        [2, 1],
        [3, 0.5],
        [3.5, 0.5],
      ],
      [
        [0.5, 0.5],
        [1, 0.5],
        [1.5, 1],
        [2.5, 0.5],
        [3, 0.5],
        [3.5, 0.5],
      ],
      [
        [0, 1],
        [1, 0.5],
        [1.5, 0.5],
        [2, 0.5],
        [2.5, 0.5],
        [3, 1],
      ],
    ],
    answers: [
      [
        [0, 0.5],
        [0.5, 0.5],
        [1, 0.5],
        [1.5, 1.5],
      ],
      [
        [0, 1],
        [1.5, 0.5],
        [2, 1.5],
      ],
    ],
  },
  play({ chords, section, bar, of, heat, stops, hand, rng }) {
    const { notes, add, hit } = pad(rng);
    const chord = chords[0]!.chord;
    const root = bassRoot(chord, 35);
    const stab = (at: number, beats: number, gain: number, now: Chord): void => {
      hand.last = voice(now, hand.last, 64);
      for (const p of hand.last) add('piano', at, beats, p, gain);
    };
    if (stops && bar < 4) {
      add('bass', 0, 0.5, root, 0.85);
      stab(0, 0.5, 0.66, chord);
      hit('kick', 0, 0.8);
      hit('snare', 0, 0.75);
      return notes;
    }
    // Slap bass: the note on the beat, the slap of the string between.
    const steps = [0, 4, 7, 9];
    for (let beat = 0; beat < 4; beat++) {
      const now = chordAt(chords, beat);
      const from = bassRoot(now, 35);
      const up = nearest(now.tones, now, from + steps[beat]!, 1);
      add('bass', beat, 0.55, Math.min(50, up), beat % 2 ? 0.74 : 0.85);
      if (section !== 'intro' || bar > 1) hit('slap', beat + 0.5, 0.4 + 0.25 * heat);
    }
    // Boogie: the left hand rolls, the right one stabs on the backbeat.
    const roll = [0, 4, 7, 9, 10, 9, 7, 4];
    if (section !== 'intro' || bar > 1)
      for (let i = 0; i < 8; i++) {
        const now = chordAt(chords, i / 2);
        const low = 45 + ((now.root - 45 + 120) % 12);
        add('piano', i / 2, 0.45, low + roll[i]!, (i % 2 ? 0.28 : 0.38) + 0.1 * heat);
      }
    if (heat > 0.4) for (const at of [1, 3]) stab(at, 0.4, 0.28 + 0.2 * heat, chordAt(chords, at));
    // A hard backbeat over straight eighths.
    hit('kick', 0, 0.6 + 0.2 * heat);
    hit('kick', 2, 0.55 + 0.2 * heat);
    if (rng() < 0.4) hit('kick', 2.5, 0.45);
    hit('snare', 1, 0.75 + 0.2 * heat);
    const fill = bar === of - 1 && section !== 'ending';
    hit('snare', 3, 0.8 + 0.2 * heat);
    if (fill) [3.25, 3.5, 3.75].forEach((at, i) => hit('snare', at, 0.5 + 0.14 * i));
    for (let i = 0; i < 8; i++) hit('hat', i / 2, (i % 2 ? 0.34 : 0.5) + 0.2 * heat);
    if (!bar && section === 'body' && heat >= 0.6) hit('crash', 0, 0.45);
    return notes;
  },
  end(chord, hand, rng) {
    const { notes, add, hit } = pad(rng);
    const keys = voice(chord, hand.last, 64);
    add('bass', 0, 4, bassRoot(chord, 35), 0.9);
    keys.forEach((p, i) => add('piano', 0.03 * i, 4, p, 0.7));
    shape(chord).forEach((p, i) => add('strum', 0.5 + 0.05 * i, 3.5, p, 0.5));
    hit('kick', 0, 0.8);
    hit('snare', 0, 0.8);
    hit('crash', 0, 0.6);
    return notes;
  },
};

/** Two bars of syncopated chords, and the click that answers them. */
const BOSSA_CHORDS: readonly (readonly number[])[] = [
  [0, 1, 2.5, 3.5],
  [0.5, 1.5, 3],
];
const BOSSA_RIM: readonly (readonly number[])[] = [
  [0, 1.5, 3],
  [1, 2.5],
];

const bossa: Groove = {
  phrases: {
    calls: [
      [
        [0, 1.5],
        [1.5, 0.5],
        [2, 0.5],
        [2.5, 1.5],
      ],
      [
        [0.5, 0.5],
        [1, 0.5],
        [1.5, 1],
        [2.5, 0.5],
        [3, 1],
      ],
      [
        [0, 1],
        [1, 0.5],
        [1.5, 1.5],
        [3, 0.5],
        [3.5, 0.5],
      ],
    ],
    answers: [
      [[0.5, 2.5]],
      [
        [0, 1.5],
        [1.5, 2],
      ],
    ],
  },
  play({ chords, section, bar, heat, hand, rng }) {
    const { notes, add, hit } = pad(rng);
    // The thumb, on one and three, then the fingers.
    BOSSA_CHORDS[bar % 2]!.forEach((at) => {
      const now = chordAt(chords, at);
      hand.last = voice(now, hand.last, 60);
      hand.last.forEach((p, i) => add('strum', at + 0.012 * i, 0.5, p, 0.36 + 0.18 * heat));
    });
    // Bass on one and three, each with a short pickup before it.
    chords.forEach(({ at, chord }, i) => {
      const span = (chords[i + 1]?.at ?? 4) - at;
      const root = bassRoot(chord, 36);
      const fifth = root + 7 <= 50 ? root + 7 : root - 5;
      if (section === 'intro' && bar < 2) return;
      add('bass', at, 1.35, root, 0.72);
      add('bass', at + 1.5, 0.45, root, 0.44);
      if (span === 4) {
        add('bass', at + 2, 1.35, fifth, 0.68);
        add('bass', at + 3.5, 0.45, fifth, 0.42);
      }
    });
    if (section !== 'intro' || bar > 3) {
      // Shaker in sixteenths, leaning on the last of each four.
      const lean = [0.42, 0.24, 0.34, 0.6];
      // In the quiet choruses only every other one.
      const step = heat < 0.4 ? 2 : 1;
      for (let i = 0; i < 16; i += step) hit('shaker', i / 4, lean[i % 4]! * (0.75 + 0.5 * heat));
    }
    if (section !== 'intro') {
      for (const at of BOSSA_RIM[bar % 2]!) hit('rim', at, 0.42 + 0.2 * heat);
      hit('kick', 0, 0.3);
      hit('kick', 2, 0.34);
      if (heat > 0.45) {
        hit('kick', 1.5, 0.18);
        hit('kick', 3.5, 0.18);
      }
    }
    return notes;
  },
  end(chord, hand, rng) {
    const { notes, add, hit } = pad(rng);
    const keys = voice(chord, hand.last, 60);
    add('bass', 0, 4, bassRoot(chord, 36), 0.72);
    keys.forEach((p, i) => add('strum', 0.12 * i, 3.4, p, 0.5));
    add('strum', 0.7, 3, keys.at(-1)! + 7, 0.34);
    hit('shaker', 0, 0.4);
    hit('rim', 0, 0.3);
    return notes;
  },
};

/** The strumming hand over one bar: when, up or down, and how hard. */
const FAN: readonly (readonly [number, 'down' | 'up', number])[] = [
  [0, 'down', 0.72],
  [0.5, 'down', 0.42],
  [0.75, 'up', 0.36],
  [1, 'down', 0.3],
  [1.5, 'down', 0.76],
  [1.75, 'up', 0.4],
  [2.25, 'up', 0.44],
  [2.5, 'down', 0.52],
  [3, 'down', 0.32],
  [3.5, 'up', 0.5],
];

const rumba: Groove = {
  phrases: {
    calls: [
      [
        [0, 0.75],
        [0.75, 0.25],
        [1, 0.5],
        [1.5, 1],
        [2.5, 0.5],
        [3, 0.5],
        [3.5, 0.5],
      ],
      [
        [0.5, 0.25],
        [0.75, 0.25],
        [1, 0.5],
        [1.5, 0.5],
        [2, 1.5],
      ],
    ],
    answers: [
      [
        [0, 1],
        [1, 0.5],
        [1.5, 2],
      ],
    ],
  },
  play({ chords, section, bar, of, heat, stops, hand, rng }) {
    const { notes, add, hit } = pad(rng);
    const strum = (at: number, way: 'down' | 'up', gain: number, beats: number, step: number) => {
      const strings = shape(chordAt(chords, at));
      const played = way === 'down' ? strings : strings.slice(1).reverse();
      played.forEach((p, i) => add('strum', at + step * i, beats, p, gain * (i ? 0.9 : 1)));
      hand.last = strings;
    };
    const quiet = stops && bar < 4;
    if (!quiet) {
      for (const [at, way, gain] of FAN) {
        // Two and four are cut short by the heel of the hand, which knocks on the wood.
        const chop = at === 1 || at === 3;
        strum(at, way, gain * (0.8 + 0.3 * heat), chop ? 0.12 : 0.45, 0.022);
        if (chop && (section !== 'intro' || bar > 1)) hit('cajonTop', at, 0.4 + 0.2 * heat);
      }
      // The fan: the fingers open one after another into the next bar.
      if (bar % 4 === 3 || (heat > 0.65 && bar % 2 === 1))
        [3.625, 3.75, 3.875].forEach((at, i) => strum(at, 'down', 0.36 + 0.08 * i, 0.12, 0.008));
    }
    if (section !== 'intro' || bar > 1) {
      // Palmas: soft on the beat, sharp off it.
      for (let beat = 0; beat < 4; beat++) {
        hit('palm', beat, 0.35 + 0.2 * heat);
        hit('clap', beat + 0.5, 0.5 + 0.3 * heat);
      }
      if (heat > 0.6) hit('palm', 3.75, 0.4);
      if (bar === of - 1) [3.25, 3.75].forEach((at) => hit('clap', at, 0.6));
    }
    if (heat >= 0.4 && section !== 'intro') {
      for (const at of [0, 1.5, 2]) hit('cajon', at, (at === 2 ? 0.45 : 0.7) + 0.2 * heat);
      hit('cajonTop', 2.75, 0.3 + 0.2 * rng());
      if (heat > 0.6) hit('cajonTop', 3.75, 0.35);
    }
    chords.forEach(({ at, chord }, i) => {
      const span = (chords[i + 1]?.at ?? 4) - at;
      const root = bassRoot(chord, 36);
      const fifth = root + 7 <= 50 ? root + 7 : root - 5;
      if (quiet || section === 'intro') return;
      add('bass', at, Math.min(1.3, span - 0.6), root, 0.74);
      add('bass', at + 1.5, Math.min(1.3, span - 1.6), span === 4 ? fifth : root, 0.66);
      if (span === 4) add('bass', at + 3, 0.9, root, 0.6);
    });
    return notes;
  },
  end(chord, hand, rng) {
    const { notes, add, hit } = pad(rng);
    shape(chord).forEach((p, i) => add('strum', 0.045 * i, 3.8, p, 0.85));
    hand.last = shape(chord);
    add('bass', 0, 4, bassRoot(chord, 36), 0.8);
    hit('clap', 0, 0.8);
    hit('cajon', 0, 0.9);
    return notes;
  },
};

const soul: Groove = {
  phrases: {
    // Twelve eighths to the bar: each beat falls in three.
    calls: [
      [
        [0, 1],
        [1, 2 / 3],
        [1 + 2 / 3, 1 / 3],
        [2, 1.5],
      ],
      [
        [2 / 3, 1 / 3],
        [1, 1],
        [2, 1 / 3],
        [2 + 1 / 3, 1 / 3],
        [2 + 2 / 3, 1 / 3],
        [3, 1],
      ],
      [
        [0, 5 / 3],
        [1 + 2 / 3, 1 / 3],
        [2, 2],
      ],
    ],
    answers: [
      [[0, 3]],
      [
        [0, 2 / 3],
        [2 / 3, 1 / 3],
        [1, 2],
      ],
    ],
  },
  play({ chords, section, bar, of, heat, hand, rng }) {
    const { notes, add, hit } = pad(rng);
    chords.forEach(({ at, chord }, i) => {
      const span = (chords[i + 1]?.at ?? 4) - at;
      const after = chords[i + 1]?.chord;
      hand.last = voice(chord, hand.last, 60);
      for (const p of hand.last) add('organ', at, span - 0.05, p, 0.34 + 0.22 * heat);
      if (heat >= 0.6)
        for (const p of hand.last.slice(1)) add('horns', at, span - 0.15, p, 0.2 + 0.3 * heat);
      if (section === 'intro' && bar < 2) return;
      const root = bassRoot(chord, 36);
      const fifth = root + 7 <= 50 ? root + 7 : root - 5;
      add('bass', at, Math.min(span, 2) - 0.45, root, 0.78);
      if (span === 4) {
        add('bass', at + 5 / 3, 1 / 3, root, 0.5);
        add('bass', at + 2, 1.5, fifth, 0.68);
        const lead = bassRoot(after ?? chord, root);
        if (rng() < 0.5) add('bass', at + 11 / 3, 1 / 3, lead === 28 ? 29 : lead - 1, 0.5);
      }
    });
    // The guitar picks the chord apart, one string to each eighth.
    const order = [0, 1, 2, 3, 4, 2];
    for (let i = 0; i < 12; i++) {
      const strings = shape(chordAt(chords, i / 3));
      add('arp', i / 3, 0.9, strings[order[i % 6]!]! + 12, (i % 3 ? 0.3 : 0.46) + 0.12 * heat);
    }
    if (section === 'intro') return notes;
    // Accents on the first of each three; the backbeat on the second and fourth beat.
    // The first, quietest chorus does without the cymbal.
    if (heat >= 0.4) for (let i = 0; i < 12; i++) hit('hat', i / 3, i % 3 ? 0.34 : 0.75);
    for (const at of [1, 3]) hit(heat >= 0.75 ? 'snare' : 'brush', at, 0.5 + 0.35 * heat);
    hit('kick', 0, 0.55);
    hit('kick', 2, 0.48);
    if (rng() < 0.45) hit('kick', 5 / 3, 0.3);
    if (bar === of - 1) [3 + 1 / 3, 3 + 2 / 3].forEach((at, i) => hit('brush', at, 0.4 + 0.2 * i));
    if (!bar && heat >= 0.75) hit('crash', 0, 0.3);
    return notes;
  },
  end(chord, hand, rng) {
    const { notes, add, hit } = pad(rng);
    const keys = voice(chord, hand.last, 60);
    add('bass', 0, 4, bassRoot(chord, 36), 0.76);
    for (const p of keys) add('organ', 0, 3.9, p, 0.5);
    for (const p of keys.slice(1)) add('horns', 0, 3.6, p, 0.42);
    shape(chord).forEach((p, i) => add('arp', i / 3, 3, p + 12, 0.42));
    hit('kick', 0, 0.55);
    hit('crash', 0, 0.28);
    return notes;
  },
};

export const GROOVES: Record<GrooveName, Groove> = { rock, bossa, rumba, soul };
