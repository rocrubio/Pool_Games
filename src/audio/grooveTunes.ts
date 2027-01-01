import type { GrooveTune } from './tunes';

/** The written part of the rock and roll, bossa nova, rumba and soul records. */

const CHROME: GrooveTune = {
  groove: 'rock',
  bpm: 172,
  level: 0.98,
  swing: 1,
  form: {
    // Twelve bars.
    A: 'A7 | A7 | A7 | A7 | D7 | D7 | A7 | A7 | E7 | D7 | A7 | E7',
  },
  themes: {
    head: `.5 E4 .4, 1 A4 .4, 1.5 C#5 .4, 2 E5 1, 3.5 C#5 .4 | 0 E5 .4, .4 F#5 .4, 1 E5 1.5 |
      .4 E4 .4, 1 A4 .4, 1.5 C#5 .4, 2 E5 .4, 2.5 G5 1, 3.5 E5 .4 | 0 E5 1, 1 C#5 .4, 1.5 A4 1.5 |
      0 F#5 1, 1 D5 .4, 1.5 F#5 .4, 2 A5 1, 3.5 F#5 .4 | 0 F#5 .4, .4 E5 .4, 1 D5 1, 2.5 C5 .4, 3 D5 .4 |
      0 E5 1.5, 1.5 C#5 .4, 2 A4 1 | 1 C5 .4, 1.5 C#5 .4, 2 E5 .4, 2.5 A4 1 |
      0 G#5 .4, .4 G#5 .4, 1 F#5 .4, 1.5 E5 1.5, 3.5 D5 .4 |
      0 F#5 .4, .4 F#5 .4, 1 E5 .4, 1.5 D5 1.5, 3.5 C5 .4 | 0 C#5 .4, .4 E5 .4, 1 A4 2 |
      1 B4 .4, 1.5 D5 .4, 2 E5 .4, 2.5 G#4 1`,
    riff: `0 A3 .4, .4 E4 .4, 1 G4 .4, 1.5 F#4 .4, 2 E4 1, 3 C#4 .4, 3.5 E4 .4 |
      0 A3 .4, .4 E4 .4, 1 G4 .4, 1.5 A4 .4, 2 G4 1, 3 E4 .4, 3.5 C#4 .4 |
      0 A3 .4, .4 E4 .4, 1 G4 .4, 1.5 F#4 .4, 2 E4 1, 3 C#4 .4, 3.5 E4 .4 |
      0 A4 .4, .4 G4 .4, 1 E4 .4, 1.5 C#4 .4, 2 A3 1.5 |
      0 D4 .4, .4 A4 .4, 1 C5 .4, 1.5 B4 .4, 2 A4 1, 3 F#4 .4, 3.5 A4 .4 |
      0 D4 .4, .4 A4 .4, 1 C5 .4, 1.5 D5 .4, 2 C5 1, 3 A4 .4, 3.5 F#4 .4 |
      0 A3 .4, .4 E4 .4, 1 G4 .4, 1.5 F#4 .4, 2 E4 1, 3 C#4 .4, 3.5 E4 .4 |
      0 A4 .4, .4 G4 .4, 1 E4 .4, 1.5 C#4 .4, 2 A3 1.5 |
      0 E4 .4, .4 B4 .4, 1 D5 .4, 1.5 C#5 .4, 2 B4 1, 3 G#4 .4, 3.5 B4 .4 |
      0 D4 .4, .4 A4 .4, 1 C5 .4, 1.5 B4 .4, 2 A4 1, 3 F#4 .4, 3.5 A4 .4 |
      0 A3 .4, .4 C#4 .4, 1 E4 .4, 1.5 G4 .4, 2 A4 1.5 |
      0 E4 .4, 1 G#4 .4, 2 B4 .4, 2.5 D5 .4, 3 E5 1`,
    // Sung alone between the stops, then the band is back.
    stops: `1 A4 .4, 1.5 C#5 .4, 2 E5 .4, 2.5 A5 .4, 3 G5 .4, 3.5 E5 .4 |
      1 A4 .4, 1.5 C#5 .4, 2 E5 .4, 2.5 G5 .4, 3 E5 1 |
      1 C5 .4, 1.5 C#5 .4, 2 E5 .4, 2.5 A5 .4, 3 G5 .4, 3.5 E5 .4 |
      1 C#5 .4, 1.5 E5 .4, 2 A4 1.5 |
      0 F#5 .4, .4 A5 1, 2 F#5 .4, 2.5 D5 1 | 0 F#5 .4, .4 A5 .4, 1.5 F#5 .4, 2 D5 1.5 |
      0 E5 .4, .4 G5 1, 2 E5 .4, 2.5 C#5 1 | 0 A4 .4, 1 C#5 .4, 2 E5 1.5 |
      0 B5 1, 1 G#5 .4, 1.5 E5 .4, 2 D5 1.5 | 0 A5 1, 1 F#5 .4, 1.5 D5 .4, 2 C5 1.5 |
      0 C#5 .4, .4 E5 .4, 1 G5 .4, 1.5 A5 2 | 0 G#5 1, 1.5 E5 .4, 2 B4 1.5`,
  },
  opening: { lead: 'twang', theme: 'intro' },
  intro: 'E7 | E7 | E7 | E7',
  ending: 'E7 | D7 | A7 E7 | A7',
  plan: [
    { part: 'A', lead: 'twang', theme: 'head', heat: 0.45 },
    { part: 'A', lead: 'twang', theme: 'head', heat: 0.6 },
    { part: 'A', lead: 'twang', theme: 'stops', heat: 0.6, stops: true },
    { part: 'A', lead: 'piano', heat: 0.6 },
    { part: 'A', lead: 'piano', heat: 0.8 },
    { part: 'A', lead: 'twang', theme: 'riff', heat: 0.3 },
    { part: 'A', lead: 'twang', heat: 0.7 },
    { part: 'A', lead: 'twang', heat: 0.85 },
    { part: 'A', lead: 'piano', heat: 0.5, stops: true },
    { part: 'A', lead: 'twang', theme: 'riff', heat: 0.65 },
    { part: 'A', lead: 'twang', theme: 'head', heat: 0.9 },
  ],
};
CHROME.themes.intro = `0 E4 .4, .4 G4 .4, 1 G#4 .4, 1.5 B4 .4, 2 D5 .4, 2.5 E5 .4, 3 D5 .4, 3.5 B4 .4 |
  0 E5 1, 1.5 D5 .4, 2 B4 1.5 |
  0 E4 .4, .4 G4 .4, 1 G#4 .4, 1.5 B4 .4, 2 D5 .4, 2.5 E5 .4, 3 G5 .4, 3.5 E5 .4 |
  0 G#5 .4, 1 E5 .4, 2 D5 .4, 2.5 B4 .4, 3 E4 1`;

