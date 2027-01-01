import { between, pick, type Rng } from './dsp';
import { GROOVES, type Hand, type Phrases } from './grooves';
import {
  bassRoot,
  chordAt,
  has,
  nearest,
  parseChord,
  parsePitch,
  voice,
  walk,
  type Chord,
  type Chords,
} from './harmony';
import type { RecordId } from './records';
import { TUNES, type LeadVoice, type SwingPart, type SwingTune } from './tunes';
import type { Percussion } from './timbres';

export { chordAt };

/**
 * Writes one performance of a record: intro, theme, solos made from motifs, theme, ending.
 * The same seed gives the same performance.
 */

export type Drum = 'swish' | 'tap' | 'kick' | 'rim' | 'ride' | 'hat' | 'crash' | Percussion;

/** Chord instruments of the records that are not jazz. */
export type Backing = 'piano' | 'strum' | 'arp' | 'organ' | 'horns';

export interface Note {
  voice: 'bass' | 'comp' | 'lead' | Backing | Drum;
  /** In quarter notes from the start of the bar, before swing. */
  at: number;
  beats: number;
  /** MIDI number; 0 for drums. */
  pitch: number;
  /** 0 to 1. */
  gain: number;
  lead?: LeadVoice;
  /** Semitones below the note where it starts, gliding up. */
  scoop?: number;
}

export interface Bar {
  part: string;
  bpm: number;
  chords: { at: number; chord: Chord }[];
  notes: Note[];
}

export const BEATS = 4;

/** The range each lead may use. */
export const RANGES: Record<LeadVoice, readonly [number, number]> = {
  sax: [51, 77],
  trumpet: [58, 80],
  guitar: [52, 77],
  vibes: [62, 86],
  keys: [62, 86],
  twang: [45, 83],
  piano: [60, 86],
  flute: [62, 86],
  nylon: [52, 84],
  organ: [55, 84],
  horn: [55, 81],
  clean: [52, 79],
};

const parseBars = (form: string): Chords[] =>
  form.split('|').map((bar) => {
    const names = bar.trim().split(/\s+/);
    return names.map((name, i) => ({ at: (i * BEATS) / names.length, chord: parseChord(name) }));
  });

// --- lead ---------------------------------------------------------------------------------

function theme(text: string, lead: LeadVoice, rng: Rng): Note[][] {
  return text.split('|').map((bar) =>
    bar
      .split(',')
      .filter((s) => s.trim())
      .map((s) => {
        const [at, name, beats] = s.trim().split(/\s+/) as [string, string, string];
        const long = Number(beats) >= 1;
        return {
          voice: 'lead',
          at: Number(at),
          beats: Number(beats),
          pitch: parsePitch(name),
          gain: (long ? 0.74 : 0.62) + 0.12 * rng(),
          lead,
          ...(long && rng() < 0.4 ? { scoop: 1 } : {}),
        };
      }),
  );
}

type Cell = readonly (readonly [number, number])[];

/** One-bar rhythms for the start of an idea: where and how long. */
const CALLS: readonly Cell[] = [
  [
    [0.5, 0.5],
    [1, 0.5],
    [1.5, 0.5],
    [2, 1.5],
  ],
  [
    [1, 0.5],
    [1.5, 0.5],
    [2, 0.5],
    [2.5, 0.5],
    [3, 0.5],
    [3.5, 0.5],
  ],
  [
    [0, 1],
    [1.5, 0.5],
    [2, 0.5],
    [2.5, 1],
  ],
  [
    [0.5, 0.5],
    [1, 0.5],
    [1.5, 0.5],
    [2, 0.5],
    [2.5, 0.5],
    [3, 1],
  ],
  [
    [1.5, 0.5],
    [2, 1],
    [3, 0.5],
    [3.5, 0.5],
  ],
  [
    [1, 1 / 3],
    [1 + 1 / 3, 1 / 3],
    [1 + 2 / 3, 1 / 3],
    [2, 1.5],
  ],
  [
    [0, 1.5],
    [1.5, 0.5],
    [2, 1],
    [3, 0.5],
    [3.5, 0.5],
  ],
];

/** One-bar rhythms that close it and leave room. */
const ANSWERS: readonly Cell[] = [
  [[0, 2]],
  [
    [0, 0.5],
    [0.5, 0.5],
    [1, 2],
  ],
  [
    [0, 1],
    [1, 0.5],
    [1.5, 1.5],
  ],
  [
    [0.5, 0.5],
    [1, 0.5],
    [1.5, 1.5],
  ],
  [
    [0, 0.5],
    [0.5, 1],
  ],
  [
    [0, 1.5],
    [1.5, 1],
  ],
];

