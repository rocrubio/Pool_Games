import {
  add,
  between,
  burst,
  finish,
  highpass,
  hertz,
  lowpass,
  peak,
  pulse,
  ring,
  seamless,
  silence,
  smooth,
  type Rng,
  type Samples,
} from './dsp';

/** Every sound effect, computed as raw samples. No recordings are used. */

export const RATE = 48_000;

interface Recipe {
  /** Timbres from soft to hard. */
  layers: number;
  /** Variations of each, so that no two hits in a row are the same. */
  takes: number;
  make: (rng: Rng, layer: number) => Samples;
}

/** Hard, light materials ring in many modes at once; each entry is Hz, gain, seconds to -60 dB. */
type Modes = readonly (readonly [number, number, number])[];

function strikeModes(out: Samples, rng: Rng, at: number, gain: number, modes: Modes): void {
  for (const [hz, g, t60] of modes) {
    const level = gain * g * between(rng, 0.7, 1.3);
    ring(out, RATE, at, hz * between(rng, 0.97, 1.03), level, t60 * between(rng, 0.85, 1.15));
  }
}

/**
 * Two solid balls. They touch for 0.2 to 0.5 ms (shorter when faster) and are far too stiff
 * to ring audibly: the click is the jolt itself, its echo from the bed, and the table's answer.
 */
function clack(out: Samples, rng: Rng, at: number, gain: number, speed: number): void {
  const n = Math.round(0.09 * RATE);
  const hit = new Float32Array(n);
  const width = 0.00039 * speed ** -0.2 * between(rng, 0.93, 1.07);
  pulse(hit, RATE, 0, width, 1);
  // Balls are small, so they push lows out badly.
  highpass(hit, RATE, 1750 * between(rng, 0.92, 1.08), 0.8);
  const bed = lowpass(hit.slice(), RATE, 3600);
  add(hit, bed, Math.round(between(rng, 0.00016, 0.0003) * RATE), 0.55);
  for (let i = 0; i < 6; i++) {
    const echo = between(rng, 0.0012, 0.009);
    add(hit, bed, Math.round(echo * RATE), 0.16 * between(rng, -1, 1) * Math.exp(-echo * 170));
  }
  const bright = 0.05 + 0.075 * Math.min(1.4, speed / 4);
  strikeModes(hit, rng, 0.0001, 1, [
    [2480, 0.13, 0.013],
    [3350, bright * 1.5, 0.011],
    [4700, bright * 1.2, 0.009],
    [6600, bright, 0.007],
    [9100, bright * 0.5, 0.005],
    [1180, 0.1, 0.02],
    [730, 0.075, 0.032],
    [415, 0.06, 0.05],
    [262, 0.038, 0.06],
    [148, 0.03, 0.075],
  ]);
  add(out, hit, Math.round(at * RATE), gain);
}

const SPEEDS = [0.35, 1.6, 5];

const click = (rng: Rng, layer: number): Samples => {
  const out = silence(0.095, RATE);
  clack(out, rng, 0, 1, SPEEDS[layer]!);
  return finish(lowpass(out, RATE, [5200, 9500, 17000][layer]!, 0.6), RATE);
};

/** A leather tip stays on the ball for over a millisecond: a dull knock, then the shaft hums. */
const strike = (rng: Rng, layer: number): Samples => {
  const out = silence(0.24, RATE);
  const hard = layer / 2;
  pulse(out, RATE, 0, 0.0019 - 0.0008 * hard, 1);
  highpass(out, RATE, 210);
  strikeModes(out, rng, 0.0003, 1, [
    [188, 0.16, 0.15],
    [345, 0.42, 0.095],
    [610, 0.34, 0.065],
    [935, 0.26 + 0.1 * hard, 0.045],
    [1420, 0.13 + 0.16 * hard, 0.03],
    [2150, 0.05 + 0.14 * hard, 0.018],
    [3300, 0.02 + 0.1 * hard, 0.011],
  ]);
  burst(out, RATE, rng, 0, 0.3 + 0.35 * hard, 0.0003, 0.012, 500, 2200 + 2600 * hard);
  return finish(lowpass(out, RATE, 2600 + 3400 * hard), RATE);
};

/** The tip slips: a dry scrape across the ball, a thin tick of the ferrule, no body. */
const miscue = (rng: Rng): Samples => {
  const out = silence(0.3, RATE);
  strikeModes(out, rng, 0, 1, [
    [1240, 0.4, 0.05],
    [1890, 0.45, 0.04],
    [2960, 0.35, 0.03],
    [4300, 0.2, 0.018],
    [430, 0.4, 0.07],
  ]);
  // Stick and slip: many tiny grabs that come faster and faster.
  let gap = 0.0042;
  for (let at = 0.004; at < 0.075; at += gap * between(rng, 0.7, 1.3), gap *= 0.95) {
    const level = 1.1 * (1 - at / 0.085) * between(rng, 0.5, 1);
    burst(out, RATE, rng, at, level, 0.0003, 0.007, 1500, 6800);
    ring(out, RATE, at, 2300 + 9000 * at, 0.16 * level, 0.012);
  }
  burst(out, RATE, rng, 0.07, 0.25, 0.004, 0.09, 700, 3200);
  return finish(out, RATE);
};

