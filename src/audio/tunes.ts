import type { GrooveName } from './grooves';
import { GROOVE_TUNES } from './grooveTunes';
import type { RecordId } from './records';

/** The written part of each record: own changes and own themes. */

export type LeadVoice =
  | 'sax'
  | 'trumpet'
  | 'guitar'
  | 'vibes'
  | 'keys'
  | 'twang'
  | 'piano'
  | 'flute'
  | 'nylon'
  | 'organ'
  | 'horn'
  | 'clean';

/** What every record has written down. */
interface Written {
  bpm: number;
  /** Makes the records equally loud. */
  level: number;
  /** Long to short eighth; 1 is straight. */
  swing: number;
  /** Bars, split by |; two chords in a bar share it. */
  form: Record<string, string>;
  /** Melodies by part: bars split by |, notes as `beat pitch length`, in straight eighths. */
  themes: Record<string, string>;
  intro: string;
  ending: string;
}

/** A jazz record: its rhythm section swings, and is steered by the feel of each part. */
export interface SwingTune extends Written {
  groove?: undefined;
  comp: 'rhodes' | 'felt' | 'guitar';
  plan: readonly SwingPart[];
}

/** A record in another style, with rhythm section patterns of its own. */
export interface GrooveTune extends Written {
  groove: GrooveName;
  comp?: undefined;
  /** Who plays over the intro. */
  opening?: { lead: LeadVoice; theme: string };
  plan: readonly GroovePart[];
}

export type Tune = SwingTune | GrooveTune;

interface Section {
  part: string;
  lead?: LeadVoice;
  /** Plays the written theme; otherwise the lead improvises. */
  theme?: string;
  /** 0 to 1: how much the band leans in. */
  heat: number;
}

export interface SwingPart extends Section {
  feel: 'two' | 'walk' | 'still';
}

export interface GroovePart extends Section {
  /** Stop time in the first four bars. */
  stops?: boolean;
}

const SLOW_TRAIN: SwingTune = {
  bpm: 84,
  level: 0.9,
  swing: 1.75,
  comp: 'rhodes',
  form: {
    A: 'Fmaj9 | Eb13#11 | Dm9 | Dbmaj9 | Cm9 F13b9 | Bbmaj9 Bbm6 | Am9 Ab13#11 | Gm9 C13b9',
    A2: 'Fmaj9 | Eb13#11 | Dm9 | Dbmaj9 | Cm9 F13b9 | Bbmaj9 Bbm6 | Gm9 C13b9 | F69',
    B: 'Bbm9 | Eb13 | Abmaj9 | Fm9 | Bm7b5 E7alt | Am9 | D13#11 | Gm9 C13b9',
  },
  themes: {
    A: `1 A4 .5, 1.5 C5 .5, 2 E5 1.5, 3.5 D5 .5 | 0 C5 2.5, 2.5 Bb4 .5, 3 G4 1 |
      1 F4 .5, 1.5 A4 .5, 2 C5 1.5, 3.5 Bb4 .5 | 0 Ab4 2.5, 2.5 F4 .5, 3 Eb4 1 |
      .5 G4 .5, 1 Bb4 .5, 1.5 D5 .5, 2 Eb5 1, 3 C5 .5, 3.5 A4 .5 | 0 D5 2, 2 Db5 1.5, 3.5 C5 .5 |
      0 C5 1, 1 A4 .5, 1.5 G4 .5, 2 F4 2 | .5 A4 .5, 1 Bb4 .5, 1.5 D5 .5, 2 Db5 1, 3 A4 1`,
    A2: `1 A4 .5, 1.5 C5 .5, 2 E5 1.5, 3.5 D5 .5 | 0 C5 2.5, 2.5 Bb4 .5, 3 G4 1 |
      1 F4 .5, 1.5 A4 .5, 2 C5 1.5, 3.5 Bb4 .5 | 0 Ab4 1.5, 1.5 C5 .5, 2 F5 1, 3 Eb5 1 |
      0 D5 1.5, 1.5 Bb4 .5, 2 Eb5 1, 3 C5 .5, 3.5 A4 .5 | 0 D5 2, 2 Db5 1, 3 Bb4 1 |
      .5 A4 .5, 1 Bb4 .5, 1.5 D5 .5, 2 E5 1, 3 Db5 .5, 3.5 Bb4 .5 | 0 A4 1, 1 G4 .5, 1.5 F4 2`,
    B: `.5 F4 .5, 1 Ab4 .5, 1.5 C5 .5, 2 F5 1.5, 3.5 Eb5 .5 | 0 C5 2, 2.5 Db5 .5, 3 C5 .5, 3.5 Bb4 .5 |
      0 C5 1.5, 1.5 G4 .5, 2 Bb4 2 | 1 Ab4 .5, 1.5 C5 .5, 2 Eb5 1.5, 3.5 C5 .5 |
      .5 F4 .5, 1 A4 .5, 1.5 B4 .5, 2 D5 1, 3 C5 .5, 3.5 G#4 .5 | 0 C5 2.5, 2.5 B4 .5, 3 E4 1 |
      .5 C5 .5, 1 B4 .5, 1.5 A4 .5, 2 F#4 2 | 0 Bb4 1, 1 D5 1, 2 Db5 1, 3 Bb4 .5, 3.5 G4 .5`,
  },
  intro: 'Gm9 | C13b9 | Am9 Ab13#11 | Gm9 C13b9',
  ending: 'Gm9 C13b9 | Fmaj9',
  plan: [
    { part: 'A', lead: 'sax', theme: 'A', feel: 'two', heat: 0.35 },
    { part: 'A2', lead: 'sax', theme: 'A2', feel: 'two', heat: 0.4 },
    { part: 'B', lead: 'guitar', theme: 'B', feel: 'walk', heat: 0.55 },
    { part: 'A2', lead: 'sax', theme: 'A2', feel: 'two', heat: 0.45 },
    { part: 'A', lead: 'guitar', feel: 'walk', heat: 0.5 },
    { part: 'A2', lead: 'guitar', feel: 'walk', heat: 0.6 },
    { part: 'B', lead: 'keys', feel: 'walk', heat: 0.65 },
    { part: 'A2', lead: 'sax', theme: 'A2', feel: 'two', heat: 0.4 },
  ],
};

