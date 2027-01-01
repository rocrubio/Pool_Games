import { onBoard, type Point } from './board';
import { BULL_HEIGHT, LINE_DISTANCE } from './config';
import { landingOf, type Release } from './release';

const G = 9.81;
/** Speed towards the board, and where the dart leaves the hand (y from the bull). */
const SPEED = 6;
const START_Y = -0.11;
const START_X = 0;
/** How fast a dart that missed drops back off the wall. */
const BOUNCE = 0.35;

export interface DartPose {
  x: number;
  /** Up from the bull. The floor is at -BULL_HEIGHT. */
  y: number;
  /** Out from the face of the board towards the thrower. */
  z: number;
  /** Angle of the point above level and to the right, in radians, looking at the board. */
  pitch: number;
  yaw: number;
}

export interface Flight {
  /** Where it reaches the board. */
  readonly landing: Point;
  /** False if it misses the board and falls to the floor. */
  readonly stuck: boolean;
  /** Seconds to the board, and until the dart is still. */
  readonly hit: number;
  readonly duration: number;
  /** The dart `t` seconds after it left the hand; outside the flight it rests at an end. */
  at(t: number): DartPose;
}

/** The ballistic path of one throw, from the line to the board. */
export function flightOf(release: Release): Flight {
  const landing = landingOf(release);
  const stuck = onBoard(landing.x, landing.y);
  const hit = LINE_DISTANCE / SPEED;
  const vx = (landing.x - START_X) / hit;
  const vy = (landing.y - START_Y + (G * hit * hit) / 2) / hit;
  const fall = stuck ? 0 : Math.sqrt((2 * Math.max(0, landing.y + BULL_HEIGHT)) / G);
  const duration = hit + fall;
  const yaw = Math.atan2(vx, SPEED);
  const at = (t: number): DartPose => {
    const s = Math.min(Math.max(t, 0), duration);
    if (s <= hit) {
      return {
        x: START_X + vx * s,
        y: START_Y + vy * s - (G * s * s) / 2,
        z: LINE_DISTANCE - SPEED * s,
        pitch: Math.atan2(vy - G * s, SPEED),
        yaw,
      };
    }
    const d = s - hit;
    const pitch = Math.atan2(vy - G * hit, SPEED);
    return {
      x: landing.x,
      y: Math.max(-BULL_HEIGHT, landing.y - (G * d * d) / 2),
      z: BOUNCE * d,
      // It tips point down as it falls.
      pitch: pitch + (-Math.PI / 2 - pitch) * (d / fall),
      yaw,
    };
  };
  return { landing, stuck, hit, duration, at };
}