/** Rubber gives way for some 10 ms: a soft thump, then the wooden rail behind it. */
const cushion = (rng: Rng, layer: number): Samples => {
  const out = silence(0.34, RATE);
  const hard = layer / 2;
  pulse(out, RATE, 0, 0.0075 - 0.0035 * hard, 0.5);
  strikeModes(out, rng, 0.001, 1, [
    [78, 0.24, 0.17],
    [124, 0.4, 0.15],
    [187, 0.42, 0.12],
    [268, 0.36 + 0.1 * hard, 0.095],
    [402, 0.2 + 0.2 * hard, 0.07],
    [655, 0.07 + 0.19 * hard, 0.045],
    [1090, 0.02 + 0.1 * hard, 0.025],
  ]);
  burst(out, RATE, rng, 0, 1.3 + 0.5 * hard, 0.0015, 0.045, 190, 700 + 900 * hard);
  highpass(out, RATE, 60);
  return finish(lowpass(out, RATE, 900 + 1900 * hard), RATE);
};

/** A solid ball on a hollow wooden runway. */
function knock(out: Samples, rng: Rng, at: number, gain: number): void {
  strikeModes(out, rng, at, gain, [
    [172, 0.45, 0.13],
    [296, 0.5, 0.1],
    [455, 0.4, 0.07],
    [790, 0.25, 0.045],
    [1350, 0.12, 0.025],
    [2300, 0.05, 0.012],
  ]);
}

/** Uneven rolling: slow noise makes the level wander the way a turning ball does. */
function rumble(
  out: Samples,
  rng: Rng,
  from: number,
  to: number,
  gain: number,
  low: number,
  high: number,
): void {
  const n = Math.round((to - from) * RATE);
  const part = new Float32Array(n);
  let sway = 0;
  for (let i = 0; i < n; i++) {
    sway += (rng() * 2 - 1 - sway) * 0.0016;
    const t = i / n;
    part[i] = (rng() * 2 - 1) * (0.55 + 14 * Math.abs(sway)) * smooth(0, 0.12, t) * (1 - t) ** 1.3;
  }
  highpass(part, RATE, low);
  lowpass(lowpass(part, RATE, high), RATE, high * 1.6);
  peak(part, RATE, 235, 4, 9);
  peak(part, RATE, 410, 5, 6);
  add(out, part, Math.round(from * RATE), gain);
}

/** The ball meets the leather, drops, then runs down the wooden return to its neighbours. */
const pocket = (rng: Rng, layer: number): Samples => {
  const end = between(rng, 1.12, 1.4);
  const out = silence(end + 0.25, RATE);
  const hard = layer / 2;
  pulse(out, RATE, 0, 0.006 - 0.003 * hard, 0.5);
  strikeModes(out, rng, 0, 0.8, [
    [118, 0.6, 0.14],
    [205, 0.5, 0.1],
    [340, 0.4, 0.07],
    [560, 0.26 + 0.3 * hard, 0.05],
    [980, 0.1 + 0.3 * hard, 0.03],
    [1900, 0.02 + 0.16 * hard, 0.014],
  ]);
  burst(out, RATE, rng, 0, 0.8, 0.001, 0.05, 180, 900 + 1500 * hard);
  const drop = between(rng, 0.13, 0.17);
  knock(out, rng, drop, 0.95);
  burst(out, RATE, rng, drop, 0.4, 0.001, 0.05, 120, 800);
  knock(out, rng, drop + between(rng, 0.075, 0.1), 0.42);
  rumble(out, rng, drop + 0.05, end, 0.75, 110, 620);
  for (let at = drop + 0.2; at < end - 0.12; at += between(rng, 0.09, 0.2)) {
    knock(out, rng, at, between(rng, 0.06, 0.2));
  }
  const last = silence(0.09, RATE);
  clack(last, rng, 0, 1, 0.7);
  add(out, lowpass(last, RATE, 2600), Math.round(end * RATE), 0.55);
  knock(out, rng, end, 0.3);
  return finish(out, RATE);
};

/** A ball landing on cloth over stone. */
const slate = (rng: Rng): Samples => {
  const out = silence(0.26, RATE);
  pulse(out, RATE, 0, 0.0016, 1);
  strikeModes(out, rng, 0, 1, [
    [96, 0.5, 0.15],
    [163, 0.6, 0.12],
    [310, 0.45, 0.07],
    [540, 0.4, 0.045],
    [905, 0.28, 0.03],
    [1530, 0.12, 0.016],
  ]);
  burst(out, RATE, rng, 0, 0.5, 0.0004, 0.022, 200, 2400);
  return finish(lowpass(out, RATE, 3200), RATE);
};

