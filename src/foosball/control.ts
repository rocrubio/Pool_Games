import { BARS, DT, forwardOf, ROLES, SLIDE, SWING, TILT } from './config';
import type { Bar, SimEvent, SimInput } from './types';

/*
 * The hand on a bar. Key changes set what the hand wants; `stepBar` moves the bar there with the
 * force and torque a hand has. The same code serves the host, a guest's own bars and the regulars.
 */

export const createBar = (): Bar => ({
  s: 0,
  v: 0,
  a: 0,
  w: 0,
  up: false,
  down: false,
  shoot: false,
  fine: false,
  tilt: false,
  held: 0,
  target: 0,
  mode: 0,
  timer: 0,
  power: 0,
});

const clamp = (v: number, limit: number): number => (v > limit ? limit : v < -limit ? -limit : v);

/** World direction (+1 or -1 in y) the held keys ask for, 0 for none or both. */
function wayOf(i: number, bar: Bar): number {
  return (Number(bar.up) - Number(bar.down)) * forwardOf(BARS[i]!.side);
}

const scaleOf = (bar: Bar): number => (bar.fine ? SLIDE.fineFactor : 1);

/** Share of full speed after `t` seconds of holding, and the distance run at full speed 1. */
function runSpeed(t: number): number {
  const u = Math.min(1, Math.max(0, t - SLIDE.hold) / SLIDE.ramp);
  return u * u * (3 - 2 * u);
}
function covered(t: number): number {
  const over = Math.max(0, t - SLIDE.hold);
  const u = Math.min(1, over / SLIDE.ramp);
  return SLIDE.ramp * (u * u * u - (u * u * u * u) / 2) + Math.max(0, over - SLIDE.ramp);
}

/** How far a full wind-up is after holding the key this long, 0 to 1. */
export function powerOf(held: number): number {
  const u = (held - SWING.tapTime) / (SWING.windTime - SWING.tapTime);
  return u < 0 ? 0 : u > 1 ? 1 : u;
}
export const swingSpeed = (power: number): number =>
  SWING.tapSpeed + (SWING.fullSpeed - SWING.tapSpeed) * Math.pow(power, SWING.curve);
const swingEnd = (power: number): number =>
  SWING.tapEnd + (SWING.fullEnd - SWING.tapEnd) * Math.sqrt(power);

/** The angle of a bar held up: its players level, well clear of the ball. */
export const LIFTED = Math.PI / 2;

/** Takes in one key change for bar `i`. */
export function applyInput(i: number, bar: Bar, input: SimInput, events?: SimEvent[]): void {
  const half = ROLES[BARS[i]!.role]!.travel / 2;
  bar.fine = input.fine;
  if (input.key === 'tilt') {
    bar.tilt = input.down;
    if (!input.down && bar.mode === 4) bar.mode = 5;
    return;
  }
  if (input.key === 'shoot') {
    if (input.down === bar.shoot) return;
    bar.shoot = input.down;
    if (input.down) {
      bar.mode = bar.tilt ? 4 : 1;
      bar.timer = 0;
    } else if (bar.mode === 4) {
      bar.mode = 5;
    } else if (bar.mode === 1) {
      bar.mode = 2;
      bar.power = powerOf(bar.timer);
      events?.push({ type: 'swing', strength: bar.power, t: input.t, bar: i });
    }
    return;
  }
  if (input.key === 'fine' || bar[input.key] === input.down) return;
  const before = wayOf(i, bar);
  const ran = bar.held > SLIDE.hold;
  bar[input.key] = input.down;
  const way = wayOf(i, bar);
  if (way === before) return;
  bar.held = 0;
  if (way) {
    // A tap: one exact step, at once.
    bar.target = clamp(bar.target + (way * SLIDE.tapStep) / scaleOf(bar), half);
  } else if (ran) {
    // A run stops dead: as soon as the hand can bring the bar to rest.
    bar.target = clamp(bar.s + (bar.v * Math.abs(bar.v)) / (2 * slideAccel(bar)), half);
  }
}

const slideAccel = (bar: Bar): number => (bar.mode === 4 ? TILT.slideAccel : SLIDE.maxAccel);

/** Lets go of every key, and lowers a wound-up bar without a shot. */
export function releaseAll(bar: Bar): void {
  if (bar.held > SLIDE.hold) bar.target = bar.s;
  bar.up = bar.down = bar.shoot = bar.fine = bar.tilt = false;
  bar.held = 0;
  if (bar.mode === 1) bar.mode = 0;
  else if (bar.mode === 4) bar.mode = 5;
}

