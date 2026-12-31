import {
  BufferGeometry,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  Quaternion,
  Vector3,
  type Camera,
} from 'three';
import { buildHand, type HandPlan } from './model';
import { bridgePlan, TALLEST } from './poses';

const flesh = new MeshStandardMaterial({ vertexColors: true, roughness: 0.62 });
const UP = new Vector3(0, 1, 0);

/** A hand that is only modelled when it is first needed. */
export class HandMesh extends Mesh<BufferGeometry, MeshStandardMaterial> {
  private ready = false;

  constructor(private readonly plan: HandPlan) {
    super(new BufferGeometry(), flesh);
    this.castShadow = true;
    this.frustumCulled = false;
    this.visible = false;
  }

  override updateMatrixWorld(force?: boolean): void {
    if (this.visible && this.parent?.parent?.visible !== false && !this.ready) {
      this.ready = true;
      this.geometry = buildHand(this.plan);
    }
    super.updateMatrixWorld(force);
  }
}

/** Heights of the shaft, in millimetres, for which a hand is modelled. */
const LEVELS = [28, 36, 46, 58, 72, TALLEST];

/** The left hand under the shaft. It is a child of the cue, so it comes and goes with it. */
export class BridgeHand extends Mesh<BufferGeometry, MeshStandardMaterial> {
  private readonly shapes = new Map<number, BufferGeometry>();
  private level = LEVELS[1]!;
  private readonly eye = new Vector3();
  private readonly at = new Vector3();
  private placed = 0;

  constructor() {
    super(new BufferGeometry(), flesh);
    this.castShadow = true;
    this.frustumCulled = false;
    this.matrixAutoUpdate = false;
    this.onBeforeRender = (_r, _s, camera) => this.showTo(camera);
    this.onBeforeShadow = (_r, _s, camera) => this.showTo(camera);
  }

  /**
   * `parent` is the cue's own matrix, `at` the middle of the shaft above the hand, `ground` the
   * height of what the hand rests on and `el` the slope of the cue.
   */
  place(parent: Matrix4, at: Vector3, ground: number, angle: number, el: number): void {
    const h = (at.y - ground) * 1000;
    // Stay with the present shape until another fits clearly better.
    const off = (l: number) => Math.abs(Math.log(Math.max(10, h) / l));
    for (const l of LEVELS) if (off(l) + 0.04 < off(this.level)) this.level = l;
    let g = this.shapes.get(this.level);
    if (!g) this.shapes.set(this.level, (g = buildHand(bridgePlan(this.level))));
    this.geometry = g;
    // Above a hand's reach it leaves the table and keeps holding the shaft.
    const stretch = Math.min(1.12, Math.max(0.85, h / this.level));
    const base = at.y - (stretch * this.level) / 1000;
    const lean = Math.max(0, el - 0.35) * 0.55;
    const q = new Quaternion()
      .setFromAxisAngle(UP, angle)
      .multiply(new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), -lean));
    const pivot = new Vector3(0, at.y - base, 0);
    const foot = at.clone().sub(pivot.applyQuaternion(q));
    this.at.copy(at);
    this.placed = performance.now();
    this.matrix.compose(foot, q, new Vector3(1, stretch, 1)).premultiply(parent.clone().invert());
    this.matrixWorldNeedsUpdate = true;
  }

  /** Takes the hand away until the next `place`. */
  release(): void {
    this.placed = -Infinity;
  }

  /** Only the player behind the cue sees their own arm: from elsewhere it would end in the air. */
  private showTo(camera: Camera): void {
    this.eye.setFromMatrixPosition(camera.matrixWorld).sub(this.at);
    const level = Math.hypot(this.eye.x, this.eye.z);
    const near = this.eye.length() < 1.25 && this.eye.y < level * 1.7;
    // A cue that is only on show has no hand under it.
    const held = performance.now() - this.placed < 1500;
    this.geometry.setDrawRange(0, near && held ? Infinity : 0);
  }
}
