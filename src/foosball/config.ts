/**
 * Every dimension and physical value of the foosball table. SI units, angles in radians.
 * x runs along the table (side 0 defends -x, side 1 defends +x), y across it, z up from the floor.
 */
const DEG = Math.PI / 180;

/** Length of one fixed simulation step, seconds. */
export const DT = 0.001;
export const GRAVITY = 9.81;

export const TABLE = {
  length: 1.2,
  width: 0.7,
  outerLength: 1.5,
  outerWidth: 0.9,
  playHeight: 0.9,
  wallHeight: 0.16,
  /** The floor rises towards the four corners: within this distance of one, up to this height. */
  cornerRadius: 0.15,
  cornerRise: 0.018,
  /** Midway between two bars the floor is a hair higher, so a ball does not come to rest there. */
  crownRise: 0.0012,
  crownHalfWidth: 0.025,
} as const;

export const GOAL = {
  width: 0.205,
  height: 0.072,
  /** The box behind the mouth: how far back it goes and how far the ball drops in it. */
  depth: 0.09,
  drop: 0.055,
  postRadius: 0.005,
  /** Below this height inside the box the ball cannot be coming out any more. */
  scoredBelow: -0.01,
} as const;

export const BALL = { radius: 0.017, mass: 0.024 } as const;

export const FLOOR = {
  restitution: 0.55,
  restitutionLoss: 0.05,
  restitutionMin: 0.25,
  friction: 0.22,
  rollingFriction: 0.012,
  /** Spin about the vertical dies at this rate, rad/s². */
  spinDecay: 25,
} as const;

export const WALL = {
  restitution: 0.75,
  restitutionLoss: 0.025,
  restitutionMin: 0.45,
  friction: 0.1,
} as const;

/** The padded back of the goal box swallows the shot and its spin and sends it down. */
export const NET = { restitution: 0.22, downShare: 0.14, spinKept: 0.2 } as const;

export const PLAYER_CONTACT = {
  restitution: 0.65,
  restitutionLoss: 0.018,
  restitutionMin: 0.42,
  friction: 0.22,
} as const;

/** Slower than this a contact does not bounce. */
export const REST_SPEED = 0.18;

export type Role = 0 | 1 | 2 | 3;
export const KEEPER = 0;
export const DEFENCE = 1;
export const MIDFIELD = 2;
export const ATTACK = 3;
export type Side = 0 | 1;

export interface RoleSpec {
  players: number;
  /** Distance between two players on the bar. */
  spacing: number;
  /** From one end stop to the other. */
  travel: number;
  /** Fastest slide, m/s. */
  speed: number;
  /** Of bar, handle, players and the hand on it: kg and kg·m². */
  mass: number;
  inertia: number;
}

/** Keeper, defence, midfield, attack. Each bar's outer players reach the walls at its stops. */
export const ROLES: readonly RoleSpec[] = [
  { players: 1, spacing: 0, travel: 0.655, speed: 3.5, mass: 1.7, inertia: 0.001 },
  { players: 3, spacing: 0.2275, travel: 0.2, speed: 1.5, mass: 1.9, inertia: 0.0012 },
  { players: 3, spacing: 0.2275, travel: 0.2, speed: 1.5, mass: 1.9, inertia: 0.0012 },
  { players: 4, spacing: 0.165, travel: 0.16, speed: 1.5, mass: 2, inertia: 0.0013 },
];

export interface BarSpec {
  side: Side;
  role: Role;
  x: number;
}

/** The eight bars from -x to +x. */
export const BARS: readonly BarSpec[] = (
  [
    [0, 0],
    [0, 1],
    [1, 3],
    [0, 2],
    [1, 2],
    [0, 3],
    [1, 1],
    [1, 0],
  ] as const
).map(([side, role], i) => ({ side, role, x: (i - 3.5) * 0.15 }));

export const barIndex = (side: Side, role: Role): number =>
  BARS.findIndex((b) => b.side === side && b.role === role);

/** +1 if the side attacks towards +x. "Up" (away from the player) is +y for it too. */
export const forwardOf = (side: Side): 1 | -1 => (side === 0 ? 1 : -1);

export const SLIDE = {
  /** What one tap moves; Shift divides taps and speed. */
  tapStep: 0.004,
  fineFactor: 4,
  /** A key held longer than this starts the bar running, and it takes `ramp` to reach full speed. */
  hold: 0.09,
  ramp: 0.08,
  /** What hand and arm can push, as an acceleration of the bar, m/s². */
  maxAccel: 160,
  /** Running into a stop the command goes this far past it, so that the rubber is hit. */
  overrun: 0.004,
  stopBounce: 0.25,
} as const;

export const SWING = {
  axisHeight: 0.086,
  /** Back angle reached at once, and after `windTime` of holding. */
  windStart: 8 * DEG,
  windFull: 100 * DEG,
  windTime: 0.6,
  windSpeed: 14,
  /** A release before this is a soft touch. */
  tapTime: 0.12,
  /** Angular speed of the swing, rad/s, and how strength grows with the winding time. */
  tapSpeed: 7.5,
  fullSpeed: 112,
  curve: 1.25,
  /** Where the swing ends: a tap, and a full shot. */
  tapEnd: 25 * DEG,
  fullEnd: 88 * DEG,
  followTime: 0.12,
  /** Angular accelerations the wrist can give, rad/s²: holding, swinging and braking. */
  holdAccel: 1500,
  driveAccel: 4200,
  brakeAccel: 9000,
  returnSpeed: 9,
  /** Hard stops, so a bar never spins. */
  backStop: 105 * DEG,
  frontStop: 95 * DEG,
  stopBounce: 0.2,
} as const;

/** Space and a shoot key: the players tipped forward, to hold the ball under a foot. */
export const TILT = {
  angle: 34 * DEG,
  /** rad/s, and the angular acceleration the hand presses with, rad/s². */
  speed: 1.5,
  accel: 250,
  /** How fast a tipped bar slides, m/s and m/s². */
  slideSpeed: 0.08,
  slideAccel: 0.2,
} as const;

export const RULES = {
  goals: [3, 5, 7],
  games: [1, 3],
  /** Seconds before a ball rolls in, and between two games. */
  rollInDelay: 1.5,
  gameBreak: 4,
  countdown: 3,
  /** The ball must stay in the box this long to count. */
  goalSettle: 0.25,
  stillSpeed: 0.02,
  deadStill: 3,
  deadOneBar: 15,
  /** A ball this far along the table from a bar can still be reached by its feet. */
  reach: 0.061,
  /** The kick-off ball: where it lies behind the bar, where it stops before the feet, how fast. */
  kickoffBehind: 0.085,
  kickoffAhead: 0.037,
  kickoffSpeed: 0.22,
} as const;
