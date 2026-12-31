import type { Finger, HandPlan, V } from './model';

const mix = (a: V, b: V, k: number): V => [
  a[0] + (b[0] - a[0]) * k,
  a[1] + (b[1] - a[1]) * k,
  a[2] + (b[2] - a[2]) * k,
];

/*
 * Bridge hand, left. x runs along the shot, y up from what the hand rests on, z to the right.
 * The shaft passes over x = z = 0, `h` above the ground.
 */
const FLAT: HandPlan = {
  wrist: [-84, 27, -50],
  arm: [-0.84, 0.46, -0.3],
  across: [-0.32, 0.12, 0.94],
  fingers: [
    { root: [-3, 30, -17], tip: [76, 8, -11], back: [0, 1, 0] },
    { root: [5, 32, -38], tip: [88, 8, -50], back: [0, 1, 0] },
    { root: [4, 29, -58], tip: [70, 8, -90], back: [0, 1, 0] },
    { root: [-7, 24, -76], tip: [36, 7, -118], back: [0, 1, 0] },
  ],
  thumb: {
    root: [-50, 22, -34],
    knuckle: [-22, 17, 0],
    joint: [7, 25, 16],
    tip: [29, 37, 17],
    back: [-0.3, 0.45, 0.85],
  },
};
const TALL: HandPlan = {
  wrist: [-84, 86, -50],
  arm: [-0.84, 0.1, -0.53],
  across: [-0.32, 0.1, 0.94],
  fingers: [
    { root: [-4, 84, -17], tip: [34, 8, -11], back: [0.8, 0.6, 0] },
    { root: [4, 88, -38], tip: [44, 8, -47], back: [0.8, 0.6, 0] },
    { root: [2, 83, -57], tip: [32, 8, -80], back: [0.8, 0.6, 0] },
    { root: [-7, 76, -74], tip: [8, 8, -94], back: [0.8, 0.6, 0] },
  ],
  thumb: {
    root: [-50, 78, -34],
    knuckle: [-22, 71, 0],
    joint: [7, 79, 16],
    tip: [28, 91, 17],
    back: [-0.3, 0.45, 0.85],
  },
};
const LOW = 36;
export const TALLEST = 90;

/** The bridge for a shaft `h` millimetres above the ground. */
export function bridgePlan(h: number): HandPlan {
  const k = (h - LOW) / (TALLEST - LOW);
  const m = (a: V, b: V) => mix(a, b, k);
  const [f, t] = [FLAT.thumb, TALL.thumb];
  return {
    wrist: m(FLAT.wrist, TALL.wrist),
    arm: m(FLAT.arm, TALL.arm),
    across: m(FLAT.across, TALL.across),
    fingers: FLAT.fingers.map((a, i): Finger => {
      const b = TALL.fingers[i]!;
      return { root: m(a.root, b.root), tip: m(a.tip, b.tip), back: m(a.back, b.back) };
    }) as unknown as HandPlan['fingers'],
    thumb: {
      root: m(f.root, t.root),
      knuckle: m(f.knuckle, t.knuckle),
      joint: m(f.joint, t.joint),
      tip: m(f.tip, t.tip),
      back: f.back,
    },
  };
}

/** Left fist round an upright cue. x right, y up the cue, z towards the eye. */
export const FIST: HandPlan = {
  wrist: [-80, -24, 20],
  arm: [-0.6, -0.72, 0.34],
  across: [-0.62, 0.74, 0.2],
  fingers: [
    { root: [-31, 28, -13], tip: [12, 25, 13], back: [0.5, 0, -0.86] },
    { root: [-32, 9, -15], tip: [13, 6, 13], back: [0.5, 0, -0.86] },
    { root: [-32, -10, -14], tip: [12, -12, 13], back: [0.5, 0, -0.86] },
    { root: [-31, -28, -10], tip: [10, -28, 13], back: [0.5, 0, -0.86] },
  ],
  thumb: {
    root: [-52, 0, 24],
    knuckle: [-30, 18, 25],
    joint: [-5, 33, 21],
    tip: [11, 48, 15],
    back: [0.1, 0.1, 1],
  },
};

/** Right hand with a cube of chalk between the fingertips. The cue tip comes from -x. */
export const PINCH: HandPlan = {
  wrist: [2, 40, 138],
  arm: [-0.42, 0.06, 0.9],
  across: [-0.78, -0.5, -0.35],
  fingers: [
    { root: [20, 45, 64], tip: [1, 18.5, 4], back: [0.3, 0.9, 0.2] },
    { root: [36, 38, 62], tip: [19, 6, 3], back: [0.8, 0.55, 0.2] },
    { root: [44, 21, 68], tip: [25, -5, 25], back: [0.95, 0.2, 0.2] },
    { root: [42, 3, 76], tip: [22, -14, 42], back: [0.95, -0.1, 0.2] },
  ],
  thumb: {
    root: [0, 12, 92],
    knuckle: [-5, -8, 60],
    joint: [-3, -22, 33],
    tip: [0, -19, 6],
    back: [0, -1, 0.1],
  },
};
