import {
  BufferGeometry,
  Float32BufferAttribute,
  Group,
  Mesh,
  MeshBasicMaterial,
  RingGeometry,
} from 'three';
import type { AimRay, PredictedPath } from '../physics/predict';
import { v3 } from './space';

const HEIGHT = 0.0015;

function ribbon(points: number[], width: number): BufferGeometry {
  const pos: number[] = [];
  const index: number[] = [];
  const n = points.length / 2;
  for (let i = 0; i < n; i++) {
    const p = Math.max(0, i - 1);
    const q = Math.min(n - 1, i + 1);
    let dx = points[q * 2]! - points[p * 2]!;
    let dy = points[q * 2 + 1]! - points[p * 2 + 1]!;
    const l = Math.hypot(dx, dy) || 1;
    dx *= width / 2 / l;
    dy *= width / 2 / l;
    const [x, y] = [points[i * 2]!, points[i * 2 + 1]!];
    pos.push(x - dy, HEIGHT, -(y + dx), x + dy, HEIGHT, -(y - dx));
    if (i < n - 1) index.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.setIndex(index);
  return g;
}

export class AimLines {
  readonly group = new Group();
  private readonly ray = new Group();
  private readonly paths = new Group();
  private readonly marker = new Mesh(new RingGeometry(1.25, 1.42, 48), undefined);
  private readonly materials = new Map<string, MeshBasicMaterial>();

  constructor() {
    this.marker.material = this.material('#ffc46b', 0.95);
    this.marker.rotation.x = -Math.PI / 2;
    this.marker.visible = false;
    this.group.add(this.ray, this.paths, this.marker);
  }

  /** `stubs` adds the short direction marks of level 3. */
  showRay(ray: AimRay | undefined, stubs: boolean, R: number): void {
    this.empty(this.ray);
    if (!ray) return;
    const { from, ghost } = ray;
    this.add(this.ray, [from.x, from.y, ghost.x, ghost.y], '#fff6df', 0.7);
    const ring = new Mesh(new RingGeometry(R * 0.93, R, 40), this.material('#fff6df', 0.7));
    ring.rotation.x = -Math.PI / 2;
    ring.position.copy(v3(ghost.x, ghost.y, HEIGHT));
    this.ray.add(ring);
    if (!stubs) return;
    const stub = (d: { x: number; y: number } | undefined, start: number, colour: string) => {
      if (!d) return;
      const a = [ghost.x + d.x * start, ghost.y + d.y * start];
      this.add(this.ray, [...a, a[0]! + d.x * 0.16, a[1]! + d.y * 0.16], colour, 0.9);
    };
    stub(ray.objectDir, 2 * R, '#ffb648');
    stub(ray.cueDir, 0, '#9fd6ff');
  }

  showPaths(paths: readonly PredictedPath[], colour: (ball: number) => string): void {
    this.empty(this.paths);
    for (const p of paths) this.add(this.paths, p.points, colour(p.ball), 0.75);
  }

  /** Ring around the called ball. */
  mark(ball: { x: number; y: number } | undefined, R: number): void {
    this.marker.visible = !!ball;
    if (!ball) return;
    this.marker.position.copy(v3(ball.x, ball.y, HEIGHT));
    this.marker.scale.setScalar(R);
  }

  clear(): void {
    this.marker.visible = false;
    this.empty(this.ray);
    this.empty(this.paths);
  }

  private add(to: Group, points: number[], colour: string, opacity: number): void {
    const m = new Mesh(ribbon(points, 0.0045), this.material(colour, opacity));
    m.renderOrder = 1;
    to.add(m);
  }

  private material(colour: string, opacity: number): MeshBasicMaterial {
    const key = colour + opacity;
    let m = this.materials.get(key);
    if (!m) {
      m = new MeshBasicMaterial({ color: colour, opacity, transparent: true, depthWrite: false });
      this.materials.set(key, m);
    }
    return m;
  }

  private empty(g: Group): void {
    for (const c of g.children) (c as Mesh).geometry.dispose();
    g.clear();
  }
}
