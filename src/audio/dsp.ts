/** Building blocks for synthesised sound: damped modes, filters and noise on raw samples. */

export type Samples = Float32Array<ArrayBuffer>;
export type Rng = () => number;

const TAU = 2 * Math.PI;

export const silence = (seconds: number, rate: number): Samples =>
  new Float32Array(Math.ceil(seconds * rate));

export const between = (rng: Rng, lo: number, hi: number): number => lo + (hi - lo) * rng();

export const pick = <T>(rng: Rng, list: readonly T[]): T => list[Math.floor(rng() * list.length)]!;

export const hertz = (pitch: number): number => 440 * 2 ** ((pitch - 69) / 12);

/** Adds one sine that dies away; `t60` is the time to fall by 60 dB. */
export function ring(
  out: Samples,
  rate: number,
  at: number,
  hz: number,
  gain: number,
  t60: number,
  phase = 0,
): void {
  if (hz >= rate * 0.48) return;
  const start = Math.max(0, Math.round(at * rate));
  const end = Math.min(out.length, start + Math.ceil(t60 * 1.3 * rate));
  const fall = 10 ** (-3 / (t60 * rate));
  const w = (TAU * hz) / rate;
  const re = Math.cos(w) * fall;
  const im = Math.sin(w) * fall;
  let x = gain * Math.cos(phase);
  let y = gain * Math.sin(phase);
  for (let i = start; i < end; i++) {
    out[i]! += y;
    const next = x * re - y * im;
    y = x * im + y * re;
    x = next;
  }
}

/** The push of a contact that lasts `width` seconds (Hertz law), as its own waveform. */
export function pulse(out: Samples, rate: number, at: number, width: number, gain: number): void {
  const start = at * rate;
  const n = width * rate;
  for (let i = Math.ceil(start); i < start + n && i < out.length; i++) {
    out[i]! += gain * Math.sin((Math.PI * (i - start)) / n) ** 1.5;
  }
}

/** A burst of noise with an attack and a decay (`t60`), filtered to a band. */
export function burst(
  out: Samples,
  rate: number,
  rng: Rng,
  at: number,
  gain: number,
  attack: number,
  t60: number,
  low: number,
  high: number,
): void {
  const start = Math.round(at * rate);
  const n = Math.min(out.length - start, Math.ceil((attack + t60 * 1.2) * rate));
  if (n <= 0) return;
  const part = new Float32Array(n);
  for (let i = 0; i < n; i++) part[i] = rng() * 2 - 1;
  highpass(part, rate, low);
  lowpass(part, rate, high);
  const up = Math.max(1, attack * rate);
  const fall = 10 ** (-3 / (t60 * rate));
  let e = gain;
  for (let i = 0; i < n; i++) {
    if (i < up) out[start + i]! += part[i]! * gain * (i / up);
    else {
      out[start + i]! += part[i]! * e;
      e *= fall;
    }
  }
}

/** Second-order filter section with its own memory (coefficients after R. Bristow-Johnson). */
export class Biquad {
  private b0 = 1;
  private b1 = 0;
  private b2 = 0;
  private a1 = 0;
  private a2 = 0;
  private s1 = 0;
  private s2 = 0;

  constructor(
    private readonly kind: 'low' | 'high' | 'band' | 'peak',
    private readonly rate: number,
    hz: number,
    q = Math.SQRT1_2,
    db = 0,
  ) {
    this.tune(hz, q, db);
  }

  tune(hz: number, q: number, db = 0): void {
    const w = (TAU * Math.min(hz, this.rate * 0.47)) / this.rate;
    const c = Math.cos(w);
    const alpha = Math.sin(w) / (2 * q);
    const a = 10 ** (db / 40);
    let a0 = 1 + alpha;
    this.a2 = 1 - alpha;
    if (this.kind === 'low') {
      this.b1 = 1 - c;
      this.b0 = this.b2 = this.b1 / 2;
    } else if (this.kind === 'high') {
      this.b1 = -(1 + c);
      this.b0 = this.b2 = -this.b1 / 2;
    } else if (this.kind === 'band') {
      this.b0 = alpha;
      this.b1 = 0;
      this.b2 = -alpha;
    } else {
      a0 = 1 + alpha / a;
      this.a2 = 1 - alpha / a;
      this.b0 = 1 + alpha * a;
      this.b1 = -2 * c;
      this.b2 = 1 - alpha * a;
    }
    this.a1 = (-2 * c) / a0;
    this.a2 /= a0;
    this.b0 /= a0;
    this.b1 /= a0;
    this.b2 /= a0;
  }

  step(x: number): number {
    const y = this.b0 * x + this.s1;
    this.s1 = this.b1 * x - this.a1 * y + this.s2;
    this.s2 = this.b2 * x - this.a2 * y;
    return y;
  }

  run(s: Samples): Samples {
    for (let i = 0; i < s.length; i++) s[i] = this.step(s[i]!);
    // Values too small to hear would slow the processor down.
    if (Math.abs(this.s1) < 1e-15) this.s1 = 0;
    if (Math.abs(this.s2) < 1e-15) this.s2 = 0;
    return s;
  }
}

export const lowpass = (s: Samples, rate: number, hz: number, q?: number): Samples =>
  hz >= rate * 0.47 ? s : new Biquad('low', rate, hz, q).run(s);
export const highpass = (s: Samples, rate: number, hz: number, q?: number): Samples =>
  new Biquad('high', rate, hz, q).run(s);
export const peak = (s: Samples, rate: number, hz: number, q: number, db: number): Samples =>
  new Biquad('peak', rate, hz, q, db).run(s);

export function add(out: Samples, part: Samples, at = 0, gain = 1): void {
  const n = Math.min(part.length, out.length - at);
  for (let i = Math.max(0, -at); i < n; i++) out[at + i]! += part[i]! * gain;
}

/** Scales to the given peak and fades the last few milliseconds. */
export function finish(s: Samples, rate: number, top = 1, fade = 0.006): Samples {
  let max = 1e-9;
  for (const v of s) max = Math.max(max, Math.abs(v));
  const n = Math.min(s.length, Math.round(fade * rate));
  for (let i = 0; i < s.length; i++) {
    s[i] = (s[i]! / max) * top * (n ? Math.min(1, (s.length - 1 - i) / n) : 1);
  }
  return s;
}

/** Turns a take that is `blend` seconds too long into a loop without a seam. */
export function seamless(raw: Samples, rate: number, blend: number): Samples {
  const b = Math.round(blend * rate);
  const n = raw.length - b;
  const out = raw.slice(0, n);
  for (let i = 0; i < b; i++) {
    const k = ((i / b) * Math.PI) / 2;
    out[i] = raw[i]! * Math.sin(k) + raw[n + i]! * Math.cos(k);
  }
  return out;
}

/** Rises from 0 to 1 between `a` and `b` without corners. */
export function smooth(a: number, b: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}
