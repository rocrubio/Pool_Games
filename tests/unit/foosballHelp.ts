import {
  advanceSim,
  BALL,
  createSim,
  queueInput,
  simTime,
  type BarKey,
  type SimEvent,
  type SimState,
} from '../../src/foosball';

/** A table with the ball lying in play. */
export function table(x = 0, y = 0, vx = 0, vy = 0): SimState {
  const s = createSim();
  s.live = true;
  Object.assign(s.ball, { x, y, vx, vy });
  // Already rolling, not sliding.
  s.ball.wx = -vy / BALL.radius;
  s.ball.wy = vx / BALL.radius;
  return s;
}

export function key(
  s: SimState,
  bar: number,
  k: BarKey,
  down: boolean,
  t = simTime(s),
  fine = false,
): void {
  queueInput(s, { t, bar, key: k, down, fine });
}

/** Runs on for `seconds` and returns what happened. */
export function run(s: SimState, seconds: number): SimEvent[] {
  const events: SimEvent[] = [];
  advanceSim(s, simTime(s) + seconds, events);
  return events;
}

export const speed = (s: SimState): number => Math.hypot(s.ball.vx, s.ball.vy, s.ball.vz);
