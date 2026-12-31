import {
  BoxGeometry,
  BufferGeometry,
  CanvasTexture,
  Color,
  CylinderGeometry,
  Group,
  LatheGeometry,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  Quaternion,
  RepeatWrapping,
  SRGBColorSpace,
  Vector2,
  Vector3,
  type Camera,
} from 'three';
import { DEFAULT_CUE, INLAY_COLOURS, RINGS, type CueDesign } from '../game/cueDesign';
import type { Shot } from '../physics/types';
import { around } from './hands/around';
import { findBridge, type BridgeSpot } from './hands/bridge';
import { BridgeHand, HandMesh } from './hands/hands';
import { FIST, PINCH } from './hands/poses';
import {
  cueRadius,
  cueRings,
  lookOf,
  paintFinish,
  paintSkin,
  SKIN_H,
  SKIN_W,
  skinAt,
  type CueLook,
} from './parts/cueSkin';
import { merge, paint } from './parts/mesh';
import { v3 } from './space';

export { cueThumbnail } from './parts/cueSkin';

const UP = new Vector3(0, 1, 0);
/** Least room between the middle of the shaft and what the bridge hand rests on. */
const BRIDGE = 0.029;
const SHAFT = 0.0075;
/** How far below the tip the standing player holds the cue. */
const GRIP = 0.13;

const ease = (k: number): number => k * k * (3 - 2 * k);

function canvasTexture(): [CanvasTexture, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = SKIN_W;
  c.height = SKIN_H;
  const t = new CanvasTexture(c);
  t.wrapT = RepeatWrapping;
  t.anisotropy = 8;
  return [t, c.getContext('2d')!];
}

/** Turned along y, tip at the origin. The picture runs along the cue, not round it. */
function cueGeometry(from: number, to: number): BufferGeometry {
  const rings = cueRings.filter(([y]) => y >= from && y <= to).map(([y, r]) => new Vector2(r, y));
  if (to >= 1.47) rings.push(new Vector2(0.0001, 1.47));
  else if (from === 0) rings.unshift(new Vector2(0.0001, 0));
  const g = new LatheGeometry(rings, 24);
  const [pos, uv] = [g.getAttribute('position'), g.getAttribute('uv')];
  for (let i = 0; i < pos.count; i++) uv.setXY(i, skinAt(pos.getY(i)), uv.getX(i));
  return g;
}

function chalkCube(): Mesh {
  const g = merge([
    paint(new BoxGeometry(0.0222, 0.0145, 0.0222).translate(0, -0.0028, 0), '#1f4f94'),
    paint(new BoxGeometry(0.0218, 0.0215, 0.0218), '#5b9fe0'),
    paint(new BoxGeometry(0.0225, 0.0032, 0.0225).translate(0, -0.003, 0), '#e9dfc8'),
    paint(new CylinderGeometry(0.0082, 0.0075, 0.0004, 20).translate(0, 0.0109, 0), '#3b7cc0'),
  ]);
  return new Mesh(g, new MeshStandardMaterial({ vertexColors: true, roughness: 0.95 }));
}

/** The cue points along its local -y: tip at the origin, butt at +y. */
export class CueView {
  readonly group = new Group();
  /** The player standing with the cue upright, in world space. */
  readonly hands = new Group();
  private readonly skin = canvasTexture();
  private readonly finish = canvasTexture();
  private readonly wood = new MeshStandardMaterial({
    map: this.skin[0],
    roughnessMap: this.finish[0],
    metalnessMap: this.finish[0],
    metalness: 1,
  });
  private readonly tip = new MeshStandardMaterial({ roughness: 1 });
  private readonly bridge = new BridgeHand();
  private readonly pinch = new HandMesh(PINCH);
  private readonly fist = new HandMesh(FIST);
  private readonly cube = chalkCube();
  private readonly held = new Group();
  private look = '';
  private handsOn = true;
  private chalking: number | undefined;
  private spot: BridgeSpot | undefined;
  private lastPose = 0;
  private stoodAt = 0;

  constructor() {
    this.skin[0].colorSpace = SRGBColorSpace;
    const body = cueGeometry(0.007, 1.47);
    const cap = cueGeometry(0, 0.007);
    const cue = (to: Group) => {
      for (const m of [new Mesh(body, this.wood), new Mesh(cap, this.tip)]) {
        m.castShadow = true;
        to.add(m);
      }
    };
    cue(this.group);
    this.cube.castShadow = true;
    this.cube.visible = false;
    this.group.add(this.cube, this.pinch, this.bridge);

    const upright = new Group();
    cue(upright);
    upright.rotation.x = Math.PI;
    upright.position.y = GRIP;
    this.held.add(upright, this.fist);
    this.hands.add(this.held);
    this.hands.visible = false;
    this.fist.visible = true;
    this.setDesign(DEFAULT_CUE);
    this.setChalk(1);
  }

