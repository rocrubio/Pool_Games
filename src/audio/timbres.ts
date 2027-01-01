import {
  between,
  Biquad,
  burst,
  finish,
  hertz,
  highpass,
  lowpass,
  peak,
  ring,
  silence,
  smooth,
  type Rng,
  type Samples,
} from './dsp';
import { BAND_RATE, string, type Blown } from './instruments';

/** The instruments the jazz band does not own: other guitars, keys, flute and hand percussion. */

const R = BAND_RATE;
const TAU = 2 * Math.PI;

/** Classical guitar: nylon strings, the flesh of the finger and a wooden box. */
export function nylonNote(pitch: number, force: number, rng: Rng): Samples {
  const s = string({
    hz: hertz(pitch),
    seconds: 1.9,
    spot: between(rng, 0.13, 0.19),
    touch: 1100 + 1900 * force,
    loss: 2600 + 1800 * force,
    t60: 2.8 - 0.035 * (pitch - 52),
  });
  for (let i = 0; i < 30; i++) s[i]! *= i / 30;
  highpass(s, R, 75);
  peak(s, R, 105, 2, 4);
  peak(s, R, 215, 2, 3);
  peak(s, R, 430, 1.5, 2);
  lowpass(s, R, 3000 + 1800 * force);
  finish(s, R, 1, 0.05);
  burst(s, R, rng, 0, 0.08 + 0.12 * force, 0.0006, 0.014, 700, 3200);
  return finish(s, R, 1, 0.05);
}

/** Solid-body guitar at the bridge pickup, through a small valve amplifier. */
export function twangNote(pitch: number, force: number, rng: Rng): Samples {
  const hz = hertz(pitch);
  const s = string({
    hz,
    seconds: 1.6,
    spot: between(rng, 0.08, 0.11),
    touch: 3400 + 2800 * force,
    loss: 7000 + 2000 * force,
    t60: 2.8 - 0.035 * (pitch - 52),
  });
  for (let i = 0; i < 20; i++) s[i]! *= i / 20;
  const gap = Math.round((R / hz) * 0.12);
  for (let i = s.length - 1; i >= gap; i--) s[i]! -= 0.55 * s[i - gap]!;
  finish(s, R, 1, 0.05);
  // The valve rounds off the tops.
  for (let i = 0; i < s.length; i++) s[i] = Math.tanh(1.8 * s[i]!);
  highpass(s, R, 120);
  peak(s, R, 1900, 1.2, 5);
  peak(s, R, 3200, 2, 3);
  lowpass(s, R, 5200);
  burst(s, R, rng, 0, 0.16, 0.0004, 0.01, 1500, 5000);
  return finish(s, R, 1, 0.05);
}

/** A bar-room upright: bright hammers and two strings that do not quite agree. */
export function pianoNote(pitch: number, force: number, rng: Rng): Samples {
  const hz = hertz(pitch);
  const s = silence(2.2 - 0.015 * (pitch - 48), R);
  const long = 4.5 - 0.055 * (pitch - 48);
  const dull = 4 + 5 * force;
  for (let n = 1; n <= 16; n++) {
    const f = n * hz * Math.sqrt(1 + 0.0003 * n * n);
    if (f > 7500) break;
    const level = (Math.abs(Math.sin((Math.PI * n) / 8.3)) * Math.exp(-(n - 1) / dull)) / n ** 0.4;
    const t60 = long / (1 + 0.28 * (n - 1));
    const apart = between(rng, 0.001, 0.0016);
    ring(s, R, 0, f * (1 + apart), level * 0.5, t60 * 0.5);
    ring(s, R, 0, f * (1 - apart), level * 0.45, t60, 0.4);
  }
  for (let i = 0; i < 40; i++) s[i]! *= smooth(0, 40, i);
  finish(s, R, 1, 0.08);
  burst(s, R, rng, 0, 0.12 + 0.1 * force, 0.0006, 0.018, 900, 4200);
  return finish(s, R, 1, 0.08);
}

/** Drawbars as whole and half multiples of the key, and how far each is pulled. */
const DRAWBARS = [
  [0.5, 0.5],
  [1, 1],
  [1.5, 0.3],
  [2, 0.45],
  [3, 0.2],
  [4, 0.16],
] as const;

/** A key of the drawbar organ held for `seconds`: it neither grows nor dies until let go. */
export function organNote(pitch: number, seconds: number, rng: Rng): Samples {
  const hz = hertz(pitch);
  const release = 0.07;
  const s = silence(seconds + release, R);
  for (const [ratio, level] of DRAWBARS) {
    // A mode that takes forever to die is a steady tone.
    ring(s, R, 0, hz * ratio, level / 2.61, 1e6, -Math.PI / 2);
  }
  for (let i = 0; i < s.length; i++) {
    const t = i / R;
    s[i]! *= smooth(0, 0.014, t) * (1 - smooth(seconds, seconds + release, t));
  }
  // The click of the key contacts.
  burst(s, R, rng, 0, 0.05, 0.0005, 0.008, 900, 3500);
  s[s.length - 1] = 0;
  return s;
}

/**
 * The rotating speaker, slow: each ear hears the horn come near and go away, a little higher
 * and louder, then lower and softer. It keeps turning from one stretch of music to the next.
 */
export class Rotor {
  private readonly line = new Float32Array(256);
  private at = 0;
  private turn = 0;