function board(out: Samples, rng: Rng, at: number, gain: number): void {
  strikeModes(out, rng, at, gain, [
    [71, 0.7, 0.26],
    [112, 0.8, 0.2],
    [176, 0.6, 0.15],
    [283, 0.5, 0.1],
    [467, 0.35, 0.06],
    [860, 0.2, 0.035],
    [1700, 0.12, 0.015],
  ]);
  burst(out, RATE, rng, at, 0.5 * gain, 0.0004, 0.018, 300, 3600);
}

/** Off the table: it bounces on floor boards, lower each time, and rolls away. */
const floor = (rng: Rng): Samples => {
  const out = silence(2.7, RATE);
  let at = 0.24;
  let gap = between(rng, 0.36, 0.42);
  for (let level = 1; level > 0.05; level *= 0.52) {
    board(out, rng, at, level);
    at += gap;
    gap *= 0.6;
  }
  rumble(out, rng, 0.9, 2.65, 0.8, 80, 520);
  return finish(out, RATE);
};

/** Three or four short twists of the cube: grains of chalk breaking off, not a hiss. */
const chalk = (rng: Rng): Samples => {
  const twists = 3 + Math.floor(rng() * 2);
  const out = silence(twists * 0.2 + 0.1, RATE);
  let at = 0.01;
  for (let k = 0; k < twists; k++) {
    const length = between(rng, 0.1, 0.15);
    const n = Math.round(length * RATE);
    const part = new Float32Array(n);
    let grain = 0;
    let wait = 0;
    for (let i = 0; i < n; i++) {
      const speed = Math.sin((Math.PI * i) / n) ** 0.7;
      // The cube grabs and lets go some two hundred times a second.
      if (--wait <= 0) {
        grain = between(rng, 0.25, 1);
        wait = (between(rng, 0.6, 1.5) * RATE) / (90 + 170 * speed);
      }
      grain *= 0.984;
      part[i] = (rng() * 2 - 1) * (0.05 + grain) * speed;
    }
    highpass(part, RATE, k % 2 ? 2100 : 1700);
    lowpass(part, RATE, 5600);
    peak(part, RATE, between(rng, 2500, 3100), 4, 8);
    peak(part, RATE, between(rng, 3900, 4600), 5, 5);
    add(out, part, Math.round(at * RATE), k % 2 ? 0.8 : 1);
    at += length + between(rng, 0.035, 0.07);
  }
  strikeModes(out, rng, 0.004, 0.12, [
    [820, 0.8, 0.03],
    [1450, 0.6, 0.02],
  ]);
  return finish(out, RATE);
};

const tick = (rng: Rng): Samples => {
  const out = silence(0.06, RATE);
  pulse(out, RATE, 0, 0.0011, 0.5);
  highpass(out, RATE, 300);
  strikeModes(out, rng, 0, 1, [
    [540, 0.6, 0.035],
    [1010, 0.5, 0.024],
    [1720, 0.2, 0.014],
  ]);
  return finish(lowpass(out, RATE, 2600), RATE);
};

/** The chalk cube set down on the rail: two edges land just after each other. */
const select = (rng: Rng): Samples => {
  const out = silence(0.16, RATE);
  const tap = (at: number, gain: number): void => {
    pulse(out, RATE, at, 0.0007, 0.5 * gain);
    strikeModes(out, rng, at, gain, [
      [215, 0.3, 0.09],
      [690, 0.55, 0.05],
      [1270, 0.55, 0.035],
      [2280, 0.3, 0.02],
      [3700, 0.12, 0.01],
    ]);
  };
  tap(0, 1);
  tap(between(rng, 0.028, 0.036), 0.45);
  highpass(out, RATE, 120);
  return finish(lowpass(out, RATE, 6000), RATE);
};

const back = (rng: Rng): Samples => {
  const out = silence(0.17, RATE);
  strikeModes(out, rng, 0, 1, [
    [165, 0.5, 0.1],
    [390, 0.7, 0.07],
    [745, 0.4, 0.045],
    [1310, 0.14, 0.025],
  ]);
  burst(out, RATE, rng, 0, 0.25, 0.001, 0.02, 200, 1500);
  return finish(lowpass(out, RATE, 2400), RATE);
};

/** Paper on cloth, then the corner of the card snaps flat. */
const card = (rng: Rng): Samples => {
  const out = silence(0.24, RATE);
  const n = Math.round(0.15 * RATE);
  const part = new Float32Array(n);
  let rough = 0;
  for (let i = 0; i < n; i++) {
    const t = i / n;
    rough += (rng() * 2 - 1 - rough) * 0.02;
    part[i] = (rng() * 2 - 1) * (0.4 + 3.5 * Math.abs(rough)) * smooth(0, 0.35, t) * (1 - t) ** 0.8;
  }
  highpass(part, RATE, 900);
  lowpass(part, RATE, 5200);
  add(out, part, 0, 1);
  burst(out, RATE, rng, 0.145, 0.7, 0.0004, 0.012, 500, 4200);
  strikeModes(out, rng, 0.145, 0.3, [
    [320, 0.6, 0.05],
    [760, 0.5, 0.03],
  ]);
  return finish(out, RATE);
};