const CONTOURS: readonly (readonly number[])[] = [
  [1, 1, 1, -1, -2, 1],
  [2, 1, -1, -1, -1, 2],
  [-1, -1, 2, 1, -1, -1],
  [1, 2, -1, -1, 1, -2],
  [-1, 1, 1, 2, -1, -1],
  [2, 2, -1, -1, -1, -1],
];

interface Slot {
  bar: number;
  at: number;
  beats: number;
}

const strong = (s: Slot): boolean => s.at % 2 === 0 || s.beats >= 1;

/** Steps from one scale tone to another. */
function step(chord: Chord, from: number, steps: number): number {
  let p = from;
  for (let left = Math.abs(steps); left > 0; left--) {
    const way = Math.sign(steps);
    p = nearest(chord.scale, chord, p + way, way, p);
  }
  return p;
}

/** Lays a contour over the harmony: resting notes land on chord tones, the rest pass through. */
function line(
  slots: readonly Slot[],
  contour: readonly number[],
  bars: readonly Chords[],
  start: number,
  [low, high]: readonly [number, number],
): number[] {
  const out: number[] = [];
  let last = start;
  slots.forEach((s, i) => {
    const chord = chordAt(bars[s.bar]!, s.at);
    let move = contour[i % contour.length]! * (i === 0 ? 0 : 1);
    if (last > high - 4) move = -Math.abs(move);
    if (last < low + 4) move = Math.abs(move);
    let p = move ? step(chord, last, move) : last;
    const avoid = i ? last : undefined;
    if (strong(s)) p = nearest(chord.tones, chord, p, move, avoid);
    else if (!has(chord.scale, chord, p)) p = nearest(chord.scale, chord, p, move, avoid);
    while (p > high) p = nearest(chord.tones, chord, p - 3, -1);
    while (p < low) p = nearest(chord.tones, chord, p + 3, 1);
    out.push(p);
    last = p;
  });
  return out;
}

/** Leans into some chord tones from a half step away. */
function approach(
  slots: readonly Slot[],
  pitches: number[],
  [low, high]: readonly [number, number],
  rng: Rng,
): void {
  for (let i = 1; i < slots.length - 1; i++) {
    const next = slots[i + 1]!;
    const gap = (next.bar - slots[i]!.bar) * BEATS + next.at - slots[i]!.at;
    if (strong(slots[i]!) || !strong(next) || gap > 0.5 || rng() > 0.32) continue;
    const side = pitches[i - 1]! > pitches[i + 1]! ? 1 : rng() < 0.7 ? -1 : 1;
    const p = pitches[i + 1]! + side;
    if (p !== pitches[i - 1] && p >= low && p <= high) pitches[i] = p;
  }
}

/**
 * Improvises in ideas of four bars: a motif, the same rhythm and shape moved to the new
 * harmony, then something that answers it. Every chorus gets its own motifs.
 */
function solo(
  bars: readonly Chords[],
  lead: LeadVoice,
  heat: number,
  rng: Rng,
  { calls, answers }: Phrases = { calls: CALLS, answers: ANSWERS },
): Note[][] {
  const out: Note[][] = bars.map(() => []);
  const [low, high] = RANGES[lead];
  let last = Math.round(low + (high - low) * (0.4 + 0.25 * heat));
  let motif = pick(rng, calls);
  let shape = pick(rng, CONTOURS);

  const say = (bar: number, cells: readonly Cell[], contour: readonly number[]): void => {
    const slots: Slot[] = [];
    cells.forEach((cell, k) => {
      if (bar + k < bars.length)
        cell.forEach(([at, beats]) => slots.push({ bar: bar + k, at, beats }));
    });
    const chord = chordAt(bars[slots[0]!.bar]!, slots[0]!.at);
    const start = nearest(chord.tones, chord, last + Math.round(between(rng, -3, 3)), 1);
    const pitches = line(slots, contour, bars, Math.min(high, Math.max(low, start)), [low, high]);
    approach(slots, pitches, [low, high], rng);
    slots.forEach((s, i) => {
      const top = pitches[i]! > (pitches[i - 1] ?? 0) && pitches[i]! > (pitches[i + 1] ?? 0);
      const off = s.at % 1 !== 0 ? 0.06 : 0;
      const gain = 0.5 + 0.2 * heat + (top ? 0.12 : 0) + off + 0.1 * rng();
      const scoop = s.beats >= 1 && rng() < 0.35 ? { scoop: 1 } : {};
      const { at, beats } = s;
      out[s.bar]!.push({ voice: 'lead', at, beats, pitch: pitches[i]!, gain, lead, ...scoop });
    });
    last = pitches.at(-1)!;
  };

  for (let bar = 0; bar < bars.length; bar += 4) {
    if (bar % 8 === 0 || rng() < 0.5) motif = pick(rng, calls);
    if (bar % 8 === 0) shape = pick(rng, CONTOURS);
    say(bar, [motif, pick(rng, answers)], shape);
    if (bar + 2 >= bars.length) continue;
    const turned = rng() < 0.3 ? shape.map((v) => -v) : shape;
    if (rng() < 0.55 + 0.3 * heat) say(bar + 2, [motif, pick(rng, answers)], turned);
    else say(bar + 2, [pick(rng, answers)], turned);
  }
  return out;
}