const BOSSA: GrooveTune = {
  groove: 'bossa',
  bpm: 126,
  level: 1.1,
  swing: 1,
  form: {
    A: 'Dm9 | Dm9 | Bbmaj9 | Em7b5 A7alt | Dm9 | G13 | Cmaj9 | A7alt',
    B: 'Fmaj9 | Fm6 | Em9 | A13b9 | Dm9 | G13 | Em7b5 | A7alt',
  },
  themes: {
    A: `0 A5 1.5, 1.5 F5 .5, 2 E5 1.5 | .5 D5 .5, 1 E5 .5, 1.5 F5 .5, 2 A5 1.5 |
      0 D6 1.5, 1.5 C6 .5, 2 A5 1.5 | 0 Bb5 1, 1 G5 1, 2 F5 .5, 2.5 G5 .5, 3 C#5 1 |
      0 D5 1.5, 1.5 E5 .5, 2 F5 1.5, 3.5 A5 .5 | 0 B5 1.5, 1.5 A5 .5, 2 E5 2 |
      0 G5 1.5, 1.5 E5 .5, 2 D5 1.5 | .5 C#5 .5, 1 F5 .5, 1.5 G5 .5, 2 F5 1.5`,
    B: `0 C6 2, 2.5 A5 .5, 3 G5 1 | 0 Ab5 2, 2.5 G5 .5, 3 F5 1 | 0 G5 2, 2.5 F#5 .5, 3 E5 1 |
      0 F#5 1.5, 1.5 Bb5 .5, 2 G5 1.5 | 0 F5 1.5, 1.5 A5 .5, 2 C6 1.5, 3.5 D6 .5 |
      0 B5 2, 2.5 A5 .5, 3 F5 1 | 0 E5 1, 1 G5 .5, 1.5 Bb5 1.5 | 0 C6 1, 1 Bb5 .5, 1.5 G5 .5, 2 C#5 1.5`,
  },
  intro: 'Dm9 | G13 | Dm9 | G13 | Dm9 | G13 | Em7b5 | A7alt',
  ending: 'Em7b5 A7alt | Dm9',
  plan: [
    { part: 'A', lead: 'flute', theme: 'A', heat: 0.35 },
    { part: 'A', lead: 'flute', theme: 'A', heat: 0.45 },
    { part: 'B', lead: 'flute', theme: 'B', heat: 0.55 },
    { part: 'A', lead: 'flute', theme: 'A', heat: 0.45 },
    { part: 'A', lead: 'nylon', heat: 0.3 },
    { part: 'A', lead: 'nylon', heat: 0.45 },
    { part: 'B', lead: 'nylon', heat: 0.55 },
    { part: 'A', lead: 'flute', heat: 0.6 },
    { part: 'A', lead: 'flute', heat: 0.65 },
    { part: 'B', lead: 'flute', theme: 'B', heat: 0.6 },
    { part: 'A', lead: 'flute', theme: 'A', heat: 0.4 },
    { part: 'A', lead: 'flute', theme: 'A', heat: 0.3 },
  ],
};

