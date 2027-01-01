import { Biquad, between, silence, type Rng, type Samples } from './dsp';
import {
  BAND_RATE,
  bassGhost,
  bassNote,
  blow,
  drum,
  feltNote,
  guitarNote,
  OVERLAP,
  rhodesNote,
  swish,
  vibesNote,
  type Blown,
} from './instruments';
import {
  flute,
  nylonNote,
  organNote,
  percussion,
  pianoNote,
  Rotor,
  twangNote,
  type Percussion,
} from './timbres';
import { compose, perform, type TimedNote } from './music';
import type { RecordId } from './records';
import { TUNES, type LeadVoice, type Tune } from './tunes';
import { createRng } from '../physics/dmath';

/** Plays a record without end, a few seconds at a time. */

const R = BAND_RATE;
const SLAP_BACK = 0.115;
const PITCHED = {
  rhodes: rhodesNote,
  felt: feltNote,
  guitar: guitarNote,
  vibes: vibesNote,
  nylon: nylonNote,
  twang: twangNote,
  piano: pianoNote,
};
const HAND: ReadonlySet<string> = new Set<Percussion>([
  'snare',
  'slap',
  'clap',
  'palm',
  'cajon',
  'cajonTop',
  'shaker',
  'brush',
]);
const PAUSE = 4;

interface Place {
  /** -1 left to 1 right. */
  pan: number;
  gain: number;
  room: number;
  /** Seconds a note takes to die once let go; none for things that just ring. */
  release?: number;
}

const PLACES = {
  bass: { pan: -0.05, gain: 0.42, room: 0.05, release: 0.05 },
  ghost: { pan: -0.05, gain: 0.28, room: 0.05 },
  rhodes: { pan: 0.25, gain: 0.24, room: 0.14, release: 0.13 },
  felt: { pan: 0.2, gain: 0.35, room: 0.2, release: 0.3 },
  chop: { pan: 0.38, gain: 0.165, room: 0.12, release: 0.05 },
  guitar: { pan: 0.3, gain: 0.58, room: 0.2, release: 0.09 },
  vibes: { pan: -0.3, gain: 0.29, room: 0.26, release: 0.5 },
  solo: { pan: 0.22, gain: 0.48, room: 0.18, release: 0.13 },
  touch: { pan: 0.12, gain: 0.85, room: 0.24, release: 0.4 },
  sax: { pan: -0.18, gain: 0.135, room: 0.26 },
  trumpet: { pan: -0.2, gain: 0.17, room: 0.3 },
  swish: { pan: -0.22, gain: 0.12, room: 0.1 },
  tap: { pan: -0.2, gain: 0.2, room: 0.12 },
  kick: { pan: 0, gain: 0.32, room: 0.05 },
  rim: { pan: -0.24, gain: 0.16, room: 0.16 },
  ride: { pan: 0.42, gain: 0.22, room: 0.14 },
  hat: { pan: -0.42, gain: 0.13, room: 0.1 },
  crash: { pan: 0.3, gain: 0.27, room: 0.2 },
  // The other styles.
  twang: { pan: -0.15, gain: 0.4, room: 0.12, release: 0.07 },
  echo: { pan: 0.32, gain: 0.155, room: 0.1, release: 0.07 },
  boogie: { pan: 0.28, gain: 0.17, room: 0.14, release: 0.1 },
  pianoLead: { pan: 0.22, gain: 0.36, room: 0.18, release: 0.12 },
  strum: { pan: 0.3, gain: 0.15, room: 0.16, release: 0.08 },
  nylon: { pan: -0.2, gain: 0.45, room: 0.22, release: 0.12 },
  arp: { pan: 0.34, gain: 0.2, room: 0.22, release: 0.25 },
  clean: { pan: 0.18, gain: 0.46, room: 0.22, release: 0.12 },
  organPad: { pan: 0, gain: 0.075, room: 0.14 },
  organ: { pan: 0, gain: 0.2, room: 0.2 },
  hornPad: { pan: -0.3, gain: 0.075, room: 0.3 },
  flute: { pan: -0.16, gain: 0.22, room: 0.3 },
  horn: { pan: -0.2, gain: 0.23, room: 0.3 },
  snare: { pan: -0.12, gain: 0.42, room: 0.18 },
  slap: { pan: -0.05, gain: 0.14, room: 0.06 },
  clap: { pan: -0.34, gain: 0.27, room: 0.2 },
  palm: { pan: 0.4, gain: 0.16, room: 0.2 },
  cajon: { pan: 0.05, gain: 0.34, room: 0.08 },
  cajonTop: { pan: 0.1, gain: 0.17, room: 0.12 },
  shaker: { pan: -0.4, gain: 0.15, room: 0.1 },
  brush: { pan: -0.2, gain: 0.3, room: 0.16 },
} as const satisfies Record<string, Place>;
type PlaceName = keyof typeof PLACES;

