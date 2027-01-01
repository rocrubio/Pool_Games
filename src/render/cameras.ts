import { PerspectiveCamera, Vector3 } from 'three';
import { clamp } from '../physics/dmath';
import type { Table } from '../physics/table';
import { bend, EYE, keepClear, sight, type Pose } from './room/plan';
import { v3 } from './space';

export type ViewMode = 'aim' | 'top' | 'free';
/** Space the panels take in top view, in pixels, so they never cover the table. */
const PANELS = { side: 16, top: 70, bottom: 90 };
const ORDER: ViewMode[] = ['aim', 'top', 'free'];
const FOV = { aim: 46, stand: 52, top: 42, free: 46 };
/** Seconds to get up after a shot, to bend down again, and to cross the room. */
const RISE = 0.6;
const BEND = 0.75;
const GLIDE = 1.15;

interface Shot {
  at: Vector3;
  look: Vector3;
  fov: number;
}
interface Move {
  t: number;
  length: number;
  from: Shot;
  /** Speed at the start, so that a new move takes over smoothly. */
  speed: Vector3;
  via: Vector3 | undefined;
}

/** Somebody on foot: where they are, where they look, and metres walked so far. */
export interface OnFoot {
  x: number;
  z: number;
  turn: number;
  pitch: number;
  walked: number;
  readonly speed: number;
}
/** Rise and fall of the head at a step, and the length of two steps. */
const BOB = { up: 0.011, side: 0.006, steps: 1.36 };

const blank = (): Shot => ({ at: new Vector3(-0.8, 0.4, 2.8), look: new Vector3(), fov: 46 });
const ease = (t: number): number => t * t * t * (t * (6 * t - 15) + 10);
const copy = (s: Shot): Shot => ({ at: s.at.clone(), look: s.look.clone(), fov: s.fov });

export class CameraRig {
  readonly camera = new PerspectiveCamera(46, 16 / 9, 0.035, 40);
  mode: ViewMode = 'aim';
  reducedMotion = false;
  /** Pointer position from -1 to 1: the head turns a little towards it between games. */
  readonly pointer = { x: 0, y: 0 };
  private yaw = 0;
  private pitch = 0.335;
  private distance = 0.7;
  private topZoom = 1;
  private freeYaw = -Math.PI / 2;
  private freePitch = 0.75;
  private freeDistance = 3.2;
  private following = false;
  private station: Pose | undefined;
  private foot: OnFoot | undefined;
  private long = false;
  private readonly room = new Vector3();
  private readonly now = blank();
  private readonly goal = blank();
  private readonly speed = new Vector3();
  private readonly lean = { x: 0, y: 0 };
  private readonly watch = new Vector3();
  private readonly stood = new Vector3();
  private move: Move | undefined;
  private key = '';
  private time = 0;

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

  /** Called when a shot starts and ends: the player gets up to watch, then bends down again. */
  follow(on: boolean): void {
    this.following = on;
    if (!on) this.yaw = 0;
  }

  /** On the feet, watching the balls roll. */
  get standing(): boolean {
    return this.key === 'stand';
  }

  /** Goes to a place in the room (in room coordinates), or to the table to play. */
  visit(pose: Pose | undefined): void {
    this.go(pose, undefined);
  }

  /** Moves the place we are at without a glide: dragging and zooming at darts and foosball. */
  steer(pose: Pose): void {
    if (this.station) this.station = pose;
  }

  /** The head keeps still: at a game the picture must not drift with the pointer. */
  steady = false;

  /** Sees with the eyes of somebody who walks about, until the next visit. */
  walk(foot: OnFoot): void {
    this.go(undefined, foot);
  }

  /** Still on the way to where it was sent. */
  get gliding(): boolean {
    return this.move !== undefined;
  }

  private go(pose: Pose | undefined, foot: OnFoot | undefined): void {
    this.station = pose;
    this.foot = foot;
    // Marks the next move as a new one even if it starts and ends at the same kind of place.
    this.key = '';
    this.long = true;
  }

  /** The room moved so that another table is at the origin: moves along with it. */
  setRoom(at: Vector3): void {
    const by = at.clone().sub(this.room);
    this.room.copy(at);
    const all = [this.now, this.goal, ...(this.move ? [this.move.from] : [])];
    for (const s of all) for (const p of [s.at, s.look]) p.add(by);
    this.move?.via?.add(by);
    this.watch.add(by);
    this.stood.add(by);
  }