const COURTYARD: GrooveTune = {
  groove: 'rumba',
  bpm: 108,
  level: 1.22,
  swing: 1,
  form: {
    A: 'Am | G | F | E7b9 | Am | G | F E7b9 | E7b9',
    B: 'C | G | Dm | Am | F | C | Bm7b5 | E7b9',
  },
  themes: {
    A: `0 E5 1, 1 F5 .25, 1.25 E5 .25, 1.5 C5 .5, 2 A4 1, 3 B4 .5, 3.5 C5 .5 |
      0 D5 1.5, 1.5 E5 .25, 1.75 D5 .25, 2 B4 1, 3.5 D5 .5 |
      0 C5 1, 1 D5 .25, 1.25 C5 .25, 1.5 A4 .5, 2 F4 1, 3 G4 .5, 3.5 A4 .5 |
      0 G#4 1.5, 1.5 A4 .25, 1.75 G#4 .25, 2 E4 1.5 |
      .5 A4 .5, 1 C5 .5, 1.5 E5 .5, 2 A5 1.5, 3.5 G5 .5 | 0 B5 .5, .5 A5 .5, 1 G5 1, 2 D5 1, 3 G5 1 |
      0 F5 .5, .5 E5 .5, 1 C5 1, 2 D5 .5, 2.5 C5 .5, 3 B4 1 |
      0 G#4 .5, .5 B4 .5, 1 D5 .5, 1.5 F5 .5, 2 E5 .25, 2.25 F5 .25, 2.5 E5 1`,
    B: `0 G5 1.5, 1.5 A5 .25, 1.75 G5 .25, 2 E5 1.5 | 0 D5 1, 1 G5 .5, 1.5 B5 1.5, 3.5 A5 .5 |
      0 F5 1.5, 1.5 G5 .25, 1.75 F5 .25, 2 D5 1.5 | 0 C5 1, 1 E5 .5, 1.5 A5 2 |
      0 A5 1, 1 G5 .5, 1.5 F5 .5, 2 C5 1.5 | 0 E5 1, 1 D5 .5, 1.5 E5 .5, 2 G5 1.5 |
      0 F5 1, 1 D5 .5, 1.5 B4 .5, 2 A4 1.5 |
      0 G#4 .5, .5 A4 .5, 1 B4 .5, 1.5 D5 .5, 2 F5 .5, 2.5 E5 1.5`,
    // Runs of quick notes between the verses.
    falseta: `0 A4 .25, .25 B4 .25, .5 C5 .25, .75 D5 .25, 1 E5 1, 2 F5 .25, 2.25 E5 .25, 2.5 D5 .25, 2.75 C5 .25, 3 B4 .5 |
      0 B4 .25, .25 C5 .25, .5 D5 .5, 1 G5 1, 2 F5 .25, 2.25 E5 .25, 2.5 D5 .5, 3 B4 .5 |
      0 A4 .25, .25 C5 .25, .5 F5 .5, 1 A5 1, 2 G5 .25, 2.25 F5 .25, 2.5 E5 .5, 3 C5 .5 |
      0 B4 .25, .25 C5 .25, .5 B4 .25, .75 G#4 .25, 1 E4 1, 2.5 G#4 .25, 2.75 B4 .25, 3 D5 .5 |
      0 E5 .25, .25 F5 .25, .5 E5 .25, .75 D5 .25, 1 C5 .5, 1.5 A4 .5, 2 E5 1.5 |
      0 D5 .25, .25 E5 .25, .5 D5 .25, .75 C5 .25, 1 B4 .5, 1.5 G4 .5, 2 D5 1.5 |
      0 C5 .5, .5 A4 .25, .75 C5 .25, 1 F5 1, 2 E5 .25, 2.25 D5 .25, 2.5 C5 .5, 3 B4 .5 |
      0 G#4 .25, .25 B4 .25, .5 D5 .25, .75 F5 .25, 1 E5 2`,
  },
  intro: 'Am | G | F | E7b9',
  ending: 'F E7b9 | Am',
  plan: [
    { part: 'A', lead: 'nylon', theme: 'A', heat: 0.35 },
    { part: 'A', lead: 'nylon', theme: 'A', heat: 0.55 },
    { part: 'B', lead: 'nylon', theme: 'B', heat: 0.7 },
    { part: 'A', lead: 'nylon', theme: 'A', heat: 0.6 },
    { part: 'A', lead: 'nylon', theme: 'falseta', heat: 0.35 },
    // Nobody leads: hands, box and the fan of the strings.
    { part: 'A', heat: 0.75 },
    { part: 'B', lead: 'nylon', heat: 0.75 },
    { part: 'A', lead: 'nylon', theme: 'falseta', heat: 0.5, stops: true },
    { part: 'B', lead: 'nylon', theme: 'B', heat: 0.8 },
    { part: 'A', lead: 'nylon', theme: 'A', heat: 0.85 },
    { part: 'A', lead: 'nylon', theme: 'A', heat: 0.65 },
  ],
};

