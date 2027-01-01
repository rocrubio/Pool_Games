import { Group, Quaternion, Vector3, type PerspectiveCamera } from 'three';
import { DEFAULT_LOOK, sameLook, type AvatarLook } from '../../characters/look';
import { SIPS, type DrinkId, type Held } from '../../game/drinks';
import { makeGlass, type GlassModel } from '../glasses';
import { Body } from './body';
import { OWN_LAYER } from './mirror';
import { FLOOR_Y, MIRROR, YOU_SPOT } from './plan';

/** Waits this long after the last choice before the body is made again. */
const PATIENCE = 90;
/** Only built once the mirror could show it. */
const NEAR = 9.5;

/** Where the glass is held, seen from the eyes. Small and close, so that it never cuts into a wall. */
const HELD = new Vector3(0.158, -0.103, -0.26);
const SIZE = 0.44;
const LIFT = 0.55;
/** Seconds a sip takes. */
const SIP = 1.1;

interface Walk {
  x: number;
  z: number;
  turn: number;
  /** Along the way they look, and metres walked so far. */
  ahead: number;
  walked: number;
}

/** The player: a body that only the mirror sees, and a glass in front of the eyes. */
export class Me {
  readonly group = new Group();
  private look: AvatarLook = DEFAULT_LOOK;
  private body: Body | undefined;
  private timer = 0;
  /** Standing in front of the mirror, to be looked at. */
  private posing = false;
  private spin = 0;
  private drink: DrinkId | undefined;
  private sips = 0;
  private glass: GlassModel | undefined;
  private lifted = 1;
  private readonly from = new Vector3();
  /** Seconds since the glass was last raised. */
  private since = Infinity;

  setLook(look: AvatarLook): void {
    this.look = look;
    if (this.body) this.rebuild();
  }

  pose(on: boolean): void {
    this.posing = on;
    this.spin = 0;
    if (on && !this.body) this.rebuild(0);
    this.body?.setLayer(on ? 0 : OWN_LAYER);
  }

  /** Turns the figure in front of the mirror. */
  turn(dx: number): void {
    this.spin += dx * 0.01;
  }

  /** Takes a glass in the hand. `from` is where it stood, in world space. */
  hold(id: DrinkId | undefined, from?: Vector3): void {
    if (id === this.drink) return;
    this.glass?.dispose();
    this.drink = id;
    this.glass = id && makeGlass(id);
    this.body?.carry(id && { id, sips: this.sips });
    if (!this.glass) return;
    this.group.add(this.glass.group);
    this.lifted = from ? 0 : 1;
    if (from) this.from.copy(from);
    this.since = Infinity;
  }

  /** What is in the hand now; one sip less than before and it goes to the lips. */
  holds(held: Held | undefined, from?: Vector3): void {
    const sipped = !!held && held.id === this.drink && held.sips < this.sips;
    this.sips = held?.sips ?? 0;
    this.hold(held?.id, from);
    if (sipped) this.since = 0;
    if (held) this.body?.carry(held);
    this.glass?.fill(this.sips / SIPS);
  }

  private rebuild(wait = PATIENCE): void {
    window.clearTimeout(this.timer);
    this.timer = window.setTimeout(() => {
      if (this.body && sameLook(this.body.look, this.look)) return;
      const body = new Body(this.look, this.posing ? 0 : OWN_LAYER);
      this.body?.dispose();
      this.body = body;
      body.carry(this.drink && { id: this.drink, sips: this.sips });
      this.group.add(body.group);
    }, wait);
  }

  /** `walk` is undefined while the camera goes its own ways. Everything in room coordinates. */
  update(
    t: number,
    dt: number,
    camera: PerspectiveCamera,
    shift: Vector3,
    walk: Walk | undefined,
    calm: boolean,
    atBar: boolean,
  ): void {
    if (walk && !this.body && Math.hypot(walk.x - MIRROR.x, walk.z - MIRROR.z) < NEAR) {
      if (!this.timer) this.rebuild(0);
    }
    const { body } = this;
    if (body) {
      body.group.visible = this.posing || !!walk;
      if (this.posing) {
        body.group.position.set(YOU_SPOT.x, FLOOR_Y, YOU_SPOT.z);
        const sway = calm ? 0 : 0.16 * Math.sin(t * 0.45);
        body.group.rotation.y = YOU_SPOT.turn + this.spin + sway;
        body.lookAt(Math.abs(this.spin) < 0.9 ? camera.position : undefined);
        body.update(t, dt, 0);
      } else if (walk) {
        body.group.position.set(walk.x, FLOOR_Y, walk.z);
        body.group.rotation.y = walk.turn;
        body.lookAt(undefined);
        body.update(t, dt, walk.ahead);
      }
    }
    this.carry(t, dt, camera, shift, walk, calm, atBar);
  }

  private carry(
    t: number,
    dt: number,
    camera: PerspectiveCamera,
    shift: Vector3,
    walk: Walk | undefined,
    calm: boolean,
    atBar: boolean,
  ): void {
    const { glass } = this;
    if (!glass) return;
    const { group } = glass;
    this.since += dt;
    // At a table it is only seen while it is drunk from.
    group.visible = !!walk || atBar || this.since < SIP;
    if (!group.visible) return;
    this.lifted = Math.min(1, this.lifted + dt / LIFT);
    const up = ramp(0, 0.3, this.since) * (1 - ramp(SIP - 0.45, SIP, this.since));
    const at = HELD.clone();
    // The menu covers the right side there.
    if (atBar) at.x = -0.045;
    // A narrow picture would lose the glass at its edge.
    at.x *= Math.min(1, camera.aspect / 1.72);
    if (walk && !calm) {
      const step = (walk.walked / 0.68) * Math.PI;
      const k = Math.min(1, Math.abs(walk.ahead));
      at.y += 0.0022 * k * Math.abs(Math.sin(step)) + 0.0012 * Math.sin(t * 1.3);
      at.x += 0.0016 * k * Math.sin(step);
    }
    at.lerp(new Vector3(0.012, -0.066, -0.13), up);
    at.applyQuaternion(camera.quaternion).add(camera.position).sub(shift);
    const k = ramp(0, 1, this.lifted);
    group.position.lerpVectors(this.from, at, k);
    group.position.y += 0.06 * Math.sin(Math.PI * k);
    group.scale.setScalar(1 + (SIZE - 1) * k);
    group.quaternion.slerpQuaternions(
      new Quaternion(),
      camera.quaternion.clone().multiply(new Quaternion().setFromAxisAngle(TILT, 0.06 + 0.75 * up)),
      k,
    );
  }
}

const TILT = new Vector3(1, 0, 0);
const ramp = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
