import {
  add,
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

/** The band: every note is computed from a small model of how its instrument vibrates. */

/** Plenty for a jukebox, which has nothing to say above 7 kHz. */
export const BAND_RATE = 24_000;
/** Seconds shared by neighbouring stretches of music; a whole number of samples. */
export const OVERLAP = 0.02;
const R = BAND_RATE;
const TAU = 2 * Math.PI;

interface Pluck {
  hz: number;
  seconds: number;
  /** Where the finger pulls, as a fraction of the string. */
  spot: number;
  /** Softness of the finger or pick, Hz. */
  touch: number;
  /** How fast overtones die, Hz: lower is duller. */
  loss: number;
  t60: number;
}

/** A plucked string: its first shape runs round and round and loses overtones on the way. */
export function string(p: Pluck): Samples {
  const w = (TAU * p.hz) / R;
  const k = Math.exp((-TAU * p.loss) / R);
  // The loss filter delays the wave too, so the string has to be that much shorter.
  const lag = Math.atan2(k * Math.sin(w), 1 - k * Math.cos(w)) / w;
  const whole = R / p.hz - lag;
  const n = Math.floor(whole - 0.3);
  const rest = whole - n;
  const c = (1 - rest) / (1 + rest);
  const line = new Float32Array(n);
  for (let i = 0; i < n; i++) line[i] = i < p.spot * n ? 1 / p.spot : -1 / (1 - p.spot);
  // Twice through, so that the filter meets its own end.
  const soft = new Biquad('low', R, p.touch, 0.6);
  soft.run(line.slice());
  soft.run(line);
  const mean = line.reduce((s, v) => s + v, 0) / n;
  for (let i = 0; i < n; i++) line[i]! -= mean;
  const out = silence(p.seconds, R);
  const g = 10 ** (-3 / (p.t60 * p.hz));
  let low = 0;
  let x1 = 0;
  let y1 = 0;
  for (let i = 0, at = 0; i < out.length; i++) {
    const x = line[at]!;
    out[i] = x;
    low = (1 - k) * x + k * low;
    const y = c * (low - y1) + x1;
    x1 = low;
    y1 = y;
    line[at] = y * g;
    if (++at === n) at = 0;
  }
  return out;
}

/** Double bass, plucked with the side of the finger. */
export function bassNote(pitch: number, force: number, rng: Rng): Samples {
  const hz = hertz(pitch);
  const s = string({
    hz,
    seconds: 1.9,
    spot: between(rng, 0.17, 0.24),
    touch: 420 + 900 * force,
    loss: 1500 + 1500 * force,
    t60: 3.4 - 0.05 * (pitch - 28),
  });
  // The wave needs a moment to fill the body.
  for (let i = 0; i < 90; i++) s[i]! *= i / 90;
  highpass(s, R, 48);
  peak(s, R, 98, 2.2, 5);
  peak(s, R, 182, 2.5, 5);
  peak(s, R, 330, 2, 4);
  peak(s, R, 720, 1.6, 5);
  lowpass(s, R, 2600);
  finish(s, R, 1, 0.05);
  burst(s, R, rng, 0, 0.5 * force, 0.002, 0.05, 60, 260);
  burst(s, R, rng, 0, 0.14 * force, 0.001, 0.025, 700, 2600);
  return finish(s, R, 1, 0.05);
}

/** A string stopped before it can sound. */
export function bassGhost(pitch: number, rng: Rng): Samples {
  const s = silence(0.16, R);
  ring(s, R, 0, hertz(pitch), 0.8, 0.09);
  ring(s, R, 0, 182, 0.4, 0.06);
  burst(s, R, rng, 0, 0.7, 0.001, 0.04, 120, 900);
  return finish(s, R);
}

/** Hollow-body guitar, round strings, neck pickup, tone rolled off. */
export function guitarNote(pitch: number, force: number, rng: Rng): Samples {
  const hz = hertz(pitch);
  const s = string({
    hz,
    seconds: 1.8,
    spot: between(rng, 0.2, 0.26),
    touch: 1900 + 2600 * force,
    loss: 5600 + 2400 * force,
    t60: 3.2 - 0.045 * (pitch - 50),
  });
  for (let i = 0; i < 30; i++) s[i]! *= i / 30;
  // The pickup sits a quarter along the string and hears itself cancelled there.
  const gap = Math.round((R / hz) * 0.24);
  for (let i = s.length - 1; i >= gap; i--) s[i]! -= 0.7 * s[i - gap]!;
  highpass(s, R, 95);
  peak(s, R, 210, 1.5, 3);
  peak(s, R, 520, 1.4, 2);
  lowpass(s, R, 2900 + 1000 * force, 0.8);
  finish(s, R, 1, 0.05);
  burst(s, R, rng, 0, 0.1 + 0.1 * force, 0.0004, 0.012, 900, 3600);
  return finish(s, R, 1, 0.05);
}

/**
 * Electric piano: a steel rod swings past a magnet. The magnet turns a pure swing into a
 * reedy tone when it is wide, which is why hard notes bark and soft ones are bells.
 */
export function rhodesNote(pitch: number, force: number, rng: Rng): Samples {
  const hz = hertz(pitch);
  const s = silence(2.9 - 0.012 * (pitch - 48), R);
  const swing = silence(s.length / R, R);
  const t60 = 6.5 - 0.075 * (pitch - 48);
  const wide = 0.16 + 0.62 * force ** 1.4;
  ring(swing, R, 0, hz, wide * 0.8, t60);
  ring(swing, R, 0, hz, wide * 0.2, t60 * 0.25);
  const ping = (0.02 + 0.065 * force) * between(rng, 0.85, 1.15);
  ring(swing, R, 0, hz * (6.27 + 0.012 * (pitch - 60)), ping, 0.42);
  if (hz * 17.5 < 9000) ring(swing, R, 0, hz * 17.5, ping * 0.22, 0.12);
  const off = 0.3 + between(rng, -0.02, 0.02);
  let last = 1 / (1 + (off / 0.46) ** 2);
  for (let i = 0; i < s.length; i++) {
    const x = (swing[i]! + off) / 0.46;
    const flux = 1 / (1 + x * x);
    s[i] = flux - last;
    last = flux;
  }
  highpass(s, R, 70);
  peak(s, R, 190, 1, 2);
  lowpass(s, R, 3600 + 2600 * force);
  finish(s, R, 1, 0.08);
  for (let i = 0; i < 36; i++) s[i]! *= i / 36;
  burst(s, R, rng, 0, 0.09, 0.001, 0.022, 160, 1100);
  return finish(s, R, 1, 0.08);
}

/** Upright piano with the felt down: soft hammers, few overtones, the action is audible. */
export function feltNote(pitch: number, force: number, rng: Rng): Samples {
  const hz = hertz(pitch);
  const s = silence(3.2 - 0.02 * (pitch - 48), R);
  const stiff = 0.00022 * 2 ** ((pitch - 48) / 9);
  const long = 7 - 0.085 * (pitch - 48);
  const dull = 3.2 + 4.5 * force;
  for (let n = 1; n <= 14; n++) {
    const f = n * hz * Math.sqrt(1 + stiff * n * n);
    if (f > 6500) break;
    // The hammer strikes an eighth along the string.
    const level = (Math.abs(Math.sin((Math.PI * n) / 8.2)) * Math.exp(-(n - 1) / dull)) / n ** 0.5;
    const t60 = long / (1 + 0.32 * (n - 1));
    const apart = between(rng, 0.0003, 0.0007);
    ring(s, R, 0, f * (1 + apart), level * 0.55, t60 * 0.36);
    ring(s, R, 0, f * (1 - apart), level * 0.4, t60, 0.3);
  }
  for (let i = 0; i < 110; i++) s[i]! *= smooth(0, 110, i);
  finish(s, R, 1, 0.1);
  const board = silence(0.15, R);
  ring(board, R, 0, 88, 0.16, 0.13);
  ring(board, R, 0, 141, 0.12, 0.1);
  burst(board, R, rng, 0, 0.16, 0.002, 0.035, 120, 1500);
  add(s, board);
  peak(s, R, 240, 1.2, 2);
  return finish(s, R, 1, 0.1);
}

/** Aluminium bars over tubes, soft yarn mallets. */
export function vibesNote(pitch: number, force: number, rng: Rng): Samples {
  const hz = hertz(pitch);
  const s = silence(3, R);
  ring(s, R, 0, hz, 1, 4.6 - 0.05 * (pitch - 60));
  ring(s, R, 0, hz * 1.0015, 0.25, 2.4);
  ring(s, R, 0, hz * 3.98, 0.14 + 0.28 * force, 0.75);
  if (hz * 10.1 < 10_000) ring(s, R, 0, hz * 10.1, 0.02 + 0.09 * force, 0.11);
  for (let i = 0; i < 40; i++) s[i]! *= i / 40;
  burst(s, R, rng, 0, 0.12 + 0.12 * force, 0.0008, 0.014, 250, 1800 + 1800 * force);
  return finish(s, R, 1, 0.2);
}

// --- wind ---------------------------------------------------------------------------------------

export interface Blown {
  /** Seconds from the start of the phrase. */
  at: number;
  seconds: number;
  pitch: number;
  gain: number;
  scoop: number;
}

interface Horn {
  /** Brightness as a multiple of the pitch: at rest and per unit of force. */
  open: readonly [number, number];
  low: number;
  /** Hz, sharpness, dB. */
  body: readonly (readonly [number, number, number])[];
  breath: number;
  vibrato: number;
  attack: number;
}

const HORNS: Record<'sax' | 'trumpet' | 'horn', Horn> = {
  sax: {
    open: [1.6, 5.2],
    low: 150,
    body: [
      [430, 1.6, 4],
      [980, 2.4, 6],
      [1500, 3, -5],
      [2350, 2.6, 6],
    ],
    breath: 0.16,
    vibrato: 0.2,
    attack: 0.034,
  },
  trumpet: {
    open: [2.4, 8],
    low: 620,
    body: [
      [900, 3, -5],
      [1650, 2.2, 10],
      [2900, 2.4, 6],
    ],
    breath: 0.07,
    vibrato: 0.13,
    attack: 0.022,
  },
  // Soft and round, for the chords behind a ballad.
  horn: {
    open: [1.3, 2.8],
    low: 120,
    body: [
      [450, 1.4, 5],
      [1250, 2, -2],
      [2100, 2.5, -4],
    ],
    breath: 0.04,
    vibrato: 0.09,
    attack: 0.07,
  },
};

/** Rounds off the jump of a sawtooth so that it does not fold back as false tones. */
function corner(phase: number, step: number): number {
  if (phase < step) {
    const t = phase / step;
    return t + t - t * t - 1;
  }
  if (phase > 1 - step) {
    const t = (phase - 1) / step;
    return t * t + t + t + 1;
  }
  return 0;
}

/** A whole phrase in one breath: the pitch glides, the tone opens with the pressure. */
export function blow(kind: 'sax' | 'trumpet' | 'horn', notes: readonly Blown[], rng: Rng): Samples {
  const horn = HORNS[kind];
  const end = notes.at(-1)!.at + notes.at(-1)!.seconds;
  const s = silence(end + 0.25, R);
  const tone = new Biquad('low', R, 800, 0.8);
  const air = new Biquad('band', R, kind === 'sax' ? 2300 : 3100, 0.7);
  const glide = 1 - Math.exp(-1 / (0.011 * R));
  const rate = between(rng, 4.8, 5.4);
  let k = -1;
  let pitch = notes[0]!.pitch - 0.7;
  let force = 0;
  let drift = 0;
  let phase = 0;
  let since = 0;
  for (let i = 0; i < s.length; i++) {
    const t = i / R;
    while (k + 1 < notes.length && t >= notes[k + 1]!.at) {
      k++;
      since = 0;
      pitch -= notes[k]!.scoop * 0.9;
    }
    const n = notes[Math.max(0, k)]!;
    since += 1 / R;
    const held = t < n.at + n.seconds;
    // A touch of the tongue, an accent that falls back, and a swell inside the long notes.
    const tongue = k > 0 ? 1 - 0.45 * Math.exp(-(((since - 0.004) / 0.012) ** 2)) : 1;
    const long = n.seconds > 0.6 ? 1 : 0;
    const bloom = Math.sin(Math.PI * Math.min(1, since / n.seconds)) ** 2;
    const swell = 1.05 - 0.45 * smooth(0.03, 0.3, since) + long * 0.3 * bloom;
    const goal = held ? n.gain * tongue * swell : 0;
    force += (goal - force) / ((goal > force ? horn.attack : 0.045) * R * 0.5);
    drift += (rng() * 2 - 1 - drift) * 0.0008;
    pitch += (n.pitch - pitch) * glide * (n.scoop && since < 0.09 ? 0.32 : 1);
    const shake = horn.vibrato * smooth(0.28, 0.75, since) * Math.sin(TAU * rate * since);
    const step = hertz(pitch + shake + 1.5 * drift) / R;
    phase += step;
    if (phase >= 1) phase -= 1;
    if (i % 24 === 0) tone.tune(step * R * (horn.open[0] + horn.open[1] * force) + 250, 0.8);
    const saw = 2 * phase - 1 - corner(phase, step);
    const puff = air.step(rng() * 2 - 1) * horn.breath * (0.35 + 0.9 * (1 - phase) ** 2);
    s[i] = (tone.step(saw) + puff * 2.2) * force;
  }
  highpass(s, R, horn.low, 0.6);
  for (const [hz, q, db] of horn.body) peak(s, R, hz, q, db);
  return lowpass(s, R, kind === 'sax' ? 4800 : 6500);
}

// --- drums --------------------------------------------------------------------------------------

/** Wire bristles drawn in a circle over the snare head. */
export function swish(seconds: number, rng: Rng): Samples {
  const s = silence(seconds * 1.15, R);
  let grain = 0;
  for (let i = 0; i < s.length; i++) {
    const t = i / s.length;
    grain += ((rng() * 2 - 1) * 0.5 - grain) * 0.03;
    const arc = smooth(0, 0.4, t) * (1 - smooth(0.42, 1, t));
    s[i] = (rng() * 2 - 1) * (0.7 + 3 * Math.abs(grain)) * (0.16 + arc) * smooth(0, 0.1, t);
  }
  highpass(s, R, 900);
  lowpass(s, R, 6200);
  peak(s, R, 2600, 0.8, 4);
  return finish(s, R, 1, 0.08);
}

export function drum(kind: 'tap' | 'kick' | 'rim' | 'ride' | 'hat' | 'crash', rng: Rng): Samples {
  const tune = between(rng, 0.98, 1.02);
  if (kind === 'kick') {
    const s = silence(0.45, R);
    for (let i = 0, p = 0; i < s.length; i++) {
      const t = i / R;
      p += (TAU * (56 + 30 * Math.exp(-t * 45))) / R;
      s[i] = Math.sin(p) * Math.exp(-t * 15) * Math.min(1, t * 500);
    }
    ring(s, R, 0, 118 * tune, 0.3, 0.14);
    burst(s, R, rng, 0, 0.35, 0.002, 0.03, 120, 900);
    return finish(s, R);
  }
  if (kind === 'rim') {
    const s = silence(0.14, R);
    const modes = [
      [395, 0.4, 0.06],
      [880, 0.7, 0.045],
      [1640, 0.8, 0.032],
      [2450, 0.45, 0.022],
      [3900, 0.2, 0.012],
    ] as const;
    for (const [hz, g, t60] of modes) ring(s, R, 0, hz * tune, g, t60);
    burst(s, R, rng, 0, 0.3, 0.0004, 0.05, 1200, 5000);
    return finish(s, R);
  }
  if (kind === 'tap') {
    const s = silence(0.24, R);
    // The wires do not land at once.
    for (let k = 0; k < 5; k++) burst(s, R, rng, 0.0035 * k * rng(), 0.4, 0.001, 0.085, 700, 6800);
    burst(s, R, rng, 0, 0.35, 0.002, 0.15, 1800, 6000);
    ring(s, R, 0, 186 * tune, 0.24, 0.1);
    ring(s, R, 0, 312 * tune, 0.14, 0.07);
    return finish(s, R);
  }
  if (kind === 'hat') {
    const s = silence(0.12, R);
    for (let k = 0; k < 14; k++) ring(s, R, 0, between(rng, 2600, 9500), 0.12, 0.05, k);
    burst(s, R, rng, 0, 0.8, 0.002, 0.045, 3200, 9500);
    ring(s, R, 0, 330, 0.12, 0.03);
    return finish(s, R);
  }
  const wash = kind === 'crash';
  const s = silence(wash ? 4 : 1.7, R);
  // A cymbal is a crowd of unrelated tones; the low ones last.
  for (let k = 0; k < 58; k++) {
    const hz = 330 * 2 ** (4.8 * ((k + rng()) / 58));
    const level = (wash ? 1 : hz > 2600 && hz < 5200 ? 1.5 : 0.55) * between(rng, 0.3, 1);
    ring(s, R, 0, hz, level * 0.1, (wash ? 5.5 : 2.6) / (1 + hz / 2600), rng() * TAU);
  }
  const noise = silence(s.length / R, R);
  burst(noise, R, rng, 0, wash ? 0.7 : 0.28, wash ? 0.05 : 0.004, wash ? 2.4 : 0.8, 2400, 9000);
  add(s, noise);
  if (wash) for (let i = 0; i < R * 0.08; i++) s[i]! *= smooth(0, R * 0.08, i);
  else {
    burst(s, R, rng, 0, 0.6, 0.0004, 0.014, 2500, 8500);
    ring(s, R, 0, 3350 * tune, 0.3, 0.09);
  }
  highpass(s, R, 300);
  return finish(s, R, 1, 0.1);
}
