import { clamp, createRng } from '../physics/dmath';
import type { Point } from './board';
import { AIM_LIMIT } from './config';
import type { Release } from './release';

/** A press shorter than this throws nothing. */
export const MIN_PRESS = 0.15;
/** How long after the press the ring is smallest. */
export const BEST_MOMENT = 1;
/** How long after that it takes to open fully again. */
const REOPEN = 0.8;

/** Metres the dart goes up or down for each second the release is late or early. */
const HEIGHT_PER_SECOND = 0.2;
/** Sideways error as a share of the error in height. */
const SIDE_SHARE = 0.15;
const WORST_HEIGHT = 0.25;

/** Size of a sober player's sway, and how much a level of 1 multiplies it by. */
const SWAY = 0.004;
export const DRUNK_SWAY = 3.5;

/** Shift: how much calmer, for how long, and the longest recovery. */
const CALM = 0.3;
export const STEADY_SECONDS = 2;
export const RECOVER_SECONDS = 4;
const SETTLE = 0.25;

const smooth = (t: number): number => {
  const x = clamp(t, 0, 1);
  return x * x * (3 - 2 * x);
};

/** The closing ring after holding for `held` seconds: 1 is wide open, 0 the best moment. */
export function ringAt(held: number): number {
  return held < BEST_MOMENT
    ? 1 - smooth(held / BEST_MOMENT)
    : smooth((held - BEST_MOMENT) / REOPEN);
}

/** What releasing after `held` seconds does to the dart: early falls low, late flies high. */
export function releaseError(held: number): Point {
  const y = clamp((held - BEST_MOMENT) * HEIGHT_PER_SECOND, -WORST_HEIGHT, WORST_HEIGHT);
  // Subtracted from 0 so that a perfect release is not -0, which JSON would turn into 0.
  return { x: 0 - y * SIDE_SHARE, y };
}

// Frequencies in hertz with no common period, so the path does not visibly come round again.
const WAVES = [
  { x: 0.37, y: 0.29, size: 0.6 },
  { x: 0.37 * Math.SQRT2, y: 0.29 * Math.sqrt(3), size: 0.3 },
  { x: 0.37 * Math.PI, y: 0.29 * Math.sqrt(11), size: 0.2 },
] as const;

/** The throwing arm of one player. All times are in seconds and come from the caller. */
export class Hand {
  private readonly phases: readonly number[];
  private pressedAt: number | undefined;
  private steadyAt = -Infinity;
  private steadyEnd = -Infinity;

  constructor(seed: number) {
    const random = createRng(seed);
    this.phases = Array.from({ length: WAVES.length * 2 }, () => random() * 2 * Math.PI);
  }

  /** Shift went down. False while the hand is still recovering. */
  steady(now: number): boolean {
    if (now < this.readyAt()) return false;
    this.steadyAt = now;
    this.steadyEnd = now + STEADY_SECONDS;
    return true;
  }

  /** Shift came up. A shorter hold needs a shorter recovery. */
  letGo(now: number): void {
    if (now >= this.steadyAt && now < this.steadyEnd) this.steadyEnd = now;
  }

  /** From when Shift works again. */
  readyAt(): number {
    if (this.steadyAt === -Infinity) return -Infinity;
    const used = (this.steadyEnd - this.steadyAt) / STEADY_SECONDS;
    return this.steadyEnd + RECOVER_SECONDS * used;
  }

  /** How calm the hand is now: 1 is as usual, lower is steadier. */
  private calm(now: number): number {
    if (this.steadyAt === -Infinity || now < this.steadyAt) return 1;
    const held = smooth((Math.min(now, this.steadyEnd) - this.steadyAt) / SETTLE);
    const back = smooth((now - this.steadyEnd) / SETTLE);
    return 1 - (1 - CALM) * held * (1 - back);
  }

  /** Where the hand points now, swaying round `aim`. `level` is the drink level, 0 to 1. */
  point(now: number, aim: Point, level = 0): Point {
    const size = SWAY * (1 + (DRUNK_SWAY - 1) * clamp(level, 0, 1)) * this.calm(now);
    let x = 0;
    let y = 0;
    WAVES.forEach((w, i) => {
      x += w.size * Math.sin(2 * Math.PI * w.x * now + this.phases[i * 2]!);
      y += w.size * Math.sin(2 * Math.PI * w.y * now + this.phases[i * 2 + 1]!);
    });
    return { x: aim.x + size * x, y: aim.y + size * y };
  }

  /** The button went down: the arm draws back. */
  press(now: number): void {
    this.pressedAt = now;
  }

  cancel(): void {
    this.pressedAt = undefined;
  }

  /** The ring while the button is held, otherwise undefined. */
  ring(now: number): number | undefined {
    return this.pressedAt === undefined ? undefined : ringAt(now - this.pressedAt);
  }

  /** The button came up. Undefined if nothing was thrown. */
  release(now: number, aim: Point, level = 0): Release | undefined {
    const pressed = this.pressedAt;
    this.pressedAt = undefined;
    if (pressed === undefined || now - pressed < MIN_PRESS) return undefined;
    const p = this.point(now, aim, level);
    return {
      aim: { x: clamp(p.x, -AIM_LIMIT, AIM_LIMIT), y: clamp(p.y, -AIM_LIMIT, AIM_LIMIT) },
      error: releaseError(now - pressed),
    };
  }
}