/** Air moving past as the view glides; no whistle in it. */
const whoosh = (rng: Rng): Samples => {
  const out = silence(1.15, RATE);
  for (let i = 0; i < out.length; i++) {
    const t = i / out.length;
    out[i] = (rng() * 2 - 1) * Math.sin(Math.PI * t ** 0.75) ** 2.2;
  }
  highpass(out, RATE, 110);
  lowpass(lowpass(out, RATE, 520), RATE, 1100);
  return finish(out, RATE, 1, 0.05);
};

/** A ball set down on the cloth by hand. */
const place = (rng: Rng): Samples => {
  const out = silence(0.3, RATE);
  pulse(out, RATE, 0, 0.003, 0.5);
  strikeModes(out, rng, 0, 1, [
    [104, 0.4, 0.13],
    [171, 0.55, 0.1],
    [330, 0.45, 0.055],
    [610, 0.26, 0.03],
  ]);
  burst(out, RATE, rng, 0, 0.35, 0.001, 0.03, 150, 1300);
  rumble(out, rng, 0.03, 0.26, 0.12, 90, 600);
  return finish(lowpass(out, RATE, 1800), RATE);
};

/** A soft shoe on old boards: the heel goes down, then the sole rolls after it. */
const step = (rng: Rng): Samples => {
  const out = silence(0.3, RATE);
  const roll = between(rng, 0.055, 0.085);
  pulse(out, RATE, 0, 0.006, 0.45);
  strikeModes(out, rng, 0, 1, [
    [78, 0.6, 0.11],
    [127, 0.55, 0.085],
    [214, 0.3, 0.05],
    [395, 0.13, 0.028],
  ]);
  burst(out, RATE, rng, 0, 0.3, 0.002, 0.03, 140, 900);
  burst(out, RATE, rng, roll, 0.24, 0.014, 0.075, 220, 1500);
  strikeModes(out, rng, roll, 0.3, [
    [96, 0.5, 0.08],
    [168, 0.4, 0.05],
  ]);
  return finish(lowpass(out, RATE, 1700), RATE);
};

/** Seamless rumble of a ball on cloth. The engine opens its filter with speed. */
const roll = (rng: Rng): Samples => {
  const seconds = 5;
  const blend = 0.5;
  const raw = silence(seconds + blend, RATE);
  let sway = 0;
  for (let i = 0; i < raw.length; i++) {
    sway += (rng() * 2 - 1 - sway) * 0.0009;
    raw[i] = (rng() * 2 - 1) * (0.7 + 9 * Math.abs(sway));
  }
  highpass(raw, RATE, 85);
  lowpass(raw, RATE, 420);
  peak(raw, RATE, 165, 1.4, 5);
  return finish(seamless(raw, RATE, blend), RATE, 1, 0);
};

/** The butt of a cue on floor boards: players' applause. */
function cueTap(out: Samples, rng: Rng, at: number, gain: number, tone: number): void {
  strikeModes(out, rng, at, gain, [
    [84 * tone, 0.35, 0.14],
    [152 * tone, 0.55, 0.11],
    [271 * tone, 0.55, 0.08],
    [498 * tone, 0.5, 0.05],
    [930 * tone, 0.34, 0.03],
    [1810 * tone, 0.17, 0.014],
  ]);
  burst(out, RATE, rng, at, 0.3 * gain, 0.0006, 0.014, 250, 2600);
}

/** Knuckles on the wooden rail. */
function rap(out: Samples, rng: Rng, at: number, gain: number, tone: number): void {
  strikeModes(out, rng, at, gain, [
    [228 * tone, 0.4, 0.08],
    [520 * tone, 0.6, 0.05],
    [1120 * tone, 0.4, 0.028],
    [2050 * tone, 0.15, 0.014],
  ]);
}

interface Tapper {
  gap: number;
  loud: number;
  tone: number;
  from: number;
  to: number;
  rail: boolean;
}

function tapAll(out: Samples, rng: Rng, people: readonly Tapper[]): void {
  for (const p of people) {
    let gap = p.gap;
    for (let at = p.from; at < p.to; at += gap * between(rng, 0.92, 1.08), gap *= 1.012) {
      const tired = 1 - 0.55 * smooth(p.to - 0.9, p.to, at);
      const hit = p.rail ? rap : cueTap;
      hit(out, rng, at, p.loud * tired * between(rng, 0.75, 1.1), p.tone);
    }
  }
}

const crowd = (rng: Rng, n: number, seconds: number, quick: number): Tapper[] =>
  Array.from({ length: n }, (_, i) => ({
    gap: between(rng, 0.21, 0.34) / quick,
    loud: between(rng, 0.4, 1) * (i % 3 === 2 ? 0.6 : 1),
    tone: between(rng, 0.8, 1.28),
    from: 0.01 + (i ? between(rng, 0.03, 0.5) : 0),
    to: seconds * between(rng, 0.6, 0.86),
    rail: i % 3 === 2,
  }));

const applause = (rng: Rng): Samples => {
  const out = silence(3, RATE);
  tapAll(out, rng, crowd(rng, 9, 3, 1));
  return finish(out, RATE, 1, 0.05);
};

