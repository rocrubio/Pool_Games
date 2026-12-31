import { around } from './around';

/** Where the bridge hand goes for one shot. */
export interface BridgeSpot {
  /** Distance behind the middle of the cue ball, along the shot. */
  distance: number;
  /** How far the hand turns round the shaft, radians. */
  turn: number;
  /** Height of what it rests on. */
  ground: number;
}

const DISTANCES = [0.215, 0.2, 0.185, 0.17, 0.155, 0.14, 0.125, 0.11, 0.23, 0.25, 0.27, 0.29, 0.32];
const TURNS = [0, 0.28, -0.24];
/** Points of the hand that touch down: ahead of the shaft's support and to its right. */
const TOUCH = [
  [0.084, -0.011],
  [0.096, -0.05],
  [0.078, -0.09],
  [0.042, -0.12],
  [-0.02, 0.004],
  [-0.09, -0.04],
  [-0.095, -0.085],
  [-0.17, -0.09],
] as const;
/** Fingers and palm as fat lines, for keeping off the balls. */
const LIMBS = [
  [-0.09, -0.062, 0.0, -0.04, 0.034],
  [0.0, -0.017, 0.076, -0.011, 0.009],
  [0.005, -0.038, 0.088, -0.05, 0.009],
  [0.004, -0.058, 0.07, -0.09, 0.009],
  [-0.007, -0.076, 0.036, -0.118, 0.008],
  [-0.03, 0.0, 0.03, 0.017, 0.012],
  [-0.09, -0.05, -0.36, -0.13, 0.045],
] as const;

type Surface = 'bed' | 'rail' | 'air';

function surface(x: number, y: number): Surface {
  const t = around.table;
  if (!t) return 'bed';
  const { cushionDepth, railWidth } = t.spec;
  const over = Math.max(Math.abs(x) - t.halfL, Math.abs(y) - t.halfW);
  if (over < -0.004) return 'bed';
  return over < cushionDepth + railWidth ? 'rail' : 'air';
}

/** The most comfortable place that touches no ball, or nothing if there is none. */
export function findBridge(
  cue: { x: number; y: number },
  angle: number,
  /** Height of the shaft at a distance behind the ball. */
  shaft: (distance: number) => number,
): BridgeSpot | undefined {
  const [c, s] = [Math.cos(angle), Math.sin(angle)];
  let best: BridgeSpot | undefined;
  let least = Infinity;
  for (const distance of DISTANCES) {
    const h = shaft(distance);
    // Fingers reach less far ahead when they stand up.
    const flat = 1 - 0.55 * Math.min(1, Math.max(0, (h - 0.036) / 0.054));
    const [vx, vy] = [cue.x - c * distance, cue.y - s * distance];
    for (const turn of TURNS) {
      const [cc, ss] = [Math.cos(angle + turn), Math.sin(angle + turn)];
      const ahead = (f: number) => (f > 0 ? flat : 1);
      const at = (f: number, r: number) =>
        [vx + cc * f * ahead(f) + ss * r, vy + ss * f * ahead(f) - cc * r] as const;
      const touch = TOUCH.map(([f, r]) => surface(...at(f, r)));
      const rail = touch.filter((k) => k === 'rail').length;
      const air = touch.filter((k) => k === 'air').length;
      const mixed = rail > 0 && rail + air < touch.length;
      const ground = rail > 0 ? around.railTop : 0;
      const cost =
        Math.max(0, h - ground - 0.09) * 6 +
        Math.abs(distance - 0.215) * 2 +
        Math.abs(turn) * 0.35 +
        (mixed ? 0.12 + 0.03 * (touch.length - rail) : 0) +
        air * 0.03;
      if (cost >= least || hitsBall(at)) continue;
      least = cost;
      best = { distance, turn, ground };
    }
  }
  return best;
}

function hitsBall(at: (f: number, r: number) => readonly [number, number]): boolean {
  for (const b of around.balls) {
    if (!b.visible) continue;
    const [x, y] = [b.position.x, -b.position.z];
    for (const [f0, r0, f1, r1, w] of LIMBS) {
      const [ax, ay] = at(f0, r0);
      const [bx, by] = at(f1, r1);
      const [dx, dy] = [bx - ax, by - ay];
      const k = ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy);
      const t = Math.min(1, Math.max(0, k));
      if (Math.hypot(x - ax - dx * t, y - ay - dy * t) < w + around.radius) return true;
    }
  }
  return false;
}
