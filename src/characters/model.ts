import { Group, Skeleton, SkinnedMesh, Sphere, Vector3, type Bone } from 'three';
import type { Level } from '../bots/level';
import { bodyDistance, elbows } from './body';
import { buildEars, buildEyes, buildSkin, makeHead } from './head';
import { makeMaterial } from './material';
import { add, clamp, type V3 } from './maths';
import { REGULARS } from './people';
import type { Person } from './person';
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
};

export interface Model {
  group: Group;
  mesh: SkinnedMesh;
  person: Person;
  triangles: number;
  pose: (p: Pose) => void;
  dispose: () => void;
}

let material: ReturnType<typeof makeMaterial> | undefined;

/** Builds a person. `quality` 1 is for the room, about 3 for a close-up. */
export function makeModel(level: Level, quality: number): Model {
  const person = REGULARS[level];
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
  const bones = makeBones({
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
    dispose: () => {
      mesh.geometry.dispose();
      mesh.skeleton.dispose();
    },
  };
}

/** Where the fingers bend: at the knuckles of a hanging hand, otherwise at the wrist. */
function knuckle(person: Person, side: 0 | 1): V3 {
  const wrist = person.stance.wrist[side];
  return person.habit.fist?.side === side ? add(wrist, [0, -0.09, 0.01]) : wrist;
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