// --- rhythm section -------------------------------------------------------------------------

const COMPS: Record<SwingTune['comp'], readonly Cell[]> = {
  rhodes: [
    [[0, 3]],
    [
      [0, 1.5],
      [2.5, 1],
    ],
    [
      [0.5, 1],
      [2.5, 1.2],
    ],
    [[1.5, 2]],
    [
      [0, 1.8],
      [3.5, 0.5],
    ],
  ],
  felt: [
    [[0, 3.6]],
    [
      [0, 1.9],
      [2, 1.9],
    ],
    [[0.5, 3]],
    [
      [0, 2.4],
      [2.5, 1.4],
    ],
  ],
  guitar: [
    [
      [0, 0.42],
      [1, 0.34],
      [2, 0.42],
      [3, 0.34],
    ],
    [
      [0, 0.42],
      [1, 0.34],
      [2, 0.42],
      [3, 0.34],
    ],
    [
      [0, 0.8],
      [1.5, 0.4],
      [3, 0.35],
    ],
    [
      [0, 0.42],
      [1, 0.34],
      [2.5, 0.8],
    ],
  ],
};

function comp(
  tune: SwingTune,
  chords: Chords,
  next: Chord,
  hand: Hand,
  part: SwingPart,
  rng: Rng,
): Note[] {
  const notes: Note[] = [];
  let hits: Cell = pick(rng, COMPS[tune.comp]);
  // Each change of harmony has to be heard.
  if (chords.length > 1 && !hits.some(([at]) => at >= 2 && at < 3))
    hits = [
      [0, 1.7],
      [2, 1.6],
    ];
  // A soloist at the same keyboard has one hand left for the chords.
  const busy = part.lead === 'keys' ? 0.75 : 1;
  for (const [at, beats] of hits) {
    const chord = at >= 3.5 ? next : chordAt(chords, at);
    hand.last = voice(chord, hand.last, tune.comp === 'guitar' ? 58 : 57);
    const firm = (at % 1 ? 0.52 : 0.44) + 0.2 * part.heat + 0.08 * rng();
    const back = tune.comp === 'guitar' && at % 2 === 1 ? 1.25 : 1;
    hand.last.forEach((pitch, i) => {
      // The hand lands almost, never quite, together.
      const roll = tune.comp === 'felt' ? 0.035 * i : 0.012 * i;
      const gain = Math.min(
        1,
        firm * busy * back * between(rng, 0.88, 1.06) + 0.05 * (i === 3 ? 1 : 0),
      );
      notes.push({ voice: 'comp', at: at + roll, beats: beats - roll, pitch, gain });
    });
  }
  return notes;
}