interface Sounding {
  buffer: Samples;
  /** Position in the buffer, and where in the output the note starts and is let go. */
  start: number;
  off: number;
  rate: number;
  gain: number;
  place: Place;
  scoop: number;
  /** Swayed by the motor of the vibraphone or the tremolo of the electric piano. */
  sway: number;
  /** Goes through the rotating speaker. */
  turning: boolean;
}

/** Notes already computed. The least recently used go first when there are too many. */
class Shelf {
  private readonly kept = new Map<string, Samples>();
  private size = 0;

  constructor(private readonly limit = 14e6) {}

  get(key: string, make: () => Samples): Samples {
    const known = this.kept.get(key);
    const s = known ?? make();
    this.kept.delete(key);
    this.kept.set(key, s);
    if (!known) this.size += s.byteLength;
    for (const [old, data] of this.kept) {
      if (this.size <= this.limit || old === key) break;
      this.kept.delete(old);
      this.size -= data.byteLength;
    }
    return s;
  }
}

/** Reflections of a small room: four damped echoes a side that feed themselves, then smeared. */
class Room {
  private readonly combs: { line: Float32Array; at: number; low: number }[][];
  private readonly smear: { line: Float32Array; at: number }[][];

  constructor() {
    const comb = (ms: number) => ({ line: new Float32Array(Math.round(ms * 24)), at: 0, low: 0 });
    const pass = (ms: number) => ({ line: new Float32Array(Math.round(ms * 24)), at: 0 });
    this.combs = [[25.3, 29.9, 34.7, 38.9].map(comb), [26.7, 31.1, 35.9, 40.3].map(comb)];
    this.smear = [[8.3, 3.1].map(pass), [8.9, 2.7].map(pass)];
  }

  run(input: Samples, sides: readonly [Samples, Samples]): void {
    sides.forEach((out, side) => {
      for (let i = 0; i < input.length; i++) {
        let y = 0;
        for (const c of this.combs[side]!) {
          const v = c.line[c.at]!;
          c.low += (v - c.low) * 0.45;
          c.line[c.at] = input[i]! + c.low * 0.72;
          if (++c.at === c.line.length) c.at = 0;
          y += v;
        }
        for (const p of this.smear[side]!) {
          const v = p.line[p.at]!;
          const x = y * 0.35 + v * 0.6;
          p.line[p.at] = x;
          if (++p.at === p.line.length) p.at = 0;
          y = (v - 0.6 * x) * 1.6;
        }
        out[i]! += y;
      }
    });
  }
}

export class Band {
  private readonly shelf = new Shelf();
  private readonly room = new Room();
  private readonly rotor = new Rotor();
  private readonly rng: Rng;
  private readonly tune: Tune;
  private waiting: TimedNote[] = [];
  /** Phrases for the horns. */
  private readonly breaths: TimedNote[][] = [];
  private playing: Sounding[] = [];
  /** Output sample where the current performance began, and where the next one will. */
  private base = 0;
  private until = 0;
  private now = 0;
  private readonly tails = [silence(OVERLAP, R), silence(OVERLAP, R)];
  private readonly tone = [0, 1].map(() => ({
    low: new Biquad('high', R, 85),
    high: new Biquad('low', R, 6800, 0.65),
    horn: new Biquad('peak', R, 1500, 0.7, 1.5),
  }));

  constructor(
    private readonly record: RecordId,
    seed: number,
  ) {
    this.rng = createRng(seed);
    this.tune = TUNES[record];
  }

  /** Like `next`, but starts with the last moments of the stretch before, to blend them. */
  stretch(seconds: number): [Samples, Samples] {
    const sides = this.next(seconds);
    sides.forEach((side, k) => {
      const tail = this.tails[k]!;
      const out = new Float32Array(tail.length + side.length);
      out.set(tail);
      out.set(side, tail.length);
      this.tails[k] = side.slice(-tail.length);
      sides[k] = out;
    });
    return sides;
  }

  /** The next stretch of music, left and right. */
  next(seconds: number): [Samples, Samples] {
    const n = Math.round(seconds * R);
    const left = silence(seconds, R).subarray(0, n) as Samples;
    const right = silence(seconds, R).subarray(0, n) as Samples;
    const send = new Float32Array(n);
    const organ = new Float32Array(n);
    const end = this.now + n;
    while (this.until < end) this.begin();
    this.cue(end);
    this.playing = this.playing.filter((v) => this.mix(v, left, right, send, n, organ));
    if (this.tune.groove === 'soul') this.rotor.run(organ, [left, right]);
    this.room.run(send, [left, right]);
    [left, right].forEach((side, k) => this.colour(side, k));
    this.now = end;
    return [left, right];
  }

