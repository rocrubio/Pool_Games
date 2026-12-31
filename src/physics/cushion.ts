/**
 * Ball against cushion, after Mathavan, Jackson and Parkin (2010): the push of the rubber is
 * added in small portions while the ball slips on the cushion and on the cloth at the same
 * time. That is what makes roll, draw and side matter after the rail.
 */
export interface CushionBody {
  /** Along the cushion, towards it, and up. Velocities, then spin times radius. */
  x: number;
  y: number;
  z: number;
  wx: number;
  wy: number;
  wz: number;
}

export interface CushionLaw {
  /** Share of the squeeze speed given back (energetic restitution). */
  restitution: number;
  cushionFriction: number;
  clothFriction: number;
  /** Sine of the contact's height angle above the ball's centre. */
  sin: number;
  /** The ball is held down by the cloth. */
  grounded: boolean;
}

const STEPS = 24;
const MAX_STEPS = STEPS * 12;

/** One small portion `p` of push (per unit of mass), with the friction it allows. */
function push(b: CushionBody, law: CushionLaw, cos: number, p: number): void {
  const { sin, grounded } = law;
  const sx = b.x + b.wy * sin - b.wz * cos;
  const sy = -b.y * sin + b.z * cos + b.wx;
  const slip = Math.sqrt(sx * sx + sy * sy);
  const f = slip > 1e-9 ? Math.min(law.cushionFriction * p, (2 / 7) * slip) / slip : 0;
  const fx = f * sx;
  const fy = f * sy;

  b.x -= fx;
  b.y -= p * cos - fy * sin;
  b.wx -= 2.5 * fy;
  b.wy -= 2.5 * fx * sin;
  b.wz += 2.5 * fx * cos;
  const down = p * sin + fy * cos;
  if (!grounded) {
    b.z -= down;
    return;
  }
  if (down <= 0) return;
  const cx = b.x - b.wy;
  const cy = b.y + b.wx;
  const skid = Math.sqrt(cx * cx + cy * cy);
  if (skid < 1e-9) return;
  const g = Math.min(law.clothFriction * down, (2 / 7) * skid) / skid;
  b.x -= g * cx;
  b.y -= g * cy;
  b.wx -= 2.5 * g * cy;
  b.wy += 2.5 * g * cx;
}

/** Changes `b` in place from the moment of touching to the moment of leaving. */
export function bounceOffCushion(b: CushionBody, law: CushionLaw): void {
  const cos = Math.sqrt(1 - law.sin * law.sin);
  const into = (): number => b.y * cos + b.z * law.sin;
  const p = into() / STEPS;
  if (p <= 0) return;

  let squeezed = 0;
  let n = 0;
  for (let v = into(); v > 0 && n < MAX_STEPS; n++) {
    push(b, law, cos, Math.min(p, v));
    const next = into();
    squeezed += (p * (v + Math.max(0, next))) / 2;
    v = next < p * 1e-3 ? 0 : next;
  }
  let left = law.restitution * law.restitution * squeezed;
  for (; left > 0 && n < MAX_STEPS; n++) {
    const v = -into();
    // The part of a portion that uses up the energy left: v·q + q²/2 = left.
    const q = Math.min(p, Math.sqrt(v * v + 2 * left) - v);
    push(b, law, cos, q);
    left -= (q * (v - into())) / 2;
    if (q < p) break;
  }
}
