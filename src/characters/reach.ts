import { Matrix4, Quaternion, Vector3, type Bone } from 'three';
import { clamp, cross, type V3 } from './maths';
import { BONE } from './rig';

/** A cue to hold: two points on the shaft, and the way to the tip. In the person's own space. */
export interface CueHold {
  /** Above the left hand, which makes the bridge. */
  front: V3;
  /** In the right hand. */
  back: V3;
  ahead: V3;
}

const v = (a: V3): Vector3 => new Vector3(...a);

/** A turn that brings one pair of directions onto another: the first exactly, the second nearly. */
function turnTo(a: Vector3, b: Vector3, to: Vector3, and: Vector3): Quaternion {
  const basis = (x: Vector3, y: Vector3): Matrix4 => {
    const z = new Vector3().crossVectors(x, y).normalize();
    return new Matrix4().makeBasis(x, new Vector3().crossVectors(z, x), z);
  };
  const m = basis(to, and).multiply(basis(a, b).transpose());
  return new Quaternion().setFromRotationMatrix(m);
}

/** How a hand is put to the cue: where its wrist is, and which way fingers and palm point. */
interface Hold {
  wrist: Vector3;
  fingers: Vector3;
  palm: Vector3;
  /** Where the elbow goes. */
  elbow: Vector3;
  curl: number;
}

function holds(c: CueHold): [right: Hold, left: Hold] {
  const level = new Vector3(c.ahead[0], 0, c.ahead[2]).normalize();
  const left = v(cross([0, 1, 0], level.toArray() as V3));
  const mix = (ahead: number, aside: number, up: number): Vector3 =>
    level.clone().multiplyScalar(ahead).addScaledVector(left, aside).setY(up).normalize();
  return [
    {
      wrist: v(c.back)
        .addScaledVector(left, -0.034)
        .setY(c.back[1] + 0.088),
      fingers: mix(0.12, 0.1, -1),
      palm: left.clone(),
      elbow: mix(-0.6, -0.25, 1),
      curl: 0.75,
    },
    {
      // The hand comes in from the side and lies flat; the cue runs between thumb and finger.
      wrist: v(c.front)
        .addScaledVector(level, -0.085)
        .addScaledVector(left, 0.055)
        .setY(c.front[1] - 0.002),
      fingers: mix(1, -0.3, -0.12),
      palm: new Vector3(0, -1, 0),
      elbow: mix(-0.1, 1, -0.5),
      curl: 0.12,
    },
  ];
}

/** Puts both hands on the cue, as far as `k` says, by bending shoulder, elbow and wrist. */
export function reachCue(
  bone: (i: number) => Bone,
  home: readonly Vector3[],
  c: CueHold,
  k: number,
): void {
  const chest = new Matrix4();
  for (const i of [BONE.hips, BONE.chest]) {
    bone(i).updateMatrix();
    chest.multiply(bone(i).matrix);
  }
  const turned = new Quaternion().setFromRotationMatrix(chest);
  const back = turned.clone().invert();
  const inChest = chest.clone().invert();
  holds(c).forEach((h, i) => {
    const side = i as 0 | 1;
    const sign = side ? 1 : -1;
    const [upper, lower] = [home[BONE.fore[side]]!, home[BONE.hand[side]]!];
    const [a, b] = [upper.length(), lower.length()];
    const way = h.wrist.clone().applyMatrix4(inChest).sub(bone(BONE.arm[side]).position);
    const far = clamp(way.length(), Math.abs(a - b) + 0.02, a + b - 0.002);
    way.normalize();
    const pole = h.elbow.clone().applyQuaternion(back);
    pole.addScaledVector(way, -pole.dot(way)).normalize();
    const cos = clamp((a * a + far * far - b * b) / (2 * a * far), -1, 1);
    const elbow = way
      .clone()
      .multiplyScalar(a * cos)
      .addScaledVector(pole, a * Math.sqrt(1 - cos * cos));
    const u = elbow.clone().normalize();
    const w = way.clone().multiplyScalar(far).sub(elbow).normalize();
    const [u0, w0] = [upper.clone().normalize(), lower.clone().normalize()];
    // Both halves turn about the same hinge, so that the sleeve does not wring.
    const hinge = new Vector3().crossVectors(u, w).normalize();
    const hinge0 = new Vector3().crossVectors(u0, w0).normalize();
    const arm = turnTo(u0, hinge0, u, hinge);
    const fore = turnTo(w0, hinge0, w, hinge);
    const hand = turnTo(
      new Vector3(sign * 0.06, -1, 0.16).normalize(),
      new Vector3(-sign, 0, -0.1).normalize(),
      h.fingers,
      h.palm,
    );
    bone(BONE.arm[side]).quaternion.slerp(arm, k);
    bone(BONE.fore[side]).quaternion.slerp(arm.clone().invert().multiply(fore), k);
    bone(BONE.hand[side]).quaternion.slerp(
      turned.clone().multiply(fore).invert().multiply(hand),
      k,
    );
    bone(BONE.finger[side]).rotation.set(0, 0, -sign * h.curl * k);
  });
}