function bass(chords: Chords, next: Chord, part: SwingPart, last: Hand, rng: Rng): Note[] {
  const notes: Note[] = [];
  const add = (at: number, beats: number, pitch: number, gain: number, scoop?: number): void => {
    notes.push({ voice: 'bass', at, beats, pitch, gain, ...(scoop ? { scoop } : {}) });
    last.last = [pitch];
  };
  chords.forEach(({ at, chord }, i) => {
    const after = chords[i + 1]?.chord ?? next;
    const span = (chords[i + 1]?.at ?? BEATS) - at;
    const from = last.last?.[0] ?? 36;
    if (part.feel === 'walk') {
      walk(chord, after, span, from, rng).forEach((p, k) => {
        const firm = k % 2 ? 0.82 : 0.74;
        add(at + k, 0.94, p, firm + 0.12 * rng(), k === 0 && rng() < 0.1 ? 1 : 0);
        // A dead note in the crack of the beat keeps it rolling.
        if (rng() < 0.09 + 0.1 * part.heat)
          notes.push({ voice: 'bass', at: at + k + 0.5, beats: 0.18, pitch: p, gain: 0.3 });
      });
      return;
    }
    const root = bassRoot(chord, from);
    const target = bassRoot(after, root);
    if (span <= 2) {
      add(at, 1.8, root, 0.76 + 0.1 * rng());
      return;
    }
    const pickup = rng() < (part.feel === 'two' ? 0.55 : 0.35);
    if (part.feel === 'still')
      add(0, pickup ? 3.3 : 3.8, root, 0.72 + 0.1 * rng(), rng() < 0.2 ? 1 : 0);
    else {
      add(0, 1.85, root, 0.78 + 0.1 * rng());
      const fifth = nearest(chord.tones.slice(0, 3), chord, root + (root > 40 ? -5 : 7), -1, root);
      add(2, pickup ? 1.4 : 1.8, fifth, 0.7 + 0.1 * rng());
    }
    if (pickup) add(3.5, 0.45, target + (rng() < 0.7 ? -1 : 1), 0.6);
  });
  return notes;
}

function drums(tune: SwingTune, part: SwingPart, bar: number, last: boolean, rng: Rng): Note[] {
  const notes: Note[] = [];
  const hit = (kind: Drum, at: number, gain: number, beats = 0.5): void => {
    notes.push({ voice: kind, at, beats, pitch: 0, gain: gain * between(rng, 0.85, 1.1) });
  };
  const { heat } = part;
  const slow = part.feel === 'still';
  // One hand stirs all the time and leans on two and four.
  if (slow) [0, 2].forEach((at) => hit('swish', at, at ? 0.62 : 0.45, 2));
  else [0, 1, 2, 3].forEach((at) => hit('swish', at, at % 2 ? 0.62 : 0.36, 1));
  [1, 3].forEach((at) => hit('hat', at, slow ? 0.25 : 0.4));
  if (rng() < 0.75 || !bar) hit('kick', 0, 0.34 + 0.2 * heat);
  if (!slow && rng() < 0.35) hit('kick', pick(rng, [2, 2.5]), 0.26 + 0.2 * heat);
  if (last) {
    pick(rng, [
      [2.5, 3, 3.5],
      [3, 3 + 1 / 3, 3 + 2 / 3],
      [2, 2.5, 3, 3 + 1 / 3, 3 + 2 / 3],
    ]).forEach((at, i) => hit('tap', at, 0.4 + 0.12 * i));
    return notes;
  }
  if (tune.comp === 'guitar' && heat >= 0.55) {
    [0, 1, 2, 3].forEach((at) => hit('ride', at, at % 2 ? 0.62 : 0.48));
    [1.5, 3.5].forEach((at) => rng() < 0.85 && hit('ride', at, 0.34));
    if (heat > 0.6 && rng() < 0.6) hit('rim', 3, 0.42);
  } else if (!slow) {
    [0, 1, 2, 3].forEach((at) => hit('tap', at, at % 2 ? 0.34 : 0.2));
    [1.5, 3.5].forEach((at) => rng() < 0.7 && hit('tap', at, 0.22));
  } else if (rng() < 0.3) hit('rim', 3, 0.2);
  if (rng() < 0.12 + 0.2 * heat) hit('tap', pick(rng, [0.5, 2.5]), 0.2 + 0.15 * heat);
  return notes;
}

// --- form -------------------------------------------------------------------------------------

