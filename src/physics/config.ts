/** Every tunable physical value. SI units. */
export const PHYSICS = {
  gravity: 9.81,
  slidingFriction: 0.2,
  rollingFriction: 0.01,
  /** Angular deceleration of a ball spinning in place, rad/s². */
  spinDecay: 10,
  ballRestitution: 0.95,
  ballFriction: 0.06,
  cushionRestitution: 0.85,
  /** Restitution lost per m/s of normal speed, and its floor. */
  cushionRestitutionLoss: 0.04,
  cushionRestitutionMin: 0.5,
  cushionFriction: 0.18,
  /** Hertz contact stiffness between two balls, N/m^1.5. */
  ballStiffness: 5.2e8,
  slateRestitution: 0.5,
  pocketRestitution: 0.2,
  /** Share of the back-wall impact speed turned downwards by the pocket liner. */
  pocketDeflection: 0.4,
  /** Cushion nose height as a fraction of ball diameter. */
  noseHeight: 0.635,
} as const;

export const CUE = {
  mass: 0.54,
  restitution: 0.75,
  maxSpeed: 8.5,
  /** Sideways deflection (rad) per unit of tip offset. */
  squirt: 0.05,
  /** Largest tip offset the player can choose, as a fraction of ball radius. */
  maxOffset: 0.7,
  safeOffsetFull: 0.5,
  safeOffsetEmpty: 0.2,
  /** Offset past the safe limit at which a miscue becomes certain. */
  miscueRange: 0.3,
  maxElevation: (85 * Math.PI) / 180,
  chalkWearBase: 0.03,
  chalkWearPower: 0.07,
  chalkWearOffset: 0.08,
} as const;

export const SOLVER = {
  maxTravel: 0.004,
  maxDt: 0.002,
  frameInterval: 1 / 120,
  contactEps: 1e-6,
  minApproach: 1e-5,
  frozenEps: 1e-5,
  /** Balls closer than this share one impact. */
  clusterEps: 2e-5,
  clusterDt: 2e-6,
  clusterMaxSteps: 2000,
  maxTime: 60,
} as const;
