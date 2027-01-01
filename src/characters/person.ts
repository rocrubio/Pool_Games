import type { LegShape, Stance } from './body';
import type { Face, Head, Tint } from './head';
import type { V3 } from './maths';
import type { Sculptor } from './sculpt';

/** Everything that makes one of the regulars. */
export interface Person {
  seed: number;
  face: Face;
  headAt: V3;
  headSize: number;
  neckAt: V3;
  /** Half depth of the trunk, for shading. */
  girth: number;
  stance: Stance;
  legs?: LegShape;
  tint?: Tint;
  /** Hair and all that sits on the head; head units. */
  hair: (s: Sculptor, h: Head) => void;
  /** Clothes, hands and things carried; metres. */
  body: (s: Sculptor, h: Head) => void;
  /** Portrait pose, in degrees. Yaw is towards their left, roll tips the head to their left. */
  card: {
    yaw: number;
    pitch: number;
    roll: number;
    gaze: readonly [number, number];
    turn: number;
    smile: number;
    /** Lids: above 0 closes them a little. */
    lids: number;
    brows: readonly [number, number];
    /** Centre of the picture above the head joint, and how much fits in, in metres. */
    aim: number;
    span: number;
  };
  habit: {
    /** Nods per second, to the music. */
    nod?: number;
    /** Taps a finger of this hand. */
    tap?: 0 | 1;
    /** The arm that does the fist when happy, with its turn (degrees) at the shoulder and elbow. */
    fist?: { side: 0 | 1; arm: V3; fore: V3 };
    /** Looks down at something in the hands now and then. */
    glancesDown?: boolean;
  };
}
