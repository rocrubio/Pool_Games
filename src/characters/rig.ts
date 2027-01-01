import { Bone } from 'three';
import type { V3 } from './maths';

/** Pairs are [their right (-x), their left (+x)]. */
export const BONE = {
  root: 0,
  hips: 1,
  chest: 2,
  breath: 3,
  neck: 4,
  head: 5,
  eye: [6, 7],
  upperLid: [8, 9],
  lowerLid: [10, 11],
  brow: [12, 13],
  mouth: [14, 15],
  arm: [16, 17],
  fore: [18, 19],
  hand: [20, 21],
  finger: [22, 23],
  /** Only people who walk bend these. */
  thigh: [24, 25],
  shin: [26, 27],
} as const;
const COUNT = 28;

/** Where the joints are, in metres. */
export interface Joints {
  hips: V3;
  chest: V3;
  neck: V3;
  head: V3;
  eye: readonly [V3, V3];
  brow: readonly [V3, V3];
  mouth: readonly [V3, V3];
  shoulder: readonly [V3, V3];
  elbow: readonly [V3, V3];
  wrist: readonly [V3, V3];
  knuckle: readonly [V3, V3];
  hip: readonly [V3, V3];
  knee: readonly [V3, V3];
}

/** Bones without any turn of their own, so that a rotation always means the same axes. */
export function makeBones(j: Joints): Bone[] {
  const bones = Array.from({ length: COUNT }, () => new Bone());
  const at: V3[] = Array.from({ length: COUNT }, () => [0, 0, 0] as V3);
  const hang = (child: number, parent: number, p: V3): void => {
    at[child] = p;
    const o = at[parent]!;
    bones[child]!.position.set(p[0] - o[0], p[1] - o[1], p[2] - o[2]);
    bones[parent]!.add(bones[child]!);
  };
  hang(BONE.hips, BONE.root, j.hips);
  hang(BONE.chest, BONE.hips, j.chest);
  hang(BONE.breath, BONE.chest, j.chest);
  hang(BONE.neck, BONE.chest, j.neck);
  hang(BONE.head, BONE.neck, j.head);
  for (const s of [0, 1] as const) {
    hang(BONE.eye[s], BONE.head, j.eye[s]);
    hang(BONE.upperLid[s], BONE.head, j.eye[s]);
    hang(BONE.lowerLid[s], BONE.head, j.eye[s]);
    hang(BONE.brow[s], BONE.head, j.brow[s]);
    hang(BONE.mouth[s], BONE.head, j.mouth[s]);
    hang(BONE.arm[s], BONE.chest, j.shoulder[s]);
    hang(BONE.fore[s], BONE.arm[s], j.elbow[s]);
    hang(BONE.hand[s], BONE.fore[s], j.wrist[s]);
    hang(BONE.finger[s], BONE.hand[s], j.knuckle[s]);
    hang(BONE.thigh[s], BONE.root, j.hip[s]);
    hang(BONE.shin[s], BONE.thigh[s], j.knee[s]);
  }
  return bones;
}
