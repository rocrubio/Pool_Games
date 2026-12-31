import {
  BoxGeometry,
  CylinderGeometry,
  Group,
  Mesh,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  Quaternion,
  Vector3,
  type Camera,
} from 'three';
import { BUTTS, SHAFTS, WRAPS, type CueDesign } from '../game/cueDesign';
import type { Shot } from '../physics/types';
import { v3 } from './space';

const LENGTH = 1.47;
const UP = new Vector3(0, 1, 0);

/** The cue points along its local -y: tip at the origin, butt at +y. */
export class CueView {
  readonly group = new Group();
  /** The player's hands, in world space. */
  readonly hands = new Group();
  private readonly shaft = new MeshPhysicalMaterial({ roughness: 0.35, clearcoat: 0.5 });
  private readonly butt = new MeshPhysicalMaterial({ roughness: 0.25, clearcoat: 0.9 });
  private readonly wrap = new MeshStandardMaterial({ roughness: 0.95 });
  private readonly tip = new MeshStandardMaterial({ roughness: 1 });

  private readonly cube = new Mesh(
    new BoxGeometry(0.022, 0.02, 0.022),
    new MeshStandardMaterial({ color: '#4f86b8', roughness: 1 }),
  );

  constructor() {
    this.cube.visible = false;
    this.group.add(this.cube);
    const ivory = new MeshStandardMaterial({ color: '#efe9da', roughness: 0.4 });
    const radius = (y: number) => 0.0062 + (0.0145 - 0.0062) * (y / LENGTH);
    const part = (from: number, to: number, m: MeshStandardMaterial) => {
      const mesh = new Mesh(new CylinderGeometry(radius(to), radius(from), to - from, 20), m);
      mesh.position.y = (from + to) / 2;
      mesh.castShadow = true;
      this.group.add(mesh);
    };
    part(0, 0.006, this.tip);
    part(0.006, 0.028, ivory);
    part(0.028, 0.76, this.shaft);
    part(0.76, 0.78, ivory);
    part(0.78, 1.0, this.butt);
    part(1.0, 1.28, this.wrap);
    part(1.28, 1.45, this.butt);
    part(1.45, LENGTH, ivory);
  }

  /** `t` runs from 0 to 1 while the tip is chalked: a cube twists on it. */
  showChalking(t: number | undefined): void {
    this.cube.visible = t !== undefined;
    if (t === undefined) return;
    this.cube.position.y = -0.008 - 0.02 * Math.abs(1 - 2 * t) ** 4;
    this.cube.rotation.y = Math.sin(t * Math.PI * 6) * 1.1;
  }

  setStyle(s: { shaft: string; butt: string; wrap: string }): void {
    this.shaft.color.set(s.shaft);
    this.butt.color.set(s.butt);
    this.wrap.color.set(s.wrap);
  }

  setDesign(d: CueDesign): void {
    this.setStyle({
      shaft: SHAFTS[d.shaft],
      butt: BUTTS[d.butt],
      wrap: WRAPS[d.wrap] || BUTTS[d.butt],
    });
  }

  /** Holds the cue upright in front of the camera while the balls roll, or stops. */
  stand(camera: Camera | undefined): void {
    void camera;
  }

  setChalk(level: number): void {
    this.tip.color.set('#6b5140').lerp(this.shaft.color.clone().set('#4f86b8'), level);
  }

  /** `clear` is how far behind the ball the rail starts and how high it is. */
  pose(
    cue: { x: number; y: number },
    shot: Shot,
    R: number,
    pull: number,
    clear: { distance: number; height: number },
  ): void {
    const tipZ = R * (1 + shot.top);
    const lift = Math.atan2(clear.height + 0.02 - tipZ, Math.max(0.03, clear.distance));
    const el = Math.max(shot.elevation, lift, 0.03);
    const ca = Math.cos(shot.angle);
    const sa = Math.sin(shot.angle);
    const ce = Math.cos(el);
    const se = Math.sin(el);
    const back = v3(-ca * ce, -sa * ce, se);
    const right = v3(sa, -ca, 0);
    const up = v3(ca * se, sa * se, ce);
    const depth = Math.sqrt(Math.max(0, 1 - shot.side ** 2 - shot.top ** 2));
    this.group.position
      .copy(v3(cue.x, cue.y, R))
      .addScaledVector(right, R * shot.side)
      .addScaledVector(up, R * shot.top)
      .addScaledVector(back, R * depth + pull);
    this.group.quaternion.copy(new Quaternion().setFromUnitVectors(UP, back));
  }
}
