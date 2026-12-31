import type { Frame } from '../physics/types';

/** Reads a recorded shot at any time, in order. */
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

  advance(dt: number): Float64Array {
    this.time = Math.min(this.duration, this.time + dt);
    const f = this.frames;
    while (this.i < f.length - 2 && f[this.i + 1]!.t <= this.time) this.i++;
    const a = f[this.i]!;
    const b = f[this.i + 1] ?? a;
    const span = b.t - a.t;
    const k = span > 0 ? Math.min(1, Math.max(0, (this.time - a.t) / span)) : 1;
    return a.data.map((v, n) => v + (b.data[n]! - v) * k);
  }
}