  /** `t` runs from 0 to 1 while the tip is chalked. Takes effect with the next `pose`. */
  showChalking(t: number | undefined): void {
    this.chalking = t;
  }

  setStyle(s: { shaft: string; butt: string; wrap: string }): void {
    this.dress({ ...s, rings: RINGS.brass, inlay: 'points', inlayColour: INLAY_COLOURS.ivory });
  }

  setDesign(d: CueDesign): void {
    this.dress(lookOf(d));
  }

  /** Hands belong to the player at this screen: off when somebody else is at the table. */
  setHands(on: boolean): void {
    this.handsOn = on;
  }

  /** Holds the cue upright in front of the camera while the balls roll, or stops. */
  stand(camera: Camera | undefined): void {
    const on = !!camera && this.handsOn;
    const now = performance.now() / 1000;
    if (on && !this.hands.visible) this.stoodAt = now;
    this.hands.visible = on;
    if (!on) return;
    const rise = 1 - (1 - Math.min(1, (now - this.stoodAt) / 0.55)) ** 3;
    const [x, y] = [Math.sin(now * 0.9) * 0.0035, Math.sin(now * 1.35 + 1) * 0.004];
    camera.updateMatrixWorld();
    const { elements: e } = camera.projectionMatrix;
    // Keeps the fist at the same place on wide and narrow screens.
    const far = 0.62;
    const left = Math.max(0.17, Math.min(0.4, (0.6 * far) / e[0]!));
    this.held.position.set(-left + x, -0.075 + y - (1 - rise) * 0.34, -far);
    this.held.rotation.set(
      0.2 + Math.sin(now * 0.7) * 0.008,
      0,
      0.27 + Math.sin(now * 0.8 + 2) * 0.01 + (1 - rise) * 0.35,
    );
    this.hands.position.setFromMatrixPosition(camera.matrixWorld);
    this.hands.quaternion.setFromRotationMatrix(camera.matrixWorld);
  }

  /** Hands off the cue, until the next `pose` or `stand`. */
  letGo(): void {
    this.bridge.release();
    this.hands.visible = this.pinch.visible = this.cube.visible = false;
  }

  setChalk(level: number): void {
    this.tip.color.set('#6b4a35').lerp(new Color('#4a8fd0'), Math.min(1, Math.max(0, level)));
  }

  /** `clear` is how far behind the ball the rail starts and how high it is. */
  pose(
    cue: { x: number; y: number },
    shot: Shot,
    R: number,
    pull: number,
    clear: { distance: number; height: number },
  ): void {
    this.hands.visible = false;
    const now = performance.now() / 1000;
    const dt = Math.min(0.1, now - this.lastPose);
    const fresh = now - this.lastPose > 0.3;
    this.lastPose = now;

    // With a rail or a ball close behind, players hit higher on the ball rather than stand the cue up.
    let { top } = shot;
    let least = this.lift(cue, shot.angle, R, top, clear);
    while (least > Math.max(0.13, shot.elevation) && top < 0.62) {
      least = this.lift(cue, shot.angle, R, (top += 0.02), clear);
    }
    const tipZ = R * (1 + top);
    // The steeper the cue, the closer the hand has to come.
    const steep = Math.max(shot.elevation, least);
    const rise = Math.tan(Math.min(1.4, steep));
    const wanted = this.handsOn ? findBridge(cue, shot.angle, (d) => tipZ + d * rise) : undefined;
    this.settleBridge(wanted, fresh ? 1 : 1 - Math.exp(-14 * dt));
    const { spot } = this;
    const rest = spot ? Math.atan2(spot.ground + BRIDGE - tipZ, spot.distance - R) : 0;
    const el = Math.max(steep, rest);

    const [ca, sa] = [Math.cos(shot.angle), Math.sin(shot.angle)];
    const [ce, se] = [Math.cos(el), Math.sin(el)];
    const back = v3(-ca * ce, -sa * ce, se);
    const right = v3(sa, -ca, 0);
    const up = v3(ca * se, sa * se, ce);
    const depth = Math.sqrt(Math.max(0, 1 - shot.side ** 2 - top ** 2));
    const line = v3(cue.x, cue.y, R)
      .addScaledVector(right, R * shot.side)
      .addScaledVector(up, R * top);
    this.group.position.copy(line).addScaledVector(back, R * depth + pull);
    this.group.quaternion.setFromUnitVectors(UP, back);
    const raise = this.chalk(back, right);

    const { bridge } = this;
    if (spot) line.addScaledVector(back, spot.distance / ce);
    // Straight down on the ball there is no bridge a hand could make.
    bridge.visible = !!spot && this.handsOn && line.y - spot.ground < 0.17;
    if (!spot || !bridge.visible) return;
    const at = line;
    at.y += raise;
    this.group.updateMatrix();
    bridge.place(this.group.matrix, at, spot.ground + raise, shot.angle + spot.turn, el);
  }