const CLOSING: GrooveTune = {
  groove: 'soul',
  // Dotted quarters: twelve eighths to the bar.
  bpm: 60,
  level: 1.03,
  swing: 1,
  form: {
    A: 'Ebmaj9 | Cm9 | Abmaj9 | Bb13 | Gm9 | Cm9 | Fm9 | Bb13',
    B: 'Abmaj9 | Abm6 | Gm9 | C13b9 | Fm9 | Dm7b5 G7alt | Cm9 | Bb13',
  },
  themes: {
    A: `0 G4 1.667, 1.667 Bb4 .333, 2 D5 1.667, 3.667 C5 .333 | 0 Bb4 2, 2.667 C5 .333, 3 D5 1 |
      0 Eb5 1.667, 1.667 C5 .333, 2 Bb4 1.333 | 0 Ab4 1, 1 Bb4 .667, 1.667 C5 .333, 2 D5 1.333 |
      0 F5 1.667, 1.667 D5 .333, 2 Bb4 1.333 | 0 Eb5 1.333, 1.333 D5 .333, 1.667 Eb5 .333, 2 G5 1.333 |
      0 F5 1, 1 Eb5 .667, 1.667 C5 .333, 2 Ab4 1.333 | 0 G4 1.667, 1.667 F4 .333, 2 Bb4 1.333`,
    B: `0 C5 1.667, 1.667 Eb5 .333, 2 G5 1.333 | 0 F5 1.667, 1.667 Eb5 .333, 2 B4 1.333 |
      0 Bb4 1.667, 1.667 D5 .333, 2 F5 1.333 | 0 E5 1.667, 1.667 Db5 .333, 2 Bb4 1.333 |
      0 Ab4 1, 1 C5 1, 2 G5 1.333 | 0 F5 1, 1 Ab5 .667, 1.667 F5 .333, 2 Eb5 1, 3 B4 1 |
      0 G5 2.667, 2.667 Eb5 .333, 3 D5 1 | 0 C5 1.667, 1.667 D5 .333, 2 F5 1.333`,
  },
  intro: 'Ebmaj9 | Cm9 | Abmaj9 | Bb13',
  ending: 'Fm9 Bb13 | Ebmaj9',
  plan: [
    { part: 'A', lead: 'horn', theme: 'A', heat: 0.3 },
    { part: 'B', lead: 'organ', theme: 'B', heat: 0.45 },
    { part: 'A', lead: 'clean', heat: 0.5 },
    { part: 'B', lead: 'horn', theme: 'B', heat: 0.7 },
    { part: 'A', lead: 'organ', heat: 0.8 },
    { part: 'A', lead: 'horn', theme: 'A', heat: 0.6 },
  ],
};

export const GROOVE_TUNES = {
  'chrome-cherry': CHROME,
  'paper-boats': BOSSA,
  'orange-courtyard': COURTYARD,
  'till-closing': CLOSING,
};