  update(
    dt: number,
    cue: { x: number; y: number },
    start: { x: number; y: number },
    angle: number,
  ) {
    this.time += dt;
    const up =
      this.following &&
      (this.key === 'stand' || Math.hypot(cue.x - start.x, cue.y - start.y) > 0.003);
    const key = this.foot
      ? 'walk'
      : this.station
        ? 'station'
        : this.mode === 'aim' && up
          ? 'stand'
          : this.mode;
    const target = blank();
    const fresh = key !== this.key;
    if (key === 'station') this.atStation(target, dt);
    else if (key === 'walk') this.onFoot(target, this.foot!);
    else if (key === 'top') this.above(target);
    else if (key === 'free') {
      this.sphere(target.at, target.look, this.freeYaw, this.freePitch, this.freeDistance);
      target.fov = FOV.free;
    } else if (key === 'stand') this.watching(target, dt, cue, start, angle, fresh);
    else this.aiming(target, this.following ? start : cue, angle);
    if (key === 'free' || key === 'stand') {
      target.at.sub(this.room);
      keepClear(target.at);
      target.at.add(this.room);
    }

    if (fresh) this.begin(key, target);
    const k =
      this.reducedMotion || fresh || key === 'walk'
        ? 1
        : 1 - Math.exp(-(key === 'aim' ? 20 : 9) * dt);
    this.goal.at.lerp(target.at, k);
    this.goal.look.lerp(target.look, k);
    this.goal.fov += (target.fov - this.goal.fov) * k;
    this.show(dt);
  }

  private begin(key: string, target: Shot): void {
    const first = this.key === '' && !this.long;
    const from = this.key;
    this.key = key;
    const travel = this.now.at.distanceTo(target.at);
    this.move = undefined;
    if (!this.reducedMotion && !first && travel > 0.01) {
      const far = this.long && travel > 1.5;
      const a = this.now.at.clone().sub(this.room).toArray();
      const b = target.at.clone().sub(this.room).toArray();
      this.move = {
        t: 0,
        length: this.long ? GLIDE + Math.max(0, travel - 6) * 0.05 : key === 'stand' ? RISE : BEND,
        from: copy(this.now),
        speed: this.speed.clone(),
        via: far && from !== 'top' ? new Vector3(...bend(a, b)).add(this.room) : undefined,
      };
    }
    this.long = false;
  }

  private show(dt: number): void {
    const { camera, now, goal, move } = this;
    const before = now.at.clone();
    if (!move) {
      now.at.copy(goal.at);
      now.look.copy(goal.look);
      now.fov = goal.fov;
    } else {
      move.t += dt;
      const e = ease(Math.min(1, move.t / move.length));
      // Whatever speed there was dies out within a quarter of a second.
      const drift = 0.12 * (1 - Math.exp(-move.t / 0.12));
      const from = move.from.at.clone().addScaledVector(move.speed, drift);
      if (move.via) {
        const a = from.lerp(move.via, e);
        now.at.copy(a.lerp(move.via.clone().lerp(goal.at, e), e));
      } else now.at.lerpVectors(from, goal.at, e);
      // Turns the head rather than sliding the point it looks at.
      const a = move.from.look.clone().sub(move.from.at);
      const b = goal.look.clone().sub(goal.at);
      const reach = a.length() + (b.length() - a.length()) * e;
      const gaze = a.normalize().lerp(b.normalize(), e).normalize();
      now.look.copy(now.at).addScaledVector(gaze, reach);
      now.fov = move.from.fov + (goal.fov - move.from.fov) * e;
      if (move.t >= move.length) this.move = undefined;
    }
    if (dt > 0) this.speed.copy(now.at).sub(before).divideScalar(dt).clampLength(0, 6);
    camera.position.copy(now.at);
    camera.lookAt(now.look);
    if (Math.abs(camera.fov - now.fov) > 1e-3) {
      camera.fov = now.fov;
      camera.updateProjectionMatrix();
    }
    camera.updateMatrixWorld();
  }