  /** The hand glides to a new place instead of jumping. */
  private settleBridge(to: BridgeSpot | undefined, k: number): void {
    const s = this.spot;
    if (!to || !s) {
      this.spot = to && { ...to };
      return;
    }
    s.distance += (to.distance - s.distance) * k;
    s.turn += (to.turn - s.turn) * k;
    s.ground += (to.ground - s.ground) * k;
  }

  /** Elevation that carries the cue over the cushion, the rail and any ball behind. */
  private lift(
    cue: { x: number; y: number },
    angle: number,
    R: number,
    top: number,
    clear: { distance: number; height: number },
  ): number {
    const from = R * Math.sqrt(Math.max(0, 1 - top * top));
    const over = (z: number, d: number) =>
      Math.atan2(z + SHAFT + 0.002 - R * (1 + top), Math.max(0.006, d - from));
    let el = Math.max(0.03, over(clear.height - 0.006, clear.distance));
    if (clear.distance < 1.4) el = Math.max(el, over(clear.height, clear.distance + 0.05));
    const [dx, dy] = [-Math.cos(angle), -Math.sin(angle)];
    for (const b of around.balls) {
      if (!b.visible || b.userData.id === 0) continue;
      const [x, y] = [b.position.x - cue.x, -b.position.z - cue.y];
      const along = x * dx + y * dy;
      const off = Math.abs(x * dy - y * dx);
      if (along < R || along > 1.4 || off > R + 0.012) continue;
      const crown = R + Math.sqrt(Math.max(0, R * R - Math.max(0, off - 0.008) ** 2));
      el = Math.max(el, over(crown, along - R * 0.3));
    }
    return Math.min(el, 1.2);
  }

  /** The tip comes up and back, the right hand twists a cube on it. Returns the lift. */
  private chalk(back: Vector3, right: Vector3): number {
    const t = this.chalking;
    const busy = t !== undefined;
    this.cube.visible = busy;
    this.pinch.visible = busy && this.handsOn;
    if (t === undefined) return 0;
    const hold = ease(Math.min(1, Math.min(t, 1 - t) / 0.2));
    const raise = 0.045 * hold;
    this.group.position.addScaledVector(back, 0.1 * hold);
    this.group.position.y += raise;
    // The hand comes in from the right, presses, twists to and fro and leaves again.
    const apart = 1 - ease(Math.min(1, Math.min(t, 1 - t) / 0.24));
    const twist = Math.sin(t * Math.PI * 7) * 0.5 * (1 - apart);
    const inverse = this.group.quaternion.clone().invert();
    const forward = back.clone().negate();
    const top = new Vector3().crossVectors(right, forward);
    const frame = new Matrix4().makeBasis(forward, top, right);
    const q = new Quaternion().setFromRotationMatrix(frame);
    q.premultiply(new Quaternion().setFromAxisAngle(forward, twist * 0.55));
    const offset = forward
      .clone()
      .multiplyScalar(0.0085 + apart * 0.05)
      .addScaledVector(right, apart * 0.16)
      .addScaledVector(top, -apart * 0.05 + Math.abs(twist) * 0.002);
    offset.applyQuaternion(inverse);
    this.pinch.position.copy(offset);
    this.pinch.quaternion.copy(inverse).multiply(q);
    this.cube.position.copy(offset);
    this.cube.quaternion.setFromAxisAngle(UP, twist);
    return raise;
  }

  private dress(look: CueLook): void {
    const key = JSON.stringify(look);
    if (key === this.look) return;
    this.look = key;
    paintSkin(this.skin[1], look);
    paintFinish(this.finish[1], look);
    this.skin[0].needsUpdate = this.finish[0].needsUpdate = true;
  }
}

/** Lays the cue anywhere, for showing it off: tip at `at`, butt towards `to`. */
export function layCue(view: CueView, at: Vector3, to: Vector3): void {
  view.group.position.copy(at);
  view.group.quaternion.setFromUnitVectors(UP, to.clone().sub(at).normalize());
  view.letGo();
}

export { cueRadius };
