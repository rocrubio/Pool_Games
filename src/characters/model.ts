import { Group, Skeleton, SkinnedMesh, Sphere, Vector3, type Bone } from 'three';
import type { Level } from '../bots/level';
import { bodyDistance, elbows, legJoints } from './body';
import { buildEars, buildEyes, buildSkin, makeHead } from './head';
import { makeMaterial } from './material';
import { add, clamp, type V3 } from './maths';
import { REGULARS } from './people';
import type { Person } from './person';
import { reachCue, reachGrips, type CueHold, type Grips } from './reach';
import { BONE, makeBones } from './rig';
import { Sculptor } from './sculpt';

/** A person's posture, on top of how they stand by nature. Angles in radians. */
export interface Pose {
  yaw: number;
  pitch: number;
  roll: number;
  eyeYaw: number;
  eyePitch: number;
  /** 0 open, 1 shut. */
  lids: number;
  /** -1 grimace, 1 broad smile. */
  smile: number;
  /** Lift of each brow, and how far the inner ends rise (worry). */
  brows: readonly [number, number];
  worry: number;
  /** -1 to 1. */
  breath: number;
  sway: number;
  tap: number;
  fist: number;
  /** Walking: where in the stride, in radians, and how much of it. */
  stride: number;
  gait: number;
  /** 0 upright, 1 bent over the table with both arms out. */
  bend: number;
  /** 0 to 1: raises the right forearm, to hold or to drink. */
  hold: number;
  /** What the hands go to while bent over the table. */
  cue?: CueHold | undefined;
  /** What the hands hold while standing at the foosball table or the dart line. */
  grips?: Grips | undefined;
}

export const REST: Pose = {
  yaw: 0,
  pitch: 0,
  roll: 0,
  eyeYaw: 0,
  eyePitch: 0,
  lids: 0,
  smile: 0,
  brows: [0, 0],
  worry: 0,
  breath: 0,
  sway: 0,
  tap: 0,
  fist: 0,
  stride: 0,
  gait: 0,
  bend: 0,
  hold: 0,
};

export interface Model {
  group: Group;
  mesh: SkinnedMesh;
  person: Person;
  triangles: number;
  pose: (p: Pose) => void;
  /** The right hand, for things to carry. */
  hand: Bone;
  dispose: () => void;
}

let material: ReturnType<typeof makeMaterial> | undefined;

/** Builds a person, or one of the regulars. `quality` 1 is for the room, about 3 for a close-up. */
export function makeModel(who: Level | Person, quality: number): Model {
  const person = typeof who === 'string' ? REGULARS[who] : who;
  const { headAt, headSize, stance } = person;
  const head = makeHead(person.face);
  const s = new Sculptor(quality);
  s.place(headAt, headSize);
  buildSkin(s, head, person.tint);
  buildEyes(s, head);
  buildEars(s, head);
  person.hair(s, head);
  s.place([0, 0, 0], 1);
  person.body(s, head);
  const near = bodyDistance(stance, headAt, headSize, person.girth);
  s.shade((p, n) => {
    let open = 1;
    for (const t of [0.03, 0.09]) open -= 0.36 * (1 - clamp(near(add(p, n, t)) / t));
    return open;
  });

  const inHead = (p: V3): V3 => add(headAt, p, headSize);
  const { eye, mouth } = person.face;
  const pair = (x: number, y: number, z: number): [V3, V3] => [
    inHead([-x, y, z]),
    inHead([x, y, z]),
  ];
  const legs = person.legs ?? { top: stance.hips[1] - 0.05, r: [0.08, 0.06, 0.05] as const };
  const [right, left] = [legJoints(stance, legs, 0), legJoints(stance, legs, 1)];
  const bones = makeBones({
    hip: [right[0], left[0]],
    knee: [right[1], left[1]],
    hips: stance.hips,
    chest: stance.chest,
    neck: person.neckAt,
    head: add(headAt, [0, -0.45 * headSize, -0.1 * headSize]),
    eye: [inHead(head.eye[0]), inHead(head.eye[1])],
    brow: pair(eye.x, eye.y + eye.r * 1.5, 1),
    mouth: pair(mouth.w, mouth.y, 1),
    shoulder: stance.shoulder,
    elbow: elbows(stance),
    wrist: stance.wrist,
    knuckle: [knuckle(person, 0), knuckle(person, 1)],
  });
  material ??= makeMaterial();
  const mesh = new SkinnedMesh(s.build(), material);
  mesh.add(bones[0]!);
  mesh.bind(new Skeleton(bones));
  mesh.boundingSphere = new Sphere(new Vector3(0, 0.95, 0), 1.15);
  mesh.geometry.boundingSphere = mesh.boundingSphere;
  const group = new Group();
  group.add(mesh);
  return {
    group,
    mesh,
    person,
    triangles: s.triangles,
    pose: poser(bones, person),
    hand: bones[BONE.hand[0]]!,
    dispose: () => {
      mesh.geometry.dispose();
      mesh.skeleton.dispose();
    },
  };
}

/** Where the fingers bend: at the knuckles of a hanging hand, otherwise at the wrist. */
function knuckle(person: Person, side: 0 | 1): V3 {
  const wrist = person.stance.wrist[side];
  const own = person.habit.fist?.side === side || person.stance.walks;
  return own ? add(wrist, [0, -0.09, 0.01]) : wrist;
}