export function compose(record: RecordId, rng: Rng): Bar[] {
  const tune = TUNES[record];
  // The jazz records steer their rhythm section by feel; the others have a groove of their own.
  const swing = tune.groove ? undefined : tune;
  const groove = tune.groove ? GROOVES[tune.groove] : undefined;
  const intro = tune.groove
    ? { part: 'intro', heat: 0.3, ...tune.opening }
    : { part: 'intro', feel: tune.plan[0]!.feel, heat: 0.3 };
  const outro = { part: 'ending', feel: 'two' as const, heat: 0.3 };
  const sections = [
    { part: intro, bars: parseBars(tune.intro) },
    ...tune.plan.map((part) => ({ part, bars: parseBars(tune.form[part.part]!) })),
    { part: outro, bars: parseBars(tune.ending) },
  ];
  const all = sections.flatMap((s) => s.bars);
  const hand: Hand = { last: undefined };
  const left: Hand = { last: undefined };
  const out: Bar[] = [];
  for (const { part, bars } of sections) {
    const lead = 'lead' in part ? part.lead : undefined;
    const melody = !lead
      ? undefined
      : 'theme' in part && part.theme
        ? theme(tune.themes[part.theme]!, lead, rng)
        : solo(bars, lead, part.heat, rng, groove?.phrases);
    bars.forEach((chords, i) => {
      const n = out.length;
      const next = all[n + 1]?.[0]?.chord ?? chords[0]!.chord;
      const notes = [...(melody?.[i] ?? [])];
      const final = n === all.length - 1;
      if (groove) {
        const section = part === intro ? 'intro' : part === outro ? 'ending' : 'body';
        const stops = 'stops' in part && !!part.stops;
        const { heat } = part;
        notes.push(
          ...(final
            ? groove.end(chords[0]!.chord, hand, rng)
            : groove.play({
                chords,
                next,
                section,
                bar: i,
                of: bars.length,
                heat,
                stops,
                hand,
                rng,
              })),
        );
      } else if (final) notes.push(...farewell(chords[0]!.chord, hand));
      else {
        const playing = part as SwingPart;
        // The band slips in one after another.
        if (part !== intro || i > 0 || swing!.comp !== 'felt')
          notes.push(...drums(swing!, playing, i, i === bars.length - 1 && part !== outro, rng));
        if (part !== intro || i > 1 || swing!.comp === 'guitar')
          notes.push(...bass(chords, next, playing, left, rng));
        notes.push(...comp(swing!, chords, next, hand, playing, rng));
      }
      const slower = part === outro ? (final ? 0.7 : 0.86) : 1;
      out.push({
        part: part.part,
        bpm: tune.bpm * slower,
        chords,
        notes: notes.sort((a, b) => a.at - b.at),
      });
    });
  }
  return out;
}

/** The last chord, left to ring. */
function farewell(chord: Chord, hand: Hand): Note[] {
  const root = bassRoot(chord, 36);
  const keys = voice(chord, hand.last, 60);
  return [
    { voice: 'bass', at: 0, beats: 4, pitch: root, gain: 0.8 },
    ...keys.map((pitch, i): Note => ({ voice: 'comp', at: 0.06 * i, beats: 4, pitch, gain: 0.5 })),
    { voice: 'comp', at: 0.5, beats: 3.5, pitch: keys.at(-1)! + 12, gain: 0.34 },
    { voice: 'kick', at: 0, beats: 1, pitch: 0, gain: 0.4 },
    { voice: 'crash', at: 0, beats: 4, pitch: 0, gain: 0.5 },
  ];
}

// --- time ---------------------------------------------------------------------------------------

export interface TimedNote extends Note {
  /** Seconds from the start of the performance. */
  time: number;
  seconds: number;
}

/** Straight eighths become long and short; triplets stay as they are. */
export function swung(at: number, ratio: number): number {
  const beat = Math.floor(at + 1e-6);
  const part = at - beat;
  return Math.abs(part - 0.5) < 0.1 ? beat + ratio / (1 + ratio) + (part - 0.5) : at;
}

/** Puts a performance on the clock, with the small unevenness of people playing. */
export function perform(record: RecordId, bars: readonly Bar[], rng: Rng) {
  const { swing, groove } = TUNES[record];
  // Strummed strings and clapping hands are only milliseconds apart, so stray less.
  const stray = groove ? 0.004 : 0.008;
  const notes: TimedNote[] = [];
  let start = 0.05;
  for (const bar of bars) {
    const beat = 60 / bar.bpm;
    for (const n of bar.notes) {
      const from = swung(n.at, swing);
      // The lead hangs back a little, the bass sits just on top of the beat.
      const lean = n.voice === 'lead' ? 0.012 : n.voice === 'bass' ? -0.004 : 0;
      const human = n.voice === 'swish' ? 0 : between(rng, -stray, stray);
      const time = Math.max(0, start + from * beat + lean + human);
      notes.push({ ...n, time, seconds: (swung(n.at + n.beats, swing) - from) * beat });
    }
    start += BEATS * beat;
  }
  notes.sort((a, b) => a.time - b.time);
  return { notes, seconds: start };
}
