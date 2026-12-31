import { clamp, hash, smooth } from './maths';

const RAD = Math.PI / 180;
export const MAX_YAW = 60 * RAD;
export const MAX_PITCH = 25 * RAD;
export const EYE_YAW = 24 * RAD;
export const EYE_PITCH = 14 * RAD;
export const REACTION = 1.5;
const BLINK_EVERY = 3.8;
const BLINK_TIME = 0.2;

/** When the blink of stretch `i` starts, in seconds. */
export const blinkStart = (i: number, seed: number): number =>
  (i + 0.05 + 0.8 * hash(i, seed)) * BLINK_EVERY;

const oneBlink = (dt: number): number =>
  dt <= 0 || dt >= BLINK_TIME
    ? 0
    : dt < BLINK_TIME * 0.35
      ? smooth(0, BLINK_TIME * 0.35, dt)
      : 1 - smooth(BLINK_TIME * 0.45, BLINK_TIME, dt);

/** How closed the lids are at time `t`: 0 open, 1 shut. One blink in five is a double one. */
export function blink(t: number, seed: number): number {
  const i = Math.floor(t / BLINK_EVERY);
  const since = t - blinkStart(i, seed);
  const again = hash(i, seed + 7) < 0.2 ? oneBlink(since - BLINK_TIME * 1.3) : 0;
  return Math.max(oneBlink(since), again);
}

export interface Look {
  yaw: number;
  pitch: number;
}

/** Turns a direction (body space, +z ahead) into angles a neck can manage. Pitch is up. */
export function lookAngles(x: number, y: number, z: number): Look {
  return {
    yaw: clamp(Math.atan2(x, z), -MAX_YAW, MAX_YAW),
    pitch: clamp(Math.atan2(y, Math.hypot(x, z)), -MAX_PITCH, MAX_PITCH),
  };
}

/** Where an idle person glances: holds for some seconds, then picks another spot. */
export function glance(t: number, seed: number): Look {
  const every = 4.6;
  const i = Math.floor(t / every + hash(1, seed));
  const quiet = hash(i, seed + 1) < 0.45;
  if (quiet) return { yaw: 0, pitch: -3 * RAD };
  return {
    yaw: (hash(i, seed + 2) - 0.5) * 62 * RAD,
    pitch: (hash(i, seed + 3) - 0.62) * 20 * RAD,
  };
}

/** Moves `x` towards `goal`, the same at any frame rate. */
export const ease = (x: number, goal: number, speed: number, dt: number): number =>
  goal + (x - goal) * Math.exp(-speed * Math.max(0, dt));

/** Strength of a reaction `t` seconds after it began. */
export const reaction = (t: number): number =>
  t < 0 || t > REACTION ? 0 : smooth(0, 0.34, t) * (1 - smooth(REACTION - 0.55, REACTION, t));

export const clampLook = (
  yaw: number,
  pitch: number,
  maxYaw = MAX_YAW,
  maxPitch = MAX_PITCH,
): Look => ({
  yaw: clamp(yaw, -maxYaw, maxYaw),
  pitch: clamp(pitch, -maxPitch, maxPitch),
});

/** A drummer's finger, 1 up and 0 down: ta, ta-ta, rest. */
export function tapping(t: number): number {
  const beat = (t * 2.1) % 4;
  let down = 0;
  for (const b of [0.3, 1.3, 1.8, 3.3])
    down = Math.max(down, smooth(b - 0.2, b, beat) * (1 - smooth(b + 0.06, b + 0.26, beat)));
  return 1 - down;
}