function poser(bones: readonly Bone[], person: Person): (p: Pose) => void {
  const home = bones.map((b) => b.position.clone());
  const bone = (i: number): Bone => bones[i]!;
  const shift = (i: number, x: number, y: number, z: number): void => {
    const h = home[i]!;
    bone(i).position.set(h.x + x, h.y + y, h.z + z);
  };
  const { eye } = person.face;
  const size = person.headSize;
  const fist = person.habit.fist;
  const rad = Math.PI / 180;
  return (p) => {
    bone(BONE.neck).rotation.set(-p.pitch * 0.35, p.yaw * 0.35, -p.roll * 0.4);
    bone(BONE.head).rotation.set(-p.pitch * 0.65, p.yaw * 0.65, -p.roll * 0.6);
    shift(BONE.hips, p.sway * 0.011, -Math.abs(p.sway) * 0.002, 0);
    bone(BONE.hips).rotation.set(0, p.sway * 0.02, -p.sway * 0.012);
    bone(BONE.chest).rotation.set(-p.breath * 0.006, 0, p.sway * 0.022);
    shift(BONE.chest, 0, p.breath * 0.0016, 0);
    bone(BONE.breath).scale.set(1 + p.breath * 0.012, 1, 1 + p.breath * 0.035);
    for (const side of [0, 1] as const) {
      const sign = side ? 1 : -1;
      bone(BONE.eye[side]).rotation.set(-p.eyePitch, p.eyeYaw, 0);
      const follow = clamp(-p.eyePitch, -0.2, 0.35) * 0.75;
      const shut = clamp(p.lids, -0.2, 1);
      const upper = shut * (eye.up + eye.low * 0.72) + follow * (1 - Math.max(0, shut));
      const cheer = Math.max(0, p.smile);
      const lower = shut * eye.low * 0.24 + cheer * 0.14;
      bone(BONE.upperLid[side]).rotation.set(upper, 0, 0);
      bone(BONE.lowerLid[side]).rotation.set(-lower, 0, 0);
      const brow = p.brows[side];
      shift(BONE.brow[side], 0, (brow * 0.11 + p.worry * 0.05) * size, 0);
      bone(BONE.brow[side]).rotation.set(0, 0, -sign * p.worry * 0.3);
      const up = p.smile > 0 ? p.smile * 0.115 : p.smile * 0.09;
      shift(BONE.mouth[side], sign * p.smile * 0.075 * size, up * size, -cheer * 0.035 * size);
      bone(BONE.finger[side]).rotation.set(0, 0, 0);
    }
    if (person.stance.walks) {
      limbs(bone, p);
      if (p.cue && p.bend > 0.001) reachCue(bone, home, p.cue, p.bend);
      else if (p.grips) reachGrips(bone, home, p.grips);
    }
    if (person.habit.tap !== undefined)
      bone(BONE.finger[person.habit.tap]).rotation.x = -p.tap * 0.22;
    if (fist) {
      const k = p.fist * rad;
      bone(BONE.arm[fist.side]).rotation.set(fist.arm[0] * k, fist.arm[1] * k, fist.arm[2] * k);
      bone(BONE.finger[fist.side]).rotation.set(0, 0, (fist.side ? -92 : 92) * k);
      bone(BONE.fore[fist.side]).rotation.set(fist.fore[0] * k, fist.fore[1] * k, fist.fore[2] * k);
    }
  };
}

/** Legs and arms of somebody who can walk, bend over a table and hold a glass. */
function limbs(bone: (i: number) => Bone, p: Pose): void {
  for (const side of [0, 1] as const) {
    const swing = Math.sin(p.stride + side * Math.PI);
    const lift = Math.max(0, Math.cos(p.stride + side * Math.PI));
    // Bent over, the left foot stands in front with a soft knee.
    const step = p.bend * (side ? 0.27 : -0.1);
    bone(BONE.thigh[side]).rotation.set(-0.46 * p.gait * swing - step, 0, 0);
    bone(BONE.shin[side]).rotation.set(
      0.1 * p.gait + 0.75 * p.gait * lift + Math.max(0, step),
      0,
      0,
    );
    const free = side ? 1 : 1 - p.hold;
    const arm =
      0.42 * p.gait * swing * free - p.bend * (side ? 1.9 : 0.5) - 0.3 * p.hold * (1 - side);
    bone(BONE.arm[side]).rotation.set(arm, 0, 0);
    const fore = -0.25 * p.gait * free - p.bend * (side ? 0.1 : 1.4) - 1.45 * p.hold * (1 - side);
    bone(BONE.fore[side]).rotation.set(fore, 0, 0);
    bone(BONE.hand[side]).rotation.set(0, 0, 0);
  }
  // The left shoulder goes ahead, and the face looks along the cue again.
  bone(BONE.hips).position.z -= 0.05 * p.bend;
  bone(BONE.hips).rotation.x = 0.82 * p.bend;
  bone(BONE.hips).rotation.y -= 0.16 * p.bend;
  bone(BONE.chest).rotation.x += 0.38 * p.bend;
  bone(BONE.chest).rotation.y -= 0.3 * p.bend;
  for (const i of [BONE.neck, BONE.head]) {
    bone(i).rotation.x -= 0.5 * p.bend;
    bone(i).rotation.y += 0.2 * p.bend;
  }
}
