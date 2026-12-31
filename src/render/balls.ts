import {
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  PlaneGeometry,
  Quaternion,
  SphereGeometry,
  Vector3,
} from 'three';
import type { TableKind } from '../physics/table';
import type { Ball } from '../physics/types';
import { v3 } from './space';
import { ballTexture, contactTexture } from './textures';

export class BallsView {
  readonly group = new Group();
  /** Flat shading where each ball meets the cloth. */
  readonly shades = new Group();
  private readonly meshes = new Map<number, Mesh>();
  private readonly q = new Quaternion();
  private readonly axis = new Vector3();

  constructor(
    readonly kind: TableKind,
    private readonly radius: number,
    ids: number[],
    labels: boolean,
  ) {
    const spot = new PlaneGeometry(radius * 3.1, radius * 3.1).rotateX(-Math.PI / 2);
    const shade = new MeshBasicMaterial({
      map: contactTexture(),
      transparent: true,
      depthWrite: false,
    });
    const geometry = new SphereGeometry(radius, 48, 32);
    for (const id of ids) {
      const material = new MeshPhysicalMaterial({
        map: ballTexture(kind, id, labels),
        roughness: 0.12,
        clearcoat: 1,
        clearcoatRoughness: 0.04,
        envMapIntensity: 1.2,
      });
      const m = new Mesh(geometry, material);
      m.castShadow = m.receiveShadow = true;
      m.userData.id = id;
      // Tilt each one a little differently so a rack does not look stamped.
      m.quaternion.setFromAxisAngle(
        new Vector3(1, 0.3, 0).normalize(),
        -0.9 + ((id * 7) % 5) * 0.3,
      );
      this.meshes.set(id, m);
      this.group.add(m);
      const under = new Mesh(spot, shade);
      under.userData.id = id;
      this.shades.add(under);
    }
  }

  /** Keeps the shading under the balls. Call before drawing. */
  settle(): void {
    for (const s of this.shades.children) {
      const m = this.meshes.get(s.userData.id as number)!;
      s.visible = m.visible && Math.abs(m.position.y - this.radius) < 0.004;
      s.position.set(m.position.x, 0.0009, m.position.z);
    }
  }

  get(id: number): Mesh | undefined {
    return this.meshes.get(id);
  }

  show(balls: readonly Ball[]): void {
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
    balls.forEach((b, i) => {
      const m = this.meshes.get(b.id);
      if (!m || b.state !== 'on') return;
      const o = i * 6;
      const z = data[o + 2]!;
      m.position.copy(v3(data[o]!, data[o + 1]!, z + this.radius));
      m.visible = z > -0.12 || Math.abs(z) > 0.2;
      this.axis.copy(v3(data[o + 3]!, data[o + 4]!, data[o + 5]!));
      const w = this.axis.length();
      if (w > 1e-6) {
        this.q.setFromAxisAngle(this.axis.divideScalar(w), w * dt);
        m.quaternion.premultiply(this.q);
      }
    });
  }

  dispose(): void {
    const under = this.shades.children[0] as Mesh | undefined;
    under?.geometry.dispose();
    (under?.material as MeshBasicMaterial | undefined)?.dispose();
    for (const m of this.meshes.values()) {
      const mat = m.material as MeshPhysicalMaterial;
      mat.map?.dispose();
      mat.dispose();
      m.geometry.dispose();
    }
  }
}
