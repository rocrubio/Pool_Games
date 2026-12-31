import {
  add,
  between,
  Biquad,
  burst,
  finish,
  highpass,
  hertz,
  lowpass,
  pick,
  ring,
  seamless,
  silence,
  smooth,
  type Rng,
  type Samples,
} from './dsp';
import { FormantFilter, VOWELS, type Vowel } from './samples';

/** The room itself. The loops have lengths that hardly ever line up, so nothing repeats. */

export interface Loop {
  name: Bed;
  rate: number;
  data: Samples;
}
export type Bed = 'rainLeft' | 'rainRight' | 'talkNear' | 'talkFar' | 'hum';

const WET = 24_000;
/** Talk from across the room and the hum of a fridge have no treble. */
const DULL = 12_000;

/** Rain on glass: a soft wash far off and hundreds of separate drops near by. */
function rain(seconds: number, rng: Rng): Samples {
  const blend = 1;
  const wash = silence(seconds + blend, WET);
  let sway = 0;
  for (let i = 0; i < wash.length; i++) {
    sway += (rng() * 2 - 1 - sway) * 0.00004;
    wash[i] = (rng() * 2 - 1) * (0.5 + 22 * Math.abs(sway));
  }
  highpass(wash, WET, 260, 0.5);
  lowpass(wash, WET, 1500, 0.5);
  finish(wash, WET, 0.075, 0);
  for (let at = 0; at < seconds + blend; at += -Math.log(1 - rng()) / 110) {
    // Many small drops, few big ones.
    const size = rng() ** 5;
    const hz = between(rng, 1300, 4600) * (1 - 0.6 * size);
    ring(wash, WET, at, hz, 0.012 + 0.16 * size, 0.012 + 0.03 * size);
    if (size > 0.2) burst(wash, WET, rng, at, 0.3 * size, 0.0004, 0.014, 500, 3600);
  }
  // Water collects on the ledge outside and falls in slow heavy drops.
  for (let at = 1; at < seconds; at += between(rng, 0.7, 3.2)) {
    const hz = between(rng, 620, 1150);
    ring(wash, WET, at, hz, 0.07, 0.05);
    ring(wash, WET, at + 0.012, hz * 1.5, 0.045, 0.045);
    ring(wash, WET, at, 210, 0.07, 0.06);
  }
  return seamless(wash, WET, blend);
}

const SOUNDS = Object.keys(VOWELS) as Vowel[];

/**
 * One person talking on the far side of the room: a real voice (pulses through a moving
 * mouth) with sentences, stresses and pauses, but no words.
 */
function talker(out: Samples, rng: Rng, low: number, gain: number, busy: number): void {
  const size = low > 50 ? 1.15 : 1;
  const mouth = [7, 9, 11].map((q) => new FormantFilter(q, DULL));
  const shape = [600, 1200, 2400];
  const levels = [1, 0.6, 0.2];
  let at = between(rng, 0, 3);
  while (at < out.length / DULL - 0.3) {
    const syllables = 3 + Math.floor(rng() * 11);
    const loud = gain * between(rng, 0.55, 1);
    const key = low + between(rng, -1, 3);
    let phase = 0;
    let level = 0;
    let before = 0;
    let shake = 0;
    for (let s = 0; s < syllables; s++) {
      const long = s === syllables - 1 ? 1.7 : 1;
      const n = Math.round(between(rng, 0.1, 0.21) * long * DULL);
      const stress = rng() < 0.35 ? 1 : 0.5;
      const target = VOWELS[pick(rng, SOUNDS)];
      const turn = between(rng, -2.2, 1.6);
      const lift = stress === 1 ? between(rng, 1.5, 4.5) : 0;
      const from = Math.round(at * DULL);
      for (let i = 0; i < n && from + i < out.length; i++) {
        const t = i / n;
        if (i % 60 === 0) {
          for (let f = 0; f < 3; f++) {
            shape[f]! += (target[f]! * size - shape[f]!) * 0.13;
            mouth[f]!.aim(shape[f]!);
          }
        }
        shake += (rng() * 2 - 1 - shake) * 0.004;
        const tune = key + turn * (t - 0.5) + lift * Math.sin(Math.PI * t) + 6 * shake;
        phase = (phase + hertz(tune - (4.5 * (s + t)) / syllables) / DULL) % 1;
        // The mouth closes a little between syllables.
        const goal = loud * stress * Math.sin(Math.PI * t) ** 0.6;
        level += (goal - level) * 0.006;
        const push = phase < 0.55 ? Math.sin((Math.PI * phase) / 0.55) ** 2 - 0.27 : -0.27;
        // Lips send out changes of pressure, which favours the upper harmonics.
        const x = (push * level - before) * 3;
        before = push * level;
        let y = 0;
        for (let f = 0; f < 3; f++) y += mouth[f]!.step(x) * levels[f]!;
        out[from + i]! += y;
      }
      // A consonant shuts the voice off for a moment.
      at += n / DULL + (rng() < 0.45 ? between(rng, 0.03, 0.08) : 0);
    }
    // Now and then someone laughs, low in the chest.
    if (rng() < 0.08) {
      for (let k = 0; k < 5; k++) at += laugh(out, rng, at, loud * (1 - 0.14 * k), key + 4 - k);
    }
    at += rng() < 0.4 ? between(rng, 0.25, 0.7) : between(rng, 1.2, 4.5) / busy;
  }
}