/** Mouth shapes as formant frequencies. */
export const VOWELS = {
  ah: [730, 1150, 2440],
  eh: [560, 1720, 2480],
  oh: [470, 860, 2400],
  oo: [330, 820, 2250],
  uh: [600, 1190, 2390],
  ih: [400, 1950, 2550],
} as const;
export type Vowel = keyof typeof VOWELS;

/** One person holding a vowel: glottal pulses with a little breath through moving formants. */
function vocal(
  rng: Rng,
  seconds: number,
  pitch: (t: number) => number,
  from: Vowel,
  to: Vowel,
  size: number,
): Samples {
  const out = silence(seconds, RATE);
  const n = out.length;
  let phase = rng();
  let wander = 0;
  for (let i = 0; i < n; i++) {
    const t = i / n;
    wander += (rng() * 2 - 1 - wander) * 0.0006;
    phase = (phase + (hertz(pitch(t)) * (1 + 1.6 * wander)) / RATE) % 1;
    const open = phase < 0.6 ? Math.sin((Math.PI * phase) / 0.6) ** 2 : 0;
    out[i] = open + (rng() * 2 - 1) * 0.06 * (0.3 + open);
  }
  // Lips and distance favour the upper harmonics.
  highpass(out, RATE, 480, 0.6);
  const sum = silence(seconds, RATE);
  const block = 480;
  VOWELS[from].forEach((a, k) => {
    const b = VOWELS[to][k]!;
    const voice = Math.round((n * 2) / block);
    const width = [9, 11, 14][k]!;
    const level = [1, 0.8, 0.4][k]!;
    const f = new FormantFilter(width);
    for (let j = 0; j <= voice; j++) {
      const t = Math.min(1, (j * block) / n);
      f.aim((a + (b - a) * smooth(0.1, 0.8, t)) * size);
      for (let i = j * block; i < Math.min(n, (j + 1) * block); i++) {
        sum[i]! += f.step(out[i]!) * level;
      }
    }
  });
  return sum;
}

/** Two-pole resonator whose centre can move without clicks. */
export class FormantFilter {
  private y1 = 0;
  private y2 = 0;
  private c = 0;
  private r = 0;
  private g = 0;

  constructor(
    private readonly q: number,
    private readonly rate = RATE,
  ) {}

  aim(hz: number): void {
    this.r = Math.exp((-Math.PI * hz) / this.q / this.rate);
    this.c = 2 * this.r * Math.cos((2 * Math.PI * hz) / this.rate);
    this.g = (1 - this.r) * Math.sqrt(1 - this.c + this.r * this.r + 1e-6) * 2;
  }

  step(x: number): number {
    const y = x * this.g + this.c * this.y1 - this.r * this.r * this.y2;
    this.y2 = this.y1;
    this.y1 = y;
    return y;
  }
}

function people(
  rng: Rng,
  out: Samples,
  n: number,
  sing: (low: number, i: number) => { part: Samples; at: number; gain: number },
): void {
  for (let i = 0; i < n; i++) {
    const { part, at, gain } = sing(i % 2 ? between(rng, 55, 59) : between(rng, 45, 50), i);
    let max = 1e-9;
    for (const v of part) max = Math.max(max, Math.abs(v));
    for (let k = 0; k < part.length; k++) {
      const t = k / part.length;
      part[k]! *= (smooth(0, 0.16, t) * (1 - smooth(0.5, 1, t))) / max;
    }
    add(out, part, Math.round(at * RATE), gain);
  }
}

/** Cue taps that come quickly, and a few warm voices from the back of the room. */
const cheer = (rng: Rng): Samples => {
  const out = silence(2.3, RATE);
  const voices = silence(2.3, RATE);
  people(rng, voices, 5, (low) => {
    const top = between(rng, 5, 9);
    const line = (t: number): number => low + 2 + top * smooth(0, 0.35, t) - 6 * smooth(0.5, 1, t);
    const seconds = between(rng, 0.7, 1.15);
    const size = low > 52 ? 1.14 : 1;
    const part = vocal(rng, seconds, line, 'eh', rng() < 0.5 ? 'ah' : 'eh', size);
    return { part, at: between(rng, 0.02, 0.3), gain: between(rng, 0.5, 1) };
  });
  add(out, lowpass(voices, RATE, 1900), 0, 0.22);
  tapAll(out, rng, crowd(rng, 7, 2.3, 1.25));
  return finish(out, RATE, 1, 0.05);
};

/** The same few people when a ball stays up. */
const aww = (rng: Rng): Samples => {
  const out = silence(1.5, RATE);
  people(rng, out, 5, (low) => {
    const fall = between(rng, 4, 7);
    const line = (t: number): number => low + 4 - fall * smooth(0.15, 1, t);
    const part = vocal(rng, between(rng, 0.8, 1.2), line, 'uh', 'oh', low > 52 ? 1.14 : 1);
    return { part, at: between(rng, 0, 0.2), gain: between(rng, 0.5, 1) };
  });
  return finish(lowpass(out, RATE, 1500), RATE, 1, 0.05);
};

