import { PerspectiveCamera, Vector3 } from 'three';
import { clamp } from '../physics/dmath';
import type { Table } from '../physics/table';
import { v3 } from './space';

export type ViewMode = 'aim' | 'top' | 'free';
/** Space the panels take in top view, in pixels, so they never cover the table. */
const PANELS = { left: 262, right: 10, top: 58, bottom: 122 };
const ORDER: ViewMode[] = ['aim', 'top', 'free'];

export class CameraRig {
  readonly camera = new PerspectiveCamera(42, 16 / 9, 0.02, 40);
  mode: ViewMode = 'aim';
  reducedMotion = false;
  private yaw = 0;
  private pitch = 0.3;
  private distance = 0.95;
  private topZoom = 1;
  private freeYaw = -Math.PI / 2;
  private freePitch = 0.75;
  private freeDistance = 3.2;
  private readonly look = new Vector3();
  private readonly pos = new Vector3(0, 3, 3);
  private following = false;
  private readonly shotLook = new Vector3();

  constructor(private table: Table) {}

  setTable(t: Table): void {
    this.table = t;
    this.freeDistance = t.spec.length * 1.25;
  }

  next(): ViewMode {
    this.mode = ORDER[(ORDER.indexOf(this.mode) + 1) % ORDER.length]!;
    return this.mode;
  }

  orbit(dx: number, dy: number): void {
    if (this.mode === 'top') {
      this.mode = 'free';
      this.freePitch = 1.45;
    }
    if (this.mode === 'aim') {
      this.yaw -= dx * 0.006;
      this.pitch = clamp(this.pitch + dy * 0.004, 0.08, 1.4);
    } else {
      this.freeYaw -= dx * 0.006;
      this.freePitch = clamp(this.freePitch + dy * 0.005, 0.1, 1.5);
    }
  }

  zoom(notches: number): void {
    const k = Math.pow(0.9, notches);
    if (this.mode === 'aim') this.distance = clamp(this.distance * k, 0.35, 3);
    else if (this.mode === 'top') this.topZoom = clamp(this.topZoom * k, 0.4, 1.3);
    else this.freeDistance = clamp(this.freeDistance * k, 0.6, 5);
  }

  /** Called when a shot starts and ends: the aim view stays put and only looks around. */
  follow(on: boolean): void {
    this.following = on;
    if (!on) this.yaw = 0;
  }

  update(
    dt: number,
    cue: { x: number; y: number },
    start: { x: number; y: number },
    angle: number,
  ) {
    const target = new Vector3();
    const pos = new Vector3();
    const { table: t, camera } = this;
    if (this.mode === 'top') {
      const fit = Math.tan((camera.fov * Math.PI) / 360);
      const rail = t.spec.cushionDepth + t.spec.railWidth + 0.02;
      const { innerWidth: W, innerHeight: H } = window;
      const free = {
        w: Math.max(200, W - PANELS.left - PANELS.right),
        h: Math.max(200, H - PANELS.top - PANELS.bottom),
      };
      const metres = Math.max((2 * (t.halfL + rail)) / free.w, (2 * (t.halfW + rail)) / free.h);
      const height = ((metres * H) / 2 / fit) * this.topZoom;
      const px = metres * this.topZoom;
      const x = ((PANELS.right - PANELS.left) / 2) * px;
      const z = ((PANELS.bottom - PANELS.top) / 2) * px;
      target.set(x, 0, z);
      pos.set(x, height, z + 0.0001 * height);
    } else if (this.mode === 'free') {
      this.sphere(pos, target, this.freeYaw, this.freePitch, this.freeDistance);
    } else {
      const a = angle + Math.PI + this.yaw;
      const pivot = this.following ? start : cue;
      target.copy(v3(pivot.x, pivot.y, 0.06));
      const lift = this.following ? 0.22 : 0;
      this.sphere(pos, target, a, this.pitch + lift, this.distance + lift * 2);
      if (this.following) {
        const ball = v3(cue.x * 0.6, cue.y * 0.6, 0);
        this.shotLook.lerp(ball, this.reducedMotion ? 0 : 1 - Math.exp(-3 * dt));
        target.copy(this.shotLook);
      } else {
        target.addScaledVector(v3(Math.cos(angle), Math.sin(angle)), 0.35);
        this.shotLook.copy(target);
      }
    }
    const k = this.reducedMotion ? 1 : 1 - Math.exp(-(this.following ? 4 : 11) * dt);
    this.pos.lerp(pos, k);
    this.look.lerp(target, k);
    camera.position.copy(this.pos);
    camera.lookAt(this.look);
  }

  private sphere(out: Vector3, c: Vector3, yaw: number, pitch: number, d: number): void {
    const h = Math.cos(pitch) * d;
    out.copy(v3(Math.cos(yaw) * h, Math.sin(yaw) * h, Math.sin(pitch) * d)).add(c);
  }
}