function laugh(out: Samples, rng: Rng, at: number, gain: number, pitch: number): number {
  const long = between(rng, 0.1, 0.13);
  for (let h = 2; h < 9; h++) {
    const near = Math.exp(-(((h * hertz(pitch) - 640) / 330) ** 2));
    const part = silence(long * 1.2, DULL);
    ring(part, DULL, 0, h * hertz(pitch), gain * 0.11 * near, 0.5);
    for (let i = 0; i < part.length; i++) part[i]! *= Math.sin((Math.PI * i) / part.length);
    add(out, part, Math.round(at * DULL));
  }
  return long + 0.06;
}

function talk(seconds: number, rng: Rng, voices: readonly (readonly [number, number])[]): Samples {
  const blend = 1.5;
  const out = silence(seconds + blend, DULL);
  for (const [low, gain] of voices) talker(out, rng, low, gain, 1.2);
  highpass(out, DULL, 170);
  // Distance and soft furniture take the consonants away.
  new Biquad('low', DULL, 1250, 0.6).run(out);
  return finish(seamless(out, DULL, blend), DULL, 1, 0);
}

/** The compressor of the bar fridge. Every partial fits the loop a whole number of times. */
function hum(rng: Rng): Samples {
  const seconds = 21;
  const out = silence(seconds, DULL);
  const parts = [
    [50, 0.22],
    [100, 1],
    [150, 0.3],
    [200, 0.42],
    [300, 0.22],
    [400, 0.1],
    [100 + 2 / seconds, 0.4],
    [200 + 5 / seconds, 0.2],
  ] as const;
  for (const [hz, gain] of parts) {
    const shift = rng() * 6;
    for (let i = 0; i < out.length; i++) {
      out[i]! += gain * Math.sin((2 * Math.PI * hz * i) / DULL + shift);
    }
  }
  return finish(out, DULL, 1, 0);
}

export function loop(name: Bed, rng: Rng): Loop {
  switch (name) {
    case 'rainLeft':
      return { name, rate: WET, data: rain(23, rng) };
    case 'rainRight':
      return { name, rate: WET, data: rain(29, rng) };
    case 'talkNear':
      return {
        name,
        rate: DULL,
        data: talk(31, rng, [
          [46, 1],
          [55, 0.75],
        ]),
      };
    case 'talkFar':
      return {
        name,
        rate: DULL,
        data: talk(37, rng, [
          [43, 0.8],
          [57, 0.6],
          [49, 0.7],
        ]),
      };
    case 'hum':
      return { name, rate: DULL, data: hum(rng) };
  }
}

export const BEDS: readonly Bed[] = ['rainLeft', 'rainRight', 'talkNear', 'talkFar', 'hum'];

/** How a small full room answers a short sound: a few early walls, then a dark dense tail. */
export function impulse(rate: number, rng: Rng): [Samples, Samples] {
  const side = (): Samples => {
    const s = silence(0.8, rate);
    const low = 1 - Math.exp((-2 * Math.PI * 3400) / rate);
    let y = 0;
    for (let i = 0; i < s.length; i++) {
      const t = i / rate;
      // Treble dies sooner than the rest.
      y += (rng() * 2 - 1 - y) * low * Math.exp(-t * 2.6);
      s[i] = y * 0.34 * smooth(0.004, 0.03, t) * 10 ** ((-3 * t) / 0.78);
    }
    for (let k = 0; k < 9; k++) {
      const t = between(rng, 0.0045, 0.042);
      const i = Math.round(t * rate);
      const level = (0.5 * (rng() < 0.5 ? -1 : 1)) / (1 + t * 60);
      s[i]! += level * 0.5;
      s[i + 1]! += level * 0.35;
      s[i + 2]! += level * 0.15;
    }
    highpass(s, rate, 130);
    lowpass(s, rate, 4600);
    let energy = 0;
    for (const v of s) energy += v * v;
    const scale = 1 / Math.sqrt(energy);
    for (let i = 0; i < s.length; i++) s[i]! *= scale;
    return s;
  };
  return [side(), side()];
}
