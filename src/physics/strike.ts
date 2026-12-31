import { CUE } from './config';
import { clamp, createRng, dcos, dsin } from './dmath';
import type { TableSpec } from './table';
import type { Ball, Shot } from './types';

export const tipOffset = (s: Pick<Shot, 'side' | 'top'>): number =>
  Math.sqrt(s.side * s.side + s.top * s.top);

export const safeOffset = (chalk: number): number =>
  CUE.safeOffsetEmpty + (CUE.safeOffsetFull - CUE.safeOffsetEmpty) * clamp(chalk, 0, 1);

export function miscueChance(shot: Pick<Shot, 'side' | 'top'>, chalk: number): number {
  return clamp((tipOffset(shot) - safeOffset(chalk)) / CUE.miscueRange, 0, 1);
}

export function rollMiscue(shot: Shot, chalk: number, seed: number): boolean {
  return createRng(seed)() < miscueChance(shot, chalk);
}

export function wearChalk(chalk: number, shot: Shot): number {
  const wear =
    CUE.chalkWearBase + CUE.chalkWearPower * shot.power + CUE.chalkWearOffset * tipOffset(shot);
  return Math.max(0, chalk - wear);
}

/** Keeps every value inside what the cue can physically do. */
export function sanitizeShot(s: Shot): Shot {
  const off = tipOffset(s);
  const k = off > CUE.maxOffset ? CUE.maxOffset / off : 1;
  return {
    angle: s.angle,
    power: clamp(s.power, 0, 1),
    side: s.side * k,
    top: s.top * k,
    elevation: clamp(s.elevation, 0, CUE.maxElevation),
  };
}

/** Cue-ball speed of a centre hit, 0 to 1 of the power scale: fine control in the lower half. */
export const strikeSpeed = (power: number): number =>
  CUE.maxBallSpeed * power * (CUE.softPower + (1 - CUE.softPower) * Math.sqrt(power));

/** The power whose centre hit gives this speed. */
export function powerFor(speed: number): number {
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 30; i++) {
    const mid = (lo + hi) / 2;
    if (strikeSpeed(mid) < speed) lo = mid;
    else hi = mid;
  }
  return hi;
}

/** Ball speed over cue speed with a real tip (Alciatore TP A.30): off-centre hits are weaker. */
function tipGain(offset2: number, massRatio: number): number {
  const spin = 1 + 2.5 * offset2;
  const kept = CUE.efficiency - ((1 - CUE.efficiency) / massRatio) * spin;
  return (1 + Math.sqrt(Math.max(0, kept))) / (1 + massRatio + 2.5 * offset2);
}

/** Sets the cue ball moving. `miscueSeed` is given only when the shot is a miscue. */
export function strike(ball: Ball, input: Shot, spec: TableSpec, miscueSeed?: number): void {
  const s = sanitizeShot(input);
  const R = spec.ballRadius;
  let { angle, side, top } = s;
  let centreSpeed = strikeSpeed(s.power);
  if (miscueSeed !== undefined) {
    const rng = createRng(miscueSeed ^ 0x5bd1e995);
    angle += (rng() < 0.5 ? -1 : 1) * (0.08 + 0.2 * rng());
    centreSpeed *= 0.2 + 0.15 * rng();
    side *= 0.3;
    top *= 0.3;
  }
  angle += CUE.squirt * side;

  const off2 = side * side + top * top;
  const m = spec.ballMass / CUE.mass;
  const v = (centreSpeed * tipGain(off2, m)) / tipGain(0, m);
  const ca = dcos(angle);
  const sa = dsin(angle);
  const ce = dcos(s.elevation);
  const se = dsin(s.elevation);

  ball.vx = v * ca * ce;
  ball.vy = v * sa * ce;
  ball.vz = -v * se;
  // ω = r × J / I, with r = R(side·right + top·up) and J = m·v·d.
  const k = (2.5 * v) / R;
  // The tilt of the spin axis is what makes the ball curve.
  const tilt = Math.max(se, dsin(CUE.restElevation));
  ball.wx = k * (side * ca * tilt - top * sa);
  ball.wy = k * (side * sa * tilt + top * ca);
  ball.wz = k * side * ce;
}
