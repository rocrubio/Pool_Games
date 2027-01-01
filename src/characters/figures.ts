import { Vector3, type Group, type Object3D } from 'three';
import type { Level } from '../bots/level';
import easy from './portraits/easy.webp';
import fair from './portraits/fair.webp';
import hard from './portraits/hard.webp';
import medium from './portraits/medium.webp';
import strong from './portraits/strong.webp';
import { avatarPerson } from './avatar';
import { HEIGHT, type AvatarLook } from './look';
import { hash, lerp } from './maths';
import { makeModel, REST, type Pose } from './model';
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
  tapping,
} from './motion';

const PORTRAITS: Record<Level, string> = { easy, fair, medium, strong, hard };

/** Head-and-shoulders picture for a card, painted beforehand by `scripts/portraits.mjs`. */
export const portrait = (level: Level): Promise<string> => Promise.resolve(PORTRAITS[level]);

export interface Figure {
  readonly group: Group;
  /** What a player does with arms and legs; the regulars never leave their spot. */
  readonly act: Act;
  /** The right hand, for things to carry. */
  readonly hand: Object3D;
  /** Breathing, blinking and looking about. `t` in seconds. */
  update(t: number, dt: number): void;
  /** Turns the head towards a point in world space, or back to idling. */
  lookAt(p: { x: number; y: number; z: number } | undefined): void;
  /** A short reaction. */
  react(mood: 'happy' | 'sad'): void;
  dispose(): void;
}

export type Act = Pick<Pose, 'stride' | 'gait' | 'bend' | 'hold' | 'cue' | 'grips'>;

/** Fineness of the people in the room: 8 to 12 thousand triangles each. */
const ROOM = 0.76;

/** A whole person, feet at the origin, facing +z, 1.62 to 1.85 m tall. */
export function makeFigure(who: Level | AvatarLook): Figure {
  const own = typeof who !== 'string';
  const { group, person, pose, hand, dispose } = makeModel(own ? avatarPerson(who) : who, ROOM);
  if (own) group.scale.setScalar(HEIGHT[who.height]);
  const act: Act = { stride: 0, gait: 0, bend: 0, hold: 0 };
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
    act,
    hand,
    dispose,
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
        ...act,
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