/** A full rack coming apart: every ball knocks its neighbours for some hundredths of a second. */
const crack = (rng: Rng, layer: number): Samples => {
  const out = silence(0.2, RATE);
  const speed = [1.5, 4, 9][layer]!;
  let at = 0;
  for (let i = 0; i < 26; i++) {
    const level = 0.8 * Math.exp(-at * 75) * between(rng, 0.35, 1);
    clack(out, rng, at, level, speed * Math.exp(-at * 40));
    at += -Math.log(1 - rng()) * 0.0008 * (1 + i * 0.22);
  }
  // The rack stands on cloth and stone, which answer as one.
  strikeModes(out, rng, 0.0004, 0.5, [
    [240, 0.5, 0.09],
    [455, 0.6, 0.07],
    [790, 0.5, 0.045],
    [1320, 0.4, 0.028],
  ]);
  return finish(lowpass(out, RATE, [6000, 10_000, 17_000][layer]!, 0.6), RATE);
};

/** A heavy break shakes the whole table. */
const whump = (rng: Rng): Samples => {
  const out = silence(0.5, RATE);
  pulse(out, RATE, 0, 0.011, 0.8);
  strikeModes(out, rng, 0.001, 1, [
    [58, 0.75, 0.3],
    [83, 0.8, 0.26],
    [129, 0.55, 0.2],
    [204, 0.36, 0.13],
    [331, 0.32, 0.09],
    [520, 0.16, 0.06],
  ]);
  burst(out, RATE, rng, 0.001, 0.9, 0.002, 0.09, 90, 700);
  return finish(highpass(out, RATE, 38), RATE);
};

// --- the room ---------------------------------------------------------------------------

/** Two glasses touch: thin walls, few and widely spaced modes. */
const clink = (rng: Rng): Samples => {
  const out = silence(0.7, RATE);
  const glass = (at: number, hz: number, gain: number): void => {
    [1, 2.32, 4.25, 6.63].forEach((r, i) => {
      const t60 = between(rng, 0.35, 0.6) / (1 + i * 0.9);
      ring(out, RATE, at, hz * r, gain / (1 + 1.1 * i), t60);
      ring(out, RATE, at, hz * r * 1.006, (gain * 0.6) / (1 + 1.1 * i), t60);
    });
  };
  const at = 0.002;
  glass(at, between(rng, 1500, 1900), 1);
  glass(at, between(rng, 2050, 2600), 0.7);
  if (rng() < 0.5) glass(at + between(rng, 0.05, 0.11), between(rng, 1500, 2300), 0.35);
  burst(out, RATE, rng, at, 0.3, 0.0002, 0.006, 2000, 9000);
  return finish(out, RATE);
};

/** A bottle or a full glass put down on wood. */
const bottle = (rng: Rng): Samples => {
  const out = silence(0.45, RATE);
  strikeModes(out, rng, 0, 1, [
    [142, 0.7, 0.13],
    [251, 0.6, 0.1],
    [487, 0.35, 0.06],
    [1130, 0.22, 0.16],
    [2710, 0.12, 0.11],
  ]);
  burst(out, RATE, rng, 0, 0.3, 0.0004, 0.015, 300, 3000);
  if (rng() < 0.6) {
    strikeModes(out, rng, between(rng, 0.05, 0.08), 0.3, [
      [150, 0.7, 0.1],
      [1130, 0.3, 0.12],
    ]);
  }
  return finish(out, RATE);
};

/** A chair takes weight: the joint sticks and slips, and the wood answers. */
const creak = (rng: Rng): Samples => {
  const seconds = between(rng, 0.45, 0.85);
  const out = silence(seconds + 0.15, RATE);
  const base = between(rng, 34, 60);
  const bend = between(rng, -0.4, 0.6);
  for (let at = 0.01; at < seconds;) {
    const t = at / seconds;
    pulse(out, RATE, at, 0.0011, Math.sin(Math.PI * t) ** 0.8 * between(rng, 0.45, 1));
    at += between(rng, 0.85, 1.15) / (base * (1 + bend * t));
  }
  const tone = between(rng, 0.85, 1.2);
  highpass(out, RATE, 220);
  peak(out, RATE, 420 * tone, 9, 17);
  peak(out, RATE, 780 * tone, 10, 15);
  peak(out, RATE, 1330 * tone, 10, 11);
  return finish(lowpass(out, RATE, 2300), RATE);
};

/** Tyres on a wet street, up behind the windows. */
const car = (rng: Rng): Samples => {
  const seconds = between(rng, 6.5, 8.5);
  const out = silence(seconds, RATE);
  const engine = silence(seconds, RATE);
  let phase = 0;
  for (let i = 0; i < out.length; i++) {
    const near = Math.exp(-(((i / out.length - 0.5) * 4.6) ** 2));
    out[i] = (rng() * 2 - 1) * near * (0.35 + 0.65 * near);
    phase += (1.04 - 0.07 * smooth(0.4, 0.6, i / out.length)) * (47 / RATE);
    engine[i] = (Math.sin(2 * Math.PI * phase) + 0.6 * Math.sin(4 * Math.PI * phase)) * near * 0.05;
  }
  highpass(out, RATE, 180);
  lowpass(lowpass(out, RATE, 780), RATE, 1500);
  add(out, engine);
  return finish(out, RATE, 1, 0.3);
};

