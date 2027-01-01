/** Seconds before a key that stays down starts to run, and until it runs at full speed. */
export const HOLD = 0.18;
export const RAMP = 1.1;
/** Share of the full speed it starts with. */
const START = 0.05;
/** A picture that hangs must not turn into a jump. */
const LONGEST = 0.5;

/** Distance covered after `t` seconds of holding, at a full speed of 1 per second. */
function covered(t: number, length: number): number {
  const u = Math.max(0, t - HOLD) / length;
  const ramp = Math.min(1, u);
  return length * (START * ramp + ((1 - START) * ramp ** 3) / 3 + (u - ramp));
}

export interface AxisOptions {
  keys: Readonly<Record<string, 1 | -1>>;
  /** What one tap moves. */
  step: number;
  /** Per second, at full speed, before Shift makes it finer. */
  speed(fine: boolean): number;
  /** Seconds from starting to run until full speed. */
  ramp?(fine: boolean): number;
  /** How many times finer everything is with Shift. */
  fineFactor(): number;
  /** `fine` tells whether Shift was down. */
  move(amount: number, fine: boolean): void;
  /** A key that had been running was let go. */
  rest?(fine: boolean): void;
}

/**
 * Two directions, each with a few keys. A tap moves one exact step at once; a key that is held
 * starts to run and gets faster. The distance depends on the time only, never on the frame rate.
 */
export class KeyAxis {
  private readonly down = new Set<string>();
  private way = 0;
  private held = 0;
  private last = 0;
  private fine = false;

  constructor(private readonly o: AxisOptions) {}

  has(code: string): boolean {
    return Object.hasOwn(this.o.keys, code);
  }

  /** `now` in seconds. */
  press(code: string, fine: boolean, now: number): void {
    if (this.down.has(code)) return;
    this.update(fine, now);
    this.down.add(code);
    if (!this.turned(now)) return;
    this.o.move((this.way * this.o.step) / this.scale, fine);
  }

  /** A picture may have been drawn after the key went up but before we heard of it: that goes back. */
  release(code: string, fine: boolean, now: number): void {
    if (!this.down.has(code)) return;
    if (this.way && now < this.last) this.run(Math.max(-this.held, now - this.last));
    this.update(fine, now);
    this.down.delete(code);
    const ran = this.held > HOLD;
    this.turned(now);
    if (ran && !this.down.size) this.o.rest?.(fine);
  }

  /** Call once per picture, and it is called for every key. */
  update(fine: boolean, now: number): void {
    const passed = Math.min(LONGEST, Math.max(0, now - this.last));
    this.last = now;
    if (fine !== this.fine) {
      this.fine = fine;
      // Runs up again, so that Shift never makes the speed jump.
      this.held = Math.min(this.held, HOLD);
    }
    if (this.way) this.run(passed);
  }

  private run(time: number): void {
    const before = this.held;
    this.held += time;
    const length = this.o.ramp?.(this.fine) ?? RAMP;
    const amount = covered(this.held, length) - covered(before, length);
    if (amount) this.o.move((this.way * amount * this.o.speed(this.fine)) / this.scale, this.fine);
  }

  /** Starts over: the key has to stay down for a moment before it runs again. */
  pause(now: number): void {
    this.held = 0;
    this.last = now;
  }

  /** Lets go of everything. */
  clear(): void {
    this.down.clear();
    this.way = this.held = 0;
  }

  private get scale(): number {
    return this.fine ? this.o.fineFactor() : 1;
  }

  /** Works out the direction again. Keys for both sides cancel out. True if it now moves anew. */
  private turned(now: number): boolean {
    let sum = 0;
    for (const code of this.down) sum += this.o.keys[code]!;
    const way = Math.sign(sum);
    if (way === this.way) return false;
    this.way = way;
    this.pause(now);
    return way !== 0;
  }
}
