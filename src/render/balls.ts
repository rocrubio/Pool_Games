import {
  BufferGeometry,
  DynamicDrawUsage,
  Euler,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  Quaternion,
  SphereGeometry,
  Vector3,
} from 'three';
import type { Table, TableKind } from '../physics/table';
import type { Ball } from '../physics/types';
import { around } from './hands/around';
import { ballMaterial } from './parts/ballMaterial';
import { merge } from './parts/mesh';
import { v3 } from './space';
import { ballSheet, ballTexture, contactTexture } from './textures';

export { ballLight, setBallLamps } from './parts/ballMaterial';

/** Longest turn in one step, in radians, before a step is split. */
const STEP = 0.35;
/** Depth at which a falling ball is out of sight. */
const GONE = -0.13;

/** Each ball lies differently, so a rack does not look stamped, but numbers tend to show. */
function restingTurn(id: number, out = new Quaternion()): Quaternion {
  const r = (k: number) => ((id * k + 3) % 17) / 17 - 0.5;
  return out.setFromEuler(
    new Euler(-0.95 + r(7) * 1.1, -Math.PI / 2 + r(5) * 1.9, r(11) * 1.2, 'YXZ'),
  );
}

interface Falling {
  z: number;
  speed: number;
  drop: number;
}

export class BallsView {
  readonly group = new Group();
  /** Flat shading where each ball meets the cloth. */
  readonly shades = new Group();
  private readonly meshes = new Map<number, Mesh>();
  private readonly falling = new Map<number, Falling>();
  private readonly spots: InstancedMesh;
  private readonly q = new Quaternion();
  private readonly axis = new Vector3();
  private readonly at = new Matrix4();
  /** Angular velocities at the last sample. */
  private before: Float64Array | undefined;

  constructor(
    readonly kind: TableKind,
    private readonly radius: number,
    ids: number[],
    labels: boolean,
  ) {
    const geometry = new SphereGeometry(radius, 48, 32);
    for (const id of ids) {
      const m = new Mesh(geometry, ballMaterial(ballTexture(kind, id, labels)));
      // A shadow map would draw a hard edge across the ball where the light ends.
      m.castShadow = true;
      m.userData.id = id;
      restingTurn(id, m.quaternion);
      this.meshes.set(id, m);
      this.group.add(m);
    }
    const shade = new MeshBasicMaterial({
      map: contactTexture(),
      transparent: true,
      depthWrite: false,
    });
    const spot = new PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    this.spots = new InstancedMesh(spot, shade, Math.max(1, ids.length));
    this.spots.instanceMatrix.setUsage(DynamicDrawUsage);
    this.spots.frustumCulled = false;
    this.shades.add(this.spots);
    around.balls = this.group.children;
    around.radius = radius;
  }

  /** Keeps the shading under the balls. Call before drawing. */
  settle(): void {
    const { radius, at, spots } = this;
    let n = 0;
    for (const m of this.meshes.values()) {
      const lift = m.position.y - radius;
      if (!m.visible || lift < -0.002 || lift > 0.12) continue;
      const size = radius * Math.max(0.6, 3.5 - lift * 24);
      at.makeScale(size, 1, size).setPosition(m.position.x, 0.0008, m.position.z);
      spots.setMatrixAt(n++, at);
    }
    spots.count = n;
    spots.instanceMatrix.needsUpdate = true;
  }

  get(id: number): Mesh | undefined {
    return this.meshes.get(id);
  }

  show(balls: readonly Ball[]): void {
    this.before = undefined;
    this.falling.clear();
    for (const b of balls) {
      const m = this.meshes.get(b.id);
      if (!m) continue;
      m.visible = b.state === 'on';
      m.position.copy(v3(b.x, b.y, b.z + this.radius));
    }
  }

  place(id: number, x: number, y: number): void {
    this.meshes.get(id)?.position.copy(v3(x, y, this.radius));
  }

  /** One playback sample: positions plus rolling from the angular velocity. */
  animate(balls: readonly Ball[], data: Float64Array, dt: number): void {
    const last = this.before?.length === data.length ? this.before : data;
    balls.forEach((b, i) => {
      const m = this.meshes.get(b.id);
      if (!m || b.state !== 'on') return;
      const o = i * 6;
      const z = data[o + 2]!;
      m.position.copy(v3(data[o]!, data[o + 1]!, z + this.radius));
      if (z < -0.4 * this.radius && this.overTable(m)) this.fall(b.id, m, z, dt);
      else m.visible = m.position.y > -0.8;
      this.turn(m, last, data, o + 3, dt);
    });
    this.before = data;
  }

  /** The spin changes between two samples, so long gaps are walked in small steps. */
  private turn(m: Mesh, a: Float64Array, b: Float64Array, o: number, dt: number): void {
    const { axis, q } = this;
    const fastest = Math.max(
      Math.hypot(a[o]!, a[o + 1]!, a[o + 2]!),
      Math.hypot(b[o]!, b[o + 1]!, b[o + 2]!),
    );
    const steps = Math.min(40, Math.max(1, Math.ceil((fastest * dt) / STEP)));
    for (let s = 0; s < steps; s++) {
      const k = (s + 0.5) / steps;
      const w = (n: number) => a[o + n]! + (b[o + n]! - a[o + n]!) * k;
      axis.copy(v3(w(0), w(1), w(2)));
      const speed = axis.length();
      if (speed < 1e-6) continue;
      m.quaternion.premultiply(q.setFromAxisAngle(axis.divideScalar(speed), (speed * dt) / steps));
    }
  }

  private overTable({ position: p }: Mesh): boolean {
    const t = around.table;
    return !t || (Math.abs(p.x) < t.halfL + 0.15 && Math.abs(p.z) < t.halfW + 0.15);
  }

  /** The recording ends just below the cloth: from there the ball keeps dropping. */
  private fall(id: number, m: Mesh, z: number, dt: number): void {
    let f = this.falling.get(id);
    if (!f) this.falling.set(id, (f = { z, speed: 0.4, drop: 0 }));
    if (z < f.z - 1e-7) {
      if (dt > 0) f.speed = Math.max(0.2, (f.z - z) / dt);
    } else {
      f.speed += 9.81 * dt;
      f.drop += f.speed * dt;
    }
    f.z = z;
    m.position.y -= f.drop;
    m.visible = m.position.y > GONE;
  }

  dispose(): void {
    this.spots.geometry.dispose();
    (this.spots.material as MeshBasicMaterial).dispose();
    this.spots.dispose();
    for (const m of this.meshes.values()) {
      // The pictures are shared by every rack.
      (m.material as MeshBasicMaterial).dispose();
      m.geometry.dispose();
    }
  }
}

/** Balls standing on a table that is only scenery, in one mesh. */
export function rackedBalls(t: Table, balls: readonly Ball[], cloth: string, glow: number): Mesh {
  const r = t.spec.ballRadius;
  const q = new Quaternion();
  const parts = balls.map((b): BufferGeometry => {
    const g = new SphereGeometry(r, 20, 14);
    const uv = g.getAttribute('uv');
    for (let i = 0; i < uv.count; i++) {
      const u = 0.004 + 0.992 * uv.getX(i);
      const v = 0.008 + 0.984 * uv.getY(i);
      uv.setXY(i, ((b.id % 4) + u) / 4, 1 - (Math.floor(b.id / 4) + 1 - v) / 8);
    }
    g.applyQuaternion(restingTurn(b.id, q));
    return g.translate(b.x, r, -b.y);
  });
  return new Mesh(merge(parts), ballMaterial(ballSheet(t.spec.kind), { cloth, glow }));
}