  run(input: Samples, sides: readonly [Samples, Samples]): void {
    const size = this.line.length;
    const step = (TAU * 0.85) / R;
    for (let i = 0; i < input.length; i++) {
      this.line[this.at] = input[i]!;
      this.turn = (this.turn + step) % TAU;
      for (let side = 0; side < 2; side++) {
        const angle = this.turn + side * Math.PI * 0.6;
        const back = 60 + 16 * Math.sin(angle);
        const from = (this.at - back + size) % size;
        const k = Math.floor(from);
        const a = this.line[k]!;
        const y = a + (this.line[(k + 1) % size]! - a) * (from - k);
        sides[side]![i]! += y * (1 + 0.22 * Math.cos(angle));
      }
      this.at = (this.at + 1) % size;
    }
  }
}

/** Flute: nearly a pure tone, with the air across the mouthpiece and a late vibrato. */
export function flute(notes: readonly Blown[], rng: Rng): Samples {
  const end = notes.at(-1)!.at + notes.at(-1)!.seconds;
  const s = silence(end + 0.25, R);
  const air = new Biquad('band', R, 2600, 0.8);
  const glide = 1 - Math.exp(-1 / (0.008 * R));
  const rate = between(rng, 4.9, 5.4);
  let k = -1;
  let pitch = notes[0]!.pitch;
  let force = 0;
  let phase = 0;
  let since = 0;
  for (let i = 0; i < s.length; i++) {
    const t = i / R;
    while (k + 1 < notes.length && t >= notes[k + 1]!.at) {
      k++;
      since = 0;
    }
    const n = notes[Math.max(0, k)]!;
    since += 1 / R;
    const tongue = k > 0 ? 1 - 0.5 * Math.exp(-(((since - 0.004) / 0.012) ** 2)) : 1;
    const goal = t < n.at + n.seconds ? n.gain * tongue : 0;
    force += (goal - force) / ((goal > force ? 0.045 : 0.06) * R * 0.5);
    pitch += (n.pitch - pitch) * glide;
    const shake = 0.17 * smooth(0.2, 0.6, since) * Math.sin(TAU * rate * since);
    phase = (phase + (TAU * hertz(pitch + shake)) / R) % TAU;
    const tone = Math.sin(phase) + 0.22 * Math.sin(2 * phase) + 0.07 * Math.sin(3 * phase);
    const breath = air.step(rng() * 2 - 1) * (0.12 + 0.25 * Math.exp(-since * 30));
    s[i] = (tone * 0.62 + breath) * force;
  }
  return highpass(s, R, 200);
}

export type Percussion =
  'snare' | 'slap' | 'clap' | 'palm' | 'cajon' | 'cajonTop' | 'shaker' | 'brush';

export function percussion(kind: Percussion, rng: Rng): Samples {
  const tune = between(rng, 0.97, 1.03);
  if (kind === 'clap' || kind === 'palm') {
    // Several people, none of them quite together.
    const s = silence(0.16, R);
    const open = kind === 'clap';
    for (let hand = 0; hand < (open ? 5 : 3); hand++) {
      const at = hand ? 0.013 * rng() : 0;
      const centre = (open ? 1150 : 700) * between(rng, 0.8, 1.25);
      burst(s, R, rng, at, 0.5, 0.0005, open ? 0.05 : 0.035, centre * 0.7, centre * 2.1);
      ring(s, R, at, centre * tune, 0.12, 0.022);
    }
    return finish(s, R);
  }
  if (kind === 'cajon') {
    const s = silence(0.4, R);
    for (let i = 0, p = 0; i < s.length; i++) {
      const t = i / R;
      p += (TAU * (72 + 45 * Math.exp(-t * 60)) * tune) / R;
      s[i] = Math.sin(p) * Math.exp(-t * 17) * Math.min(1, t * 700);
    }
    ring(s, R, 0, 196 * tune, 0.3, 0.12);
    burst(s, R, rng, 0, 0.35, 0.001, 0.035, 150, 2200);
    return finish(s, R);
  }
  if (kind === 'cajonTop') {
    const s = silence(0.16, R);
    ring(s, R, 0, 340 * tune, 0.4, 0.07);
    ring(s, R, 0, 760 * tune, 0.2, 0.04);
    burst(s, R, rng, 0, 0.8, 0.0004, 0.06, 1400, 6500);
    return finish(s, R);
  }
  if (kind === 'shaker') {
    const s = silence(0.12, R);
    burst(s, R, rng, 0, 0.8, 0.018, 0.06, 4200, 9500);
    return finish(s, R);
  }
  if (kind === 'brush') {
    const s = silence(0.32, R);
    burst(s, R, rng, 0, 0.8, 0.009, 0.22, 800, 5200);
    ring(s, R, 0, 190 * tune, 0.16, 0.12);
    return finish(s, R);
  }
  if (kind === 'slap') {
    // The string pulled and let fly against the neck.
    const s = silence(0.09, R);
    burst(s, R, rng, 0, 0.8, 0.0004, 0.028, 1100, 5200);
    ring(s, R, 0, 260 * tune, 0.3, 0.03);
    return finish(s, R);
  }
  const s = silence(0.3, R);
  burst(s, R, rng, 0, 0.8, 0.0008, 0.16, 900, 7000);
  ring(s, R, 0, 182 * tune, 0.5, 0.12);
  ring(s, R, 0, 330 * tune, 0.3, 0.08);
  return finish(s, R);
}
