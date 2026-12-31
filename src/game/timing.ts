/** The stroke in seconds: draw back, a short pause, and an accelerating push to the ball. */
export const PULL_TIME = 0.3;
export const PAUSE_TIME = 0.06;
export const PUSH_TIME = 0.14;
/** From the start of the stroke until the tip meets the ball. The same for every power. */
export const STRIKE_TIME = PULL_TIME + PAUSE_TIME + PUSH_TIME;
/** The cue keeps moving through the ball for this long after the strike. */
export const FOLLOW_TIME = 0.22;

const smooth = (k: number): number => k * k * (3 - 2 * k);

/**
 * How far the tip is behind its resting place, in metres, `t` seconds into the stroke.
 * Negative once it follows through.
 */
export function strokePull(t: number, power: number): number {
  const back = 0.04 + 0.2 * power;
  if (t <= 0) return 0;
  if (t < PULL_TIME) return back * smooth(t / PULL_TIME);
  if (t < PULL_TIME + PAUSE_TIME) return back;
  if (t < STRIKE_TIME) return back * (1 - ((t - PULL_TIME - PAUSE_TIME) / PUSH_TIME) ** 2);
  const k = Math.min(1, (t - STRIKE_TIME) / FOLLOW_TIME);
  return -(0.03 + 0.12 * power) * (1 - (1 - k) ** 2);
}