/** One fixed step of the hand: a held key runs the target on, and the swing's clock goes. */
export function tickControl(i: number, bar: Bar): void {
  const spec = ROLES[BARS[i]!.role]!;
  const way = wayOf(i, bar);
  if (way) {
    const before = bar.held;
    bar.held += DT;
    let run = ((covered(bar.held) - covered(before)) * spec.speed) / scaleOf(bar);
    if (bar.mode === 4) run = Math.min(run, TILT.slideSpeed * DT);
    if (run) bar.target = clamp(bar.target + way * run, spec.travel / 2 + SLIDE.overrun);
  }
  if (bar.mode === 1) bar.timer += DT;
  else if (bar.mode === 3 && (bar.timer += DT) > SWING.followTime) bar.mode = 0;
}

/** Speed wanted to close a gap `e` without overshooting it. */
const approach = (e: number, accel: number, gain: number): number =>
  Math.sign(e) * Math.min(Math.sqrt(1.4 * accel * Math.abs(e)), gain * Math.abs(e));

/** Moves bar `i` on by `h` seconds with the hand's limited force and torque. */
export function stepBar(i: number, bar: Bar, h: number, t: number, events?: SimEvent[]): void {
  const spec = ROLES[BARS[i]!.role]!;
  const half = spec.travel / 2;

  const way = wayOf(i, bar);
  // A bar nobody is moving: nothing to work out.
  if (
    !way &&
    bar.mode === 0 &&
    Math.abs(bar.target - bar.s) < 1e-6 &&
    Math.abs(bar.v) < 1e-4 &&
    Math.abs(bar.a) < 1e-4 &&
    Math.abs(bar.w) < 1e-3
  ) {
    bar.v = bar.w = bar.a = 0;
    return;
  }
  const feed =
    way && bar.held > SLIDE.hold ? (way * spec.speed * runSpeed(bar.held)) / scaleOf(bar) : 0;
  // A tipped bar is moved with care, or the ball would be left behind.
  const most = slideAccel(bar);
  let v = feed + approach(bar.target - bar.s, most, 150);
  if (bar.mode === 4) v = clamp(v, TILT.slideSpeed);
  bar.v += clamp((v - bar.v) / Math.max(h, 0.003), most) * h;
  bar.s += bar.v * h;
  if (Math.abs(bar.s) > half) {
    const end = Math.sign(bar.s);
    const speed = bar.v * end;
    bar.s = end * half;
    if (speed > 0) {
      bar.v = speed > 0.15 ? -end * speed * SLIDE.stopBounce : 0;
      if (speed > 0.15) events?.push({ type: 'stop', strength: speed, t, bar: i });
    }
  }

  let w: number;
  let accel: number = SWING.holdAccel;
  if (bar.mode === 2) {
    const end = swingEnd(bar.power);
    const left = Math.max(0, end - bar.a);
    w = Math.min(swingSpeed(bar.power), Math.sqrt(2 * SWING.brakeAccel * left) + 1);
    accel = w > bar.w ? SWING.driveAccel : SWING.brakeAccel;
    if (left < 0.03) {
      bar.mode = 3;
      bar.timer = 0;
    }
  } else if (bar.mode === 1) {
    const u = Math.min(1, bar.timer / SWING.windTime);
    const back = -(SWING.windStart + (SWING.windFull - SWING.windStart) * u);
    w = clamp(approach(back - bar.a, accel, 60), SWING.windSpeed);
  } else if (bar.mode === 3) {
    w = clamp(approach(swingEnd(bar.power) - bar.a, accel, 60), SWING.returnSpeed);
    accel = SWING.brakeAccel;
  } else if (bar.mode === 4 || bar.mode === 5) {
    // Slowly, and with a light hand: what it presses on can push back.
    const goal = bar.mode === 4 ? TILT.angle : 0;
    accel = TILT.accel;
    w = clamp(approach(goal - bar.a, accel, 30), TILT.speed);
    if (bar.mode === 5 && Math.abs(bar.a) < 0.02) bar.mode = 0;
  } else if (bar.mode === 6) {
    w = clamp(approach(LIFTED - bar.a, accel, 60), SWING.returnSpeed);
  } else {
    w = clamp(approach(-bar.a, accel, 60), SWING.returnSpeed);
  }
  bar.w += clamp((w - bar.w) / Math.max(h, 0.001), accel) * h;
  bar.a += bar.w * h;
  const stop = bar.a > 0 ? SWING.frontStop : SWING.backStop;
  if (Math.abs(bar.a) > stop) {
    const speed = Math.abs(bar.w) * PLAYER_RADIUS;
    bar.a = Math.sign(bar.a) * stop;
    if (bar.a * bar.w > 0) bar.w *= -SWING.stopBounce;
    if (speed > 0.15) events?.push({ type: 'stop', strength: speed, t, bar: i });
  }
}

/** Roughly where the boots are, for the loudness of a stop. */
const PLAYER_RADIUS = 0.066;