const BRASS_RAIL: SwingTune = {
  bpm: 118,
  level: 0.9,
  swing: 1.6,
  comp: 'guitar',
  form: {
    A: `Bb13 | Eb13 | Bb13 | Fm9 Bb13 | Eb13 | Edim7 | Bb13 | Dm7b5 G7alt |
      Cm9 | F13 | Bb13 G13b9 | Cm9 F13`,
  },
  themes: {
    A: `.5 F4 .5, 1 Ab4 .5, 1.5 Bb4 .5, 2 D5 1, 3 Bb4 .5, 3.5 G4 .5 | 0 G4 1, 2.5 Bb4 .5, 3 Db5 .5, 3.5 Bb4 .5 |
      .5 F4 .5, 1 Ab4 .5, 1.5 Bb4 .5, 2 D5 1, 3 F5 1 | 0 Eb5 1, 1 C5 .5, 1.5 Ab4 .5, 2 G4 1 |
      .5 F4 .5, 1 G4 .5, 1.5 Bb4 .5, 2 Db5 1, 3 Bb4 .5, 3.5 G4 .5 | 0 G4 1.5, 2.5 Bb4 .5, 3 Db5 .5, 3.5 E5 .5 |
      0 F5 1, 1 D5 .5, 1.5 Bb4 .5, 2 Ab4 .5, 2.5 F4 1 | 1 C5 .5, 1.5 Ab4 .5, 2 B4 1, 3 Ab4 .5, 3.5 G4 .5 |
      0 G4 .5, .5 Bb4 .5, 1 D5 .5, 1.5 Eb5 1.5, 3 D5 .5, 3.5 C5 .5 | 0 A4 .5, .5 C5 .5, 1 Eb5 .5, 1.5 D5 1.5, 3 C5 .5, 3.5 A4 .5 |
      0 Bb4 2 | `,
    A2: `.5 F4 .5, 1 Ab4 .5, 1.5 Bb4 .5, 2 D5 1, 3 Bb4 .5, 3.5 G4 .5 | 0 G4 1, 2.5 Bb4 .5, 3 Db5 .5, 3.5 Eb5 .5 |
      0 F5 1, 1.5 D5 .5, 2 Bb4 1, 3 Ab4 .5, 3.5 F4 .5 | 0 G4 1, 1 Ab4 .5, 1.5 C5 .5, 2 D5 1.5 |
      .5 F5 .5, 1 Eb5 .5, 1.5 Db5 .5, 2 Bb4 1, 3 G4 1 | .5 G4 .5, 1 Bb4 .5, 1.5 Db5 .5, 2 E5 1.5, 3.5 F5 .5 |
      0 F5 1.5, 1.5 D5 .5, 2 Bb4 1.5 | 1 Ab4 .5, 1.5 C5 .5, 2 Eb5 1, 3 Db5 .5, 3.5 B4 .5 |
      0 C5 1, 1 D5 .5, 1.5 Eb5 1, 3 G5 1 | 0 F5 1, 1 D5 .5, 1.5 C5 .5, 2 A4 1.5, 3.5 A4 .5 |
      0 Bb4 1, 1.5 F4 .5, 2 G4 1 | `,
  },
  intro: 'Bb13 G13b9 | Cm9 F13 | Bb13 G13b9 | Cm9 F13',
  ending: 'Cm9 F13 | Bb13',
  plan: [
    { part: 'A', lead: 'trumpet', theme: 'A', feel: 'walk', heat: 0.4 },
    { part: 'A', lead: 'trumpet', theme: 'A2', feel: 'walk', heat: 0.5 },
    { part: 'A', lead: 'vibes', feel: 'walk', heat: 0.55 },
    { part: 'A', lead: 'vibes', feel: 'walk', heat: 0.7 },
    { part: 'A', lead: 'keys', feel: 'walk', heat: 0.6 },
    { part: 'A', lead: 'keys', feel: 'walk', heat: 0.75 },
    { part: 'A', lead: 'trumpet', feel: 'walk', heat: 0.65 },
    { part: 'A', lead: 'trumpet', theme: 'A2', feel: 'walk', heat: 0.5 },
  ],
};

