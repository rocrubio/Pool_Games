import { Vector3, type Group } from 'three';
import type { Level } from '../bots/level';
import { hash, lerp } from './maths';
import { makeModel, REST } from './model';
import {
  blink,
  clampLook,
  ease,
  EYE_PITCH,
  EYE_YAW,
  glance,
  lookAngles,
  reaction,
  REACTION,
} from './motion';

export { portrait } from './studio';

export interface Figure {
  readonly group: Group;
  /** Breathing, blinking and looking about. `t` in seconds. */
  update(t: number, dt: number): void;
  /** Turns the head towards a point in world space, or back to idling. */
  lookAt(p: { x: number; y: number; z: number } | undefined): void;
  /** A short reaction. */
  react(mood: 'happy' | 'sad'): void;
}

/** Fineness of the people in the room: 6 to 9 thousand triangles each. */
const ROOM = 0.76;

/** A whole person, feet at the origin, facing +z, 1.62 to 1.85 m tall. */
export function makeFigure(level: Level): Figure {
  const { group, person, pose } = makeModel(level, ROOM);
  const { habit, headAt, seed } = person;
  const eyes = new Vector3();
  const head = { yaw: 0, pitch: 0 };
  const gaze = { yaw: 0, pitch: 0 };
  let target: Vector3 | undefined;
  let mood: 'happy' | 'sad' = 'happy';
  let since = REACTION + 1;
  pose(REST);

  const wanted = (t: number): { yaw: number; pitch: number } => {
    if (target) {
      group.updateWorldMatrix(true, false);
      group.worldToLocal(eyes.copy(target));
      return lookAngles(eyes.x - headAt[0], eyes.y - headAt[1], eyes.z - headAt[2]);
    }
    const g = glance(t, seed);
    const down = habit.glancesDown && hash(Math.floor(t / 7), seed + 9) < 0.5;
    return down ? { yaw: -0.22, pitch: -0.36 } : g;
  };

  return {
    group,
    update(t, dt) {
      since += dt;
      const goal = wanted(t);
      // The eyes jump first and the head follows most of the way.
      head.yaw = ease(head.yaw, goal.yaw * 0.78, 3.2, dt);
      head.pitch = ease(head.pitch, goal.pitch * 0.7, 3.2, dt);
      const rest = clampLook(goal.yaw - head.yaw, goal.pitch - head.pitch, EYE_YAW, EYE_PITCH);
      gaze.yaw = ease(gaze.yaw, rest.yaw, 16, dt);
      gaze.pitch = ease(gaze.pitch, rest.pitch, 16, dt);

      const k = reaction(since);
      const happy = mood === 'happy' ? k : 0;
      const sad = mood === 'sad' ? k : 0;
      const nod = habit.nod ? 0.045 * Math.sin(t * habit.nod * Math.PI * 2) : 0;
      const p = seed * 1.7;
      pose({
        yaw: head.yaw + 0.012 * Math.sin(t * 0.43 + p) + sad * 0.16 * Math.sin(since * 11),
        pitch: head.pitch + nod * (1 - k) + happy * 0.09 * Math.sin(since * 9) - sad * 0.12,
        roll: 0.025 * Math.sin(t * 0.31 + p) + nod * 0.4,
        eyeYaw: gaze.yaw,
        eyePitch: gaze.pitch,
        lids: Math.max(blink(t, seed), sad * 0.25, 0.05),
        smile: 0.12 + happy * 0.85 - sad,
        brows: [happy * 0.8, happy * 0.8],
        worry: sad,
        breath: Math.sin(t * 1.55 + p),
        sway: Math.sin(t * 0.37 + p) * 0.7 + 0.3 * Math.sin(t * 0.83),
        tap: habit.tap === undefined ? 0 : tapping(t),
        fist: happy * lerp(0.85, 1, 0.5 + 0.5 * Math.cos(since * 14)),
      });
    },
    lookAt(p) {
      target = p ? new Vector3(p.x, p.y, p.z) : undefined;
    },
    react(m) {
      mood = m;
      since = 0;
    },
  };
}

/** A drummer's fingers: ta, ta-ta, rest. */
function tapping(t: number): number {
  const beat = (t * 2.1) % 4;
  return [0, 1, 1.5, 3].some((b) => beat >= b && beat < b + 0.2) ? 0 : 1;
}
