import { BALL, BARS, DT } from './config';
import { applyInput, createBar } from './control';
import { stepPhysics, type StepResult } from './physics';
import type { SimEvent, SimInput, SimState } from './types';

/** A table at rest with no ball in play. */
export function createSim(): SimState {
  return {
    tick: 0,
    ball: { x: 0, y: 0, z: BALL.radius, vx: 0, vy: 0, vz: 0, wx: 0, wy: 0, wz: 0 },
    live: false,
    protect: -1,
    ghost: 0,
    bars: BARS.map(createBar),
    queue: [],
  };
}

export function copySim(s: SimState): SimState {
  return {
    ...s,
    ball: { ...s.ball },
    bars: s.bars.map((b) => ({ ...b })),
    queue: s.queue.map((i) => ({ ...i })),
  };
}

export const simTime = (s: SimState): number => s.tick * DT;

/** Puts a key change where it belongs in time. One from the past counts from the next step. */
export function queueInput(s: SimState, input: SimInput): void {
  if (!(input.bar >= 0 && input.bar < s.bars.length) || !Number.isFinite(input.t)) return;
  let at = s.queue.length;
  while (at > 0 && s.queue[at - 1]!.t > input.t) at--;
  s.queue.splice(at, 0, { ...input });
}

/** One fixed step: the key changes that are due, then hands, bars and ball. */
export function stepSim(s: SimState, events?: SimEvent[]): StepResult {
  const now = s.tick * DT + 1e-9;
  while (s.queue.length && s.queue[0]!.t <= now) {
    const input = s.queue.shift()!;
    applyInput(input.bar, s.bars[input.bar]!, input, events);
  }
  const result = stepPhysics(s, events);
  s.tick++;
  return result;
}

/** Steps on to the time `until`, in whole steps, whatever the pieces it is asked in. */
export function advanceSim(s: SimState, until: number, events?: SimEvent[]): void {
  while ((s.tick + 1) * DT <= until + 1e-9) stepSim(s, events);
}