  private begin(): void {
    const { notes, seconds } = perform(this.record, compose(this.record, this.rng), this.rng);
    this.base = this.until;
    // Horns breathe in phrases, so theirs are taken together.
    const horns = notes.filter(
      (n) => n.lead === 'sax' || n.lead === 'trumpet' || n.lead === 'flute' || n.lead === 'horn',
    );
    this.waiting.push(...notes.filter((n) => !horns.includes(n)));
    this.waiting.forEach((n) => (n.time += this.base / R));
    for (let i = 0; i < horns.length;) {
      let j = i + 1;
      while (
        j < horns.length &&
        horns[j]!.lead === horns[i]!.lead &&
        horns[j]!.time - (horns[j - 1]!.time + horns[j - 1]!.seconds) < 0.09
      )
        j++;
      this.breaths.push(horns.slice(i, j).map((n) => ({ ...n, time: n.time + this.base / R })));
      i = j;
    }
    this.until = this.base + Math.round((seconds + PAUSE) * R);
  }

  /** Gets the notes ready that start before `end`. */
  private cue(end: number): void {
    while (this.waiting.length && this.waiting[0]!.time * R < end)
      this.start(this.waiting.shift()!);
    while (this.breaths.length && this.breaths[0]![0]!.time * R < end) {
      this.phrase(this.breaths.shift()!);
    }
  }

  private phrase(notes: readonly TimedNote[]): void {
    const kind = notes[0]!.lead as 'sax' | 'trumpet' | 'flute' | 'horn';
    const from = notes[0]!.time;
    const blown = notes.map((n, i): Blown => {
      const next = notes[i + 1];
      const seconds = next ? next.time - n.time : n.seconds * 0.94;
      return { at: n.time - from, seconds, pitch: n.pitch, gain: n.gain, scoop: n.scoop ?? 0 };
    });
    const buffer = kind === 'flute' ? flute(blown, this.rng) : blow(kind, blown, this.rng);
    this.sound(kind, buffer, { ...notes[0]!, gain: 1, seconds: Infinity, scoop: 0 }, 1);
  }

  private sound(name: PlaceName, buffer: Samples, n: TimedNote, rate: number): void {
    const place: Place = PLACES[name];
    const start = Math.round(n.time * R);
    this.playing.push({
      buffer,
      start,
      off: place.release ? start + n.seconds * R : Infinity,
      rate,
      gain: n.gain * place.gain,
      place,
      scoop: name === 'bass' || name === 'guitar' || name === 'clean' ? (n.scoop ?? 0) : 0,
      turning: name === 'organ' || name === 'organPad',
      sway: name === 'vibes' ? 0.22 : name === 'rhodes' || name === 'solo' ? 0.16 : 0,
    });
  }

  /** Computes every other pitch and three strengths; the rest is a small change of speed. */
  private note(kind: keyof typeof PITCHED, place: PlaceName, n: TimedNote): void {
    const make = PITCHED[kind];
    const zone = 2 * Math.round(n.pitch / 2);
    const force = Math.min(2, Math.floor(n.gain * 3.6 - 0.6));
    const level = Math.max(0, force);
    const buffer = this.shelf.get(`${kind} ${zone} ${level}`, () =>
      make(zone, [0.25, 0.5, 0.8][level]!, this.rng),
    );
    this.sound(place, buffer, n, 2 ** ((n.pitch - zone) / 12));
  }

  private start(n: TimedNote): void {
    const { rng, shelf } = this;
    const take = Math.floor(rng() * 3);
    if (n.voice === 'comp') {
      if (this.tune.comp === 'guitar') this.note('guitar', 'chop', n);
      else this.note(this.tune.comp!, this.tune.comp!, n);
    } else if (n.voice === 'lead') this.lead(n.lead!, n);
    else if (n.voice === 'bass') {
      if (n.beats < 0.3) {
        this.sound(
          'ghost',
          shelf.get(`ghost ${n.pitch}`, () => bassGhost(n.pitch, rng)),
          n,
          1,
        );
        return;
      }
      const hard = n.gain > 0.8 ? 0.75 : 0.5;
      const key = `bass ${n.pitch} ${hard} ${take % 2}`;
      this.sound(
        'bass',
        shelf.get(key, () => bassNote(n.pitch, hard, rng)),
        n,
        1,
      );
    } else if (n.voice === 'swish') {
      const key = `swish ${n.beats} ${take}`;
      const long = (n.beats * 60) / this.tune.bpm;
      this.sound(
        'swish',
        shelf.get(key, () => swish(long, rng)),
        n,
        1,
      );
    } else if (n.voice === 'piano') this.note('piano', 'boogie', n);
    else if (n.voice === 'strum') this.note('nylon', 'strum', n);
    else if (n.voice === 'arp') this.note('guitar', 'arp', n);
    else if (n.voice === 'organ') this.organ('organPad', n);
    else if (n.voice === 'horns') this.horns(n);
    else if (HAND.has(n.voice)) {
      const kind = n.voice as Percussion;
      this.sound(
        kind,
        shelf.get(`${kind} ${take}`, () => percussion(kind, rng)),
        n,
        between(rng, 0.98, 1.02),
      );
    } else {
      const kind = n.voice as Parameters<typeof drum>[0];
      this.sound(
        kind,
        shelf.get(`${kind} ${take}`, () => drum(kind, rng)),
        n,
        between(rng, 0.98, 1.02),
      );
    }
  }