const WET_STREETS: SwingTune = {
  bpm: 72,
  level: 1.15,
  swing: 1.6,
  comp: 'felt',
  form: {
    A: `Cm9 | Am7b5 | Abmaj9 | G7alt | Cm9 | F13#11 | Dbmaj9 | G7alt |
      Fm9 | Dbmaj9 | Ebm9 | Ab13 | Dm7b5 | G7alt | Cm6 | Dm7b5 G7alt`,
  },
  themes: {
    A: `1 Eb5 .5, 1.5 G5 .5, 2 D5 2 | .5 C5 .5, 1 Eb5 .5, 1.5 D5 .5, 2 A4 2 |
      1 C5 .5, 1.5 Eb5 .5, 2 Bb4 1, 3 G4 1 | 0 Eb5 1.5, 1.5 Db5 .5, 2 B4 2 |
      1 Eb5 .5, 1.5 G5 .5, 2 Bb5 1, 3 G5 1 | 0 A5 1.5, 1.5 G5 .5, 2 D5 2 |
      .5 F5 .5, 1 Ab5 1, 2 Eb5 1.5, 3.5 C5 .5 | 0 B4 3 |
      1 Ab5 .5, 1.5 G5 .5, 2 Eb5 1, 3 C5 1 | 0 F5 1.5, 1.5 Eb5 .5, 2 C5 2 |
      1 Gb5 .5, 1.5 F5 .5, 2 Db5 1, 3 Bb4 1 | 0 Eb5 1.5, 1.5 Bb4 .5, 2 C5 2 |
      1 Ab4 .5, 1.5 C5 .5, 2 F5 1.5, 3.5 Eb5 .5 | 0 Eb5 1, 1 Db5 .5, 1.5 Bb4 .5, 2 B4 2 |
      .5 D5 .5, 1 Eb5 .5, 1.5 D5 .5, 2 G4 2 | `,
  },
  intro: 'Cm9 | Abmaj9 | Dm7b5 | G7alt',
  ending: 'Dm7b5 G7alt | Cm9',
  plan: [
    { part: 'A', lead: 'vibes', theme: 'A', feel: 'still', heat: 0.25 },
    { part: 'A', lead: 'keys', feel: 'still', heat: 0.35 },
    { part: 'A', lead: 'vibes', feel: 'two', heat: 0.45 },
    { part: 'A', lead: 'vibes', theme: 'A', feel: 'two', heat: 0.3 },
  ],
};

export const TUNES: Record<RecordId, Tune> = {
  'slow-train': SLOW_TRAIN,
  'brass-rail': BRASS_RAIL,
  'wet-streets': WET_STREETS,
  ...GROOVE_TUNES,
};