// --- foosball ---------------------------------------------------------------------------------

/** The cork ball on the hard wooden wall or floor: a dry, high knock and the box answering. */
const woodWall = (rng: Rng, layer: number): Samples => {
  const out = silence(0.2, RATE);
  const hard = layer / 2;
  pulse(out, RATE, 0, 0.0011 - 0.0005 * hard, 0.7);
  strikeModes(out, rng, 0, 1, [
    [190, 0.22, 0.11],
    [330, 0.34, 0.08],
    [640, 0.4, 0.05],
    [1150, 0.42, 0.032],
    [2100, 0.14 + 0.24 * hard, 0.018],
    [3600, 0.04 + 0.16 * hard, 0.01],
  ]);
  burst(out, RATE, rng, 0, 0.3 + 0.3 * hard, 0.0003, 0.01, 500, 2500 + 3000 * hard);
  highpass(out, RATE, 120);
  return finish(lowpass(out, RATE, 3000 + 5000 * hard), RATE);
};

/** The ball off a cast player: sharp and bright, and the rod ringing after a hard one. */
const figure = (rng: Rng, layer: number): Samples => {
  const out = silence(0.3, RATE);
  const hard = layer / 2;
  pulse(out, RATE, 0, 0.0007 - 0.0003 * hard, 1);
  highpass(out, RATE, 380);
  strikeModes(out, rng, 0, 1, [
    [520, 0.16, 0.06],
    [1480, 0.4, 0.03],
    [2350, 0.36 + 0.1 * hard, 0.022],
    [3900, 0.14 + 0.24 * hard, 0.014],
    [6200, 0.04 + 0.18 * hard, 0.008],
    [870, 0.04 + 0.12 * hard, 0.16],
    [1930, 0.02 + 0.06 * hard, 0.11],
  ]);
  burst(out, RATE, rng, 0, 0.25 + 0.3 * hard, 0.0002, 0.007, 900, 4000 + 4000 * hard);
  return finish(lowpass(out, RATE, 4200 + 8000 * hard), RATE);
};

/** A steel rod running through its greased bushings. */
const rodSlide = (rng: Rng): Samples => {
  const out = silence(0.22, RATE);
  for (let i = 0; i < out.length; i++) {
    const t = i / out.length;
    out[i] = (rng() * 2 - 1) * Math.sin(Math.PI * t) ** 1.5;
  }
  highpass(out, RATE, 900);
  lowpass(out, RATE, 4200);
  peak(out, RATE, between(rng, 1900, 2300), 5, 7);
  return finish(out, RATE, 1, 0.02);
};

/** The collar meets its rubber and the whole table thuds. */
const rodStop = (rng: Rng, layer: number): Samples => {
  const out = silence(0.3, RATE);
  const hard = layer / 2;
  pulse(out, RATE, 0, 0.004 - 0.0018 * hard, 0.7);
  strikeModes(out, rng, 0.001, 1, [
    [95, 0.5, 0.12],
    [176, 0.55, 0.09],
    [310, 0.35, 0.06],
    [720, 0.12 + 0.18 * hard, 0.035],
    [2450, 0.03 + 0.1 * hard, 0.05],
  ]);
  burst(out, RATE, rng, 0, 0.5, 0.001, 0.025, 150, 900 + 1500 * hard);
  return finish(lowpass(out, RATE, 1600 + 2800 * hard), RATE);
};

/** A bar spun by the wrist: a short whir and the grip slapping the hand. */
const rodSwing = (rng: Rng): Samples => {
  const out = silence(0.13, RATE);
  for (let i = 0; i < out.length; i++) {
    const t = i / out.length;
    out[i] = 0.5 * (rng() * 2 - 1) * Math.sin(Math.PI * t) ** 3;
  }
  highpass(out, RATE, 250);
  lowpass(out, RATE, 1500);
  strikeModes(out, rng, 0.004, 0.25, [
    [260, 0.6, 0.04],
    [1400, 0.3, 0.015],
  ]);
  return finish(out, RATE, 1, 0.01);
};

/** Into the goal: a hit on the back board, the drop, and a rattle in the wooden box. */
const goalDrop = (rng: Rng): Samples => {
  const out = silence(0.9, RATE);
  pulse(out, RATE, 0, 0.002, 0.8);
  board(out, rng, 0, 0.75);
  let at = between(rng, 0.09, 0.12);
  for (let level = 0.9; level > 0.08; level *= 0.55) {
    knock(out, rng, at, level);
    at += 0.16 * level + 0.025;
  }
  rumble(out, rng, at, 0.85, 0.35, 120, 800);
  return finish(out, RATE);
};

/** Through the hole in the side: a tap on the rim, then it rolls out over the floor. */
const ballIn = (rng: Rng): Samples => {
  const out = silence(0.75, RATE);
  knock(out, rng, 0, 0.5);
  knock(out, rng, between(rng, 0.07, 0.1), 0.9);
  rumble(out, rng, 0.1, 0.72, 0.7, 150, 900);
  return finish(out, RATE);
};