  private atStation(out: Shot, dt: number): void {
    const { at, look, fov } = this.station!;
    out.at.set(...at).add(this.room);
    out.look.set(...look).add(this.room);
    // A narrow window would cut off the sides.
    out.fov = this.camera.aspect < 1.7 ? fov * Math.min(1.25, 1.7 / this.camera.aspect) : fov;
    if (this.reducedMotion || this.steady) return;
    const k = 1 - Math.exp(-3 * dt);
    this.lean.x += (this.pointer.x - this.lean.x) * k;
    this.lean.y += (this.pointer.y - this.lean.y) * k;
    const reach = out.at.distanceTo(out.look);
    const free = reach > 3 ? 1 : 0.22;
    const t = this.time;
    const right = out.look.clone().sub(out.at).cross(UP).normalize();
    out.at.addScaledVector(right, free * (0.07 * this.lean.x + 0.02 * Math.sin(t * 0.31)));
    out.at.y += free * (0.014 * Math.sin(t * 0.83) - 0.02 * this.lean.y);
    out.look.addScaledVector(
      right,
      free * reach * (0.075 * this.lean.x + 0.006 * Math.sin(t * 0.23)),
    );
    out.look.y += free * reach * (0.035 * this.lean.y + 0.003 * Math.sin(t * 0.41));
  }

  private onFoot(out: Shot, foot: OnFoot): void {
    const calm = this.reducedMotion;
    const swing = (foot.walked / BOB.steps) * 2 * Math.PI;
    const k = calm ? 0 : Math.min(1, foot.speed / 1.6);
    const breath = calm ? 0 : 0.003 * Math.sin(this.time * 1.1);
    const s = sight(foot, EYE + breath - BOB.up * k * Math.cos(2 * swing));
    const side = BOB.side * k * Math.sin(swing);
    const [x, z] = [-Math.cos(foot.turn) * side, Math.sin(foot.turn) * side];
    out.at.set(...s.at).add(this.room);
    out.look.set(...s.look).add(this.room);
    for (const p of [out.at, out.look]) {
      p.x += x;
      p.z += z;
    }
    out.fov = this.camera.aspect < 1.5 ? s.fov * Math.min(1.2, 1.5 / this.camera.aspect) : s.fov;
  }

  private above(out: Shot): void {
    const { table: t } = this;
    const fit = Math.tan((FOV.top * Math.PI) / 360);
    const rail = t.spec.cushionDepth + t.spec.railWidth + 0.03;
    const { innerWidth: W, innerHeight: H } = window;
    const free = {
      w: Math.max(200, W - PANELS.side * 2),
      h: Math.max(200, H - PANELS.top - PANELS.bottom),
    };
    const metres =
      Math.max((2 * (t.halfL + rail)) / free.w, (2 * (t.halfW + rail)) / free.h) * this.topZoom;
    const height = (metres * H) / 2 / fit;
    const z = ((PANELS.bottom - PANELS.top) / 2) * metres;
    out.look.set(0, 0, z);
    out.at.set(0, height, z + 0.0001 * height);
    out.fov = FOV.top;
  }

  private aiming(out: Shot, ball: { x: number; y: number }, angle: number): void {
    out.look.copy(v3(ball.x, ball.y, 0.055));
    this.sphere(out.at, out.look, angle + Math.PI + this.yaw, this.pitch, this.distance);
    out.look.addScaledVector(v3(Math.cos(angle), Math.sin(angle)), 0.36);
    out.fov = FOV.aim;
  }

  /** Half a metre behind the edge of the table, on the side the shot came from. */
  private watching(
    out: Shot,
    dt: number,
    cue: { x: number; y: number },
    start: { x: number; y: number },
    angle: number,
    fresh: boolean,
  ): void {
    const { halfL, halfW, spec } = this.table;
    const rail = spec.cushionDepth + spec.railWidth;
    const [dx, dy] = [-Math.cos(angle), -Math.sin(angle)];
    const ball = v3(cue.x * 0.42 - dx * halfL * 0.12, cue.y * 0.42 - dy * halfW * 0.12, 0);
    if (fresh) {
      const reach = (d: number, from: number, half: number) =>
        Math.abs(d) < 1e-6 ? Infinity : (Math.sign(d) * (half + rail) - from) / d;
      const back = Math.min(reach(dx, start.x, halfL), reach(dy, start.y, halfW)) + 0.5;
      this.stood.copy(v3(start.x + dx * back, start.y + dy * back, EYE + 0.02));
      this.watch.copy(ball);
    }
    this.watch.lerp(ball, this.reducedMotion ? 0 : 1 - Math.exp(-2.2 * dt));
    out.at.copy(this.stood);
    out.look.copy(this.watch);
    out.fov = FOV.stand;
  }

  private sphere(out: Vector3, c: Vector3, yaw: number, pitch: number, d: number): void {
    const h = Math.cos(pitch) * d;
    out.copy(v3(Math.cos(yaw) * h, Math.sin(yaw) * h, Math.sin(pitch) * d)).add(c);
  }
}

const UP = new Vector3(0, 1, 0);