  private lead(kind: LeadVoice, n: TimedNote): void {
    if (kind === 'keys') {
      if (this.tune.comp === 'felt') this.note('felt', 'touch', n);
      else this.note('rhodes', 'solo', n);
    } else if (kind === 'guitar') this.note('guitar', 'guitar', n);
    else if (kind === 'clean') this.note('guitar', 'clean', n);
    else if (kind === 'nylon') this.note('nylon', 'nylon', n);
    else if (kind === 'piano') this.note('piano', 'pianoLead', n);
    else if (kind === 'organ') this.organ('organ', n);
    else if (kind === 'twang') {
      this.note('twang', 'twang', n);
      // Slap-back: the tape gives the note back once, a moment later.
      this.note('twang', 'echo', { ...n, time: n.time + SLAP_BACK });
    } else this.note('vibes', 'vibes', n);
  }

  private organ(place: 'organ' | 'organPad', n: TimedNote): void {
    const held = Math.max(1, Math.round(n.seconds * 20)) / 20;
    const buffer = this.shelf.get(`organ ${n.pitch} ${held}`, () =>
      organNote(n.pitch, held, this.rng),
    );
    this.sound(place, buffer, n, 1);
  }

  private horns(n: TimedNote): void {
    const held = Math.max(1, Math.round(n.seconds * 10)) / 10;
    const note = { at: 0, seconds: held, pitch: n.pitch, gain: 0.7, scoop: 0 };
    const buffer = this.shelf.get(`horns ${n.pitch} ${held}`, () => blow('horn', [note], this.rng));
    this.sound('hornPad', buffer, n, 1);
  }

  /** Adds one note; false once it has died away. */
  private mix(
    v: Sounding,
    left: Samples,
    right: Samples,
    send: Float32Array,
    n: number,
    organ: Float32Array,
  ): boolean {
    const { buffer, place } = v;
    const from = Math.max(0, v.start - this.now);
    const l = v.gain * Math.cos(((place.pan + 1) * Math.PI) / 4) * Math.SQRT2;
    const r = v.gain * Math.sin(((place.pan + 1) * Math.PI) / 4) * Math.SQRT2;
    const fall = place.release ? Math.exp(-3 / (place.release * R)) : 1;
    const off = v.off - this.now;
    const slide = Math.round(0.07 * R);
    let level = off < from ? fall ** (from - off) : 1;
    for (let i = from; i < n; i++) {
      const age = this.now + i - v.start;
      // A slide from below: the string is a little long, then right.
      const late = v.scoop ? 0.0224 * v.scoop * slide * (1 - Math.exp(-age / (slide * 0.4))) : 0;
      const at = Math.max(0, age * v.rate - late);
      const k = Math.floor(at);
      if (k + 1 >= buffer.length || level < 0.0006) return false;
      if (i > off) level *= fall;
      const part = at - k;
      let x = (buffer[k]! + (buffer[k + 1]! - buffer[k]!) * part) * level;
      if (v.sway) x *= 1 + v.sway * Math.sin(((this.now + i) / R) * 2 * Math.PI * 4.3);
      if (v.turning) organ[i]! += x * v.gain;
      else {
        left[i]! += x * l;
        right[i]! += x * r;
      }
      send[i]! += x * v.gain * place.room;
    }
    return true;
  }

  /** The box itself: a warm amplifier and a big old speaker. */
  private colour(side: Samples, k: number): void {
    const { low, high, horn } = this.tone[k]!;
    low.run(side);
    horn.run(side);
    for (let i = 0; i < side.length; i++) {
      const x = side[i]! * 1.5;
      side[i] = Math.tanh(x + 0.06 * x * x) * 0.75 * this.tune.level;
    }
    high.run(side);
  }
}