/** Wooden beads flicked along their wire. */
const bead = (rng: Rng): Samples => {
  const out = silence(0.2, RATE);
  const tap = (at: number, gain: number): void => {
    pulse(out, RATE, at, 0.0005, 0.5 * gain);
    strikeModes(out, rng, at, gain, [
      [1250, 0.5, 0.022],
      [2700, 0.45, 0.014],
      [4400, 0.2, 0.008],
    ]);
  };
  tap(0.002, 0.5);
  tap(between(rng, 0.07, 0.1), 1);
  highpass(out, RATE, 400);
  return finish(out, RATE);
};

// --- darts ------------------------------------------------------------------------------------

/** The point goes into packed bristle: a short, dead thud. */
const dartBoard = (rng: Rng): Samples => {
  const out = silence(0.18, RATE);
  pulse(out, RATE, 0, 0.0014, 0.9);
  strikeModes(out, rng, 0, 1, [
    [142, 0.6, 0.07],
    [262, 0.5, 0.05],
    [610, 0.24, 0.022],
  ]);
  burst(out, RATE, rng, 0, 0.5, 0.0004, 0.016, 600, 3400);
  return finish(lowpass(out, RATE, 3600), RATE);
};

/** Steel on the wire spider: a tick that sings briefly. */
const dartWire = (rng: Rng): Samples => {
  const out = silence(0.3, RATE);
  pulse(out, RATE, 0, 0.0003, 0.7);
  strikeModes(out, rng, 0, 1, [
    [2900, 0.4, 0.16],
    [4750, 0.35, 0.11],
    [7300, 0.2, 0.07],
    [170, 0.3, 0.05],
  ]);
  highpass(out, RATE, 100);
  return finish(out, RATE);
};

/** It misses and lands on the boards: brass and plastic clattering twice. */
const dartFall = (rng: Rng): Samples => {
  const out = silence(0.55, RATE);
  let at = 0;
  for (const level of [1, 0.5, 0.28, 0.15]) {
    pulse(out, RATE, at, 0.0006, 0.6 * level);
    strikeModes(out, rng, at, level, [
      [165, 0.4, 0.07],
      [1900, 0.3, 0.05],
      [3400, 0.35, 0.035],
      [5600, 0.16, 0.02],
    ]);
    at += between(rng, 0.06, 0.13) * (0.5 + level);
  }
  return finish(out, RATE);
};

/** Pulled out of the board: bristle lets go with a soft scrape and a click of barrels. */
const dartPull = (rng: Rng): Samples => {
  const out = silence(0.28, RATE);
  burst(out, RATE, rng, 0, 0.6, 0.02, 0.07, 700, 3800);
  pulse(out, RATE, 0.07, 0.0012, 0.5);
  strikeModes(out, rng, 0.14, 0.6, [
    [2600, 0.4, 0.02],
    [4100, 0.3, 0.014],
  ]);
  return finish(out, RATE);
};

const recipe = (make: Recipe['make'], takes = 1, layers = 1): Recipe => ({ make, takes, layers });

export const EFFECTS = {
  click: recipe(click, 6, 3),
  strike: recipe(strike, 4, 3),
  cushion: recipe(cushion, 5, 3),
  pocket: recipe(pocket, 3, 3),
  roll: recipe(roll),
  crack: recipe(crack, 3, 3),
  whump: recipe(whump, 2),
  tick: recipe(tick, 4),
  select: recipe(select, 4),
  back: recipe(back, 3),
  card: recipe(card, 4),
  whoosh: recipe(whoosh, 2),
  place: recipe(place, 4),
  step: recipe(step, 7),
  chalk: recipe(chalk, 4),
  miscue: recipe(miscue, 4),
  slate: recipe(slate, 4),
  floor: recipe(floor, 2),
  applause: recipe(applause, 2),
  cheer: recipe(cheer, 2),
  aww: recipe(aww, 2),
  clink: recipe(clink, 5),
  bottle: recipe(bottle, 4),
  creak: recipe(creak, 4),
  car: recipe(car),
  woodWall: recipe(woodWall, 4, 3),
  figure: recipe(figure, 4, 3),
  rodSlide: recipe(rodSlide, 3),
  rodStop: recipe(rodStop, 3, 3),
  rodSwing: recipe(rodSwing, 3),
  goalDrop: recipe(goalDrop, 2),
  ballIn: recipe(ballIn, 2),
  bead: recipe(bead, 2),
  dartBoard: recipe(dartBoard, 4),
  dartWire: recipe(dartWire, 2),
  dartFall: recipe(dartFall, 2),
  dartPull: recipe(dartPull, 2),
} as const satisfies Record<string, Recipe>;

export type Effect = keyof typeof EFFECTS;

/** The takes of one timbre of an effect. */
export const takes = (name: Effect, layer: number, rng: Rng): Samples[] =>
  Array.from({ length: EFFECTS[name].takes }, () => EFFECTS[name].make(rng, layer));
