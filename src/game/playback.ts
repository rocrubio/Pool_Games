import type { Frame } from '../physics/types';

/**
 * Reads a recorded shot at any time, in order. Between two moments every ball speeds up or
 * slows down evenly, so its place follows a parabola from the known starting velocity.
 */
export class Playback {
  time = 0;
  private i = 0;

  constructor(
    private readonly frames: Frame[],
    readonly duration: number,
  ) {}

  get done(): boolean {
    return this.time >= this.duration;
  }

  /**
   * Moves on by `dt`. Six numbers per ball: its place now, and the average spin during `dt`,
   * so that turning the ball by spin · dt matches the way it travelled at any frame rate.
   */
  advance(dt: number): Float64Array {
    const from = this.time;
    this.time = Math.min(this.duration, from + dt);
    const out = new Float64Array(this.frames[0]!.data.length);
    this.addTurn(out, from);
    while (this.i < this.frames.length - 2 && this.end() <= this.time) {
      this.i++;
      this.addTurn(out, from);
    }
    const share = dt > 0 ? 1 / dt : 0;
    for (let n = 0; n < out.length; n++) if (n % 6 > 2) out[n]! *= share;
    this.place(out);
    return out;
  }

  private end(): number {
    return this.frames[this.i + 1]?.t ?? this.duration;
  }

  /** Adds the turn made between frame i and the next one, as far as it lies in this advance. */
  private addTurn(out: Float64Array, from: number): void {
    const a = this.frames[this.i]!;
    const b = this.frames[this.i + 1];
    const t0 = Math.max(from, a.t);
    const t1 = Math.min(this.time, this.end());
    if (!b || t1 <= t0) return;
    const k = ((t0 + t1) / 2 - a.t) / (b.t - a.t);
    for (let n = 3; n < out.length; n += n % 6 === 5 ? 4 : 1) {
      out[n]! += (a.data[n]! + (b.data[n]! - a.data[n]!) * k) * (t1 - t0);
    }
  }

  private place(out: Float64Array): void {
    const a = this.frames[this.i]!;
    const b = this.frames[this.i + 1];
    const span = b ? b.t - a.t : 0;
    const t = Math.min(span, Math.max(0, this.time - a.t));
    for (let n = 0; n < out.length; n++) {
      if (n % 6 > 2) continue;
      const x = a.data[n]!;
      const v = a.vel[Math.floor(n / 6) * 3 + (n % 6)]!;
      if (!b || span <= 0) out[n] = (b ?? a).data[n]!;
      else {
        const k = t / span;
        out[n] = x + v * t + (b.data[n]! - x - v * span) * k * k;
      }
    }
  }
}
