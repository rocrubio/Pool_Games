/** Every tunable physical value. SI units. Sources: Alciatore's property tables, Mathavan. */
export const PHYSICS = {
  gravity: 9.81,
  /** Angular slowing of side spin, rad/s²: while travelling, and when only spinning in place. */
  spinDecay: 12,
  spinDecayInPlace: 40,
  /** Two balls bounce off each other a little less when they meet hard. */
  ballRestitution: 0.965,
  ballRestitutionLoss: 0.004,
  ballRestitutionMin: 0.9,
  /** Friction between two balls: base + extra · exp(-fade · slip speed). */
  ballFriction: 0.00995,
  ballFrictionExtra: 0.108,
  ballFrictionFade: 1.088,
  /** Hertz contact stiffness between two balls, N/m^1.5. */
  ballStiffness: 5.2e8,
  slateRestitution: 0.5,
  pocketRestitution: 0.2,
  /** Share of the back-wall impact speed turned downwards by the pocket liner. */
  pocketDeflection: 0.4,
  /** How far a pocketed ball falls before it comes to rest. */
  pocketDepth: 0.14,
} as const;

export interface Surface {
  slidingFriction: number;
  rollingFriction: number;
  /** Share of the squeeze speed the rubber gives back, what it loses per m/s, and its floor. */
  cushionRestitution: number;
  cushionRestitutionLoss: number;
  cushionRestitutionMin: number;
  cushionFriction: number;
  /** Cushion nose height as a fraction of ball diameter. */
  noseHeight: number;
}

export const SURFACES: Record<'pool' | 'snooker', Surface> = {
  pool: {
    slidingFriction: 0.2,
    rollingFriction: 0.01,
    cushionRestitution: 0.8,
    cushionRestitutionLoss: 0.02,
    cushionRestitutionMin: 0.62,
    cushionFriction: 0.17,
    noseHeight: 0.635,
  },
  snooker: {
    slidingFriction: 0.212,
    rollingFriction: 0.0127,
    cushionRestitution: 1,
    cushionRestitutionLoss: 0.03,
    cushionRestitutionMin: 0.6,
    cushionFriction: 0.14,
    noseHeight: 0.7,
  },
};

export const CUE = {
  mass: 0.54,
  /** Share of the energy a leather tip passes on. */
  efficiency: 0.87,
  /** Cue-ball speed of a centre hit at full power. */
  maxBallSpeed: 9.6,
  /** Share of the power scale that is linear, which gives feel to the softest shots. */
  softPower: 0.1,
  /** Sideways deflection (rad) per unit of tip offset. */
  squirt: 0.07,
  /** A cue is never quite level: its butt clears the rail, so side always curves a little. */
  restElevation: (2.5 * Math.PI) / 180,
  /** Largest tip offset the player can choose, as a fraction of ball radius. */
  maxOffset: 0.6,
  safeOffsetFull: 0.5,
  safeOffsetEmpty: 0.2,
  /** Offset past the safe limit at which a miscue becomes certain. */
  miscueRange: 0.2,
  maxElevation: (85 * Math.PI) / 180,
  chalkWearBase: 0.03,
  chalkWearPower: 0.07,
  chalkWearOffset: 0.08,
} as const;

export const SOLVER = {
  maxTravel: 0.004,
  maxDt: 0.002,
  /** Extra distance at which two balls are watched as a pair. */
  nearMargin: 0.05,
  frameInterval: 1 / 120,
  contactEps: 1e-6,
  minApproach: 1e-5,
  frozenEps: 1e-5,
  /** Balls closer than this share one impact, if the gap closes within `clusterWait` seconds. */
  clusterEps: 2e-4,
  clusterWait: 1e-4,
  clusterDt: 2e-6,
  clusterMaxSteps: 2000,
  maxTime: 60,
} as const;
