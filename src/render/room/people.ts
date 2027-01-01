import { Group, InstancedMesh, Matrix4, MeshBasicMaterial, PlaneGeometry, Vector3 } from 'three';
import { LEVELS, type Level } from '../../bots/level';
import { makeFigure, type Figure } from '../../characters/figures';
import { contactTexture } from '../textures';
import { gripsFor, type Holder } from './grips';
import { besideTable, FLOOR_Y, HOMES, type Round, type Slot, type Stand } from './plan';

/** Closer to the camera than this, somebody would fill the picture. On foot people may be near. */
export const TOO_CLOSE = 0.8;
export const FACE_TO_FACE = 0.42;
/** Within this distance they notice you. */
const HELLO = 2.3;

/** The regulars: who stands where, and where they look. */
export class People {
  readonly group = new Group();
  private readonly figures = new Map<Level, Figure>();
  private readonly where = new Map<Level, Stand>();
  private readonly shades: InstancedMesh;
  private playing: Level[] = [];
  private slot: Slot = 'eight';
  /** Where those are who play darts or foosball, and what they hold. */
  private held = new Map<Level, Holder>();

  constructor() {
    this.shades = new InstancedMesh(
      new PlaneGeometry(0.85, 0.7).rotateX(-Math.PI / 2),
      new MeshBasicMaterial({ map: contactTexture(), transparent: true, depthWrite: false }),
      LEVELS.length,
    );
    this.shades.frustumCulled = false;
    this.group.add(this.shades);
  }

  add(level: Level): void {
    const f = makeFigure(level);
    this.figures.set(level, f);
    this.group.add(f.group);
    this.stand(level, this.spotFor(level));
  }

  setOpponents(levels: readonly Level[], slot: Slot): void {
    this.playing = [...new Set(levels)];
    this.slot = slot;
    for (const l of this.figures.keys()) this.stand(l, this.spotFor(l));
  }

  /** Sends the regulars who play to places of their own; everyone else goes home. */
  hold(held: ReadonlyMap<Level, Holder>): void {
    const gone = [...this.held.keys()].filter((l) => !held.has(l));
    this.held = new Map(held);
    for (const l of [...gone, ...held.keys()]) {
      const figure = this.figures.get(l);
      if (!figure) continue;
      this.stand(l, this.spotFor(l));
      const at = this.held.get(l);
      figure.act.grips = at && gripsFor(at, 1);
    }
  }

  react(level: Level, mood: 'happy' | 'sad'): void {
    this.figures.get(level)?.react(mood);
  }

  private spotFor(level: Level): Stand {
    const held = this.held.get(level);
    if (held) return held.stand;
    const i = this.playing.indexOf(level);
    return i < 0 ? HOMES[level] : besideTable(this.slot)[i]!;
  }

  private stand(level: Level, at: Stand): void {
    const f = this.figures.get(level);
    if (!f) return;
    this.where.set(level, at);
    f.group.position.set(at.x, FLOOR_Y, at.z);
    f.group.rotation.y = at.turn;
    const i = LEVELS.indexOf(level);
    // Nothing is drawn yet for a figure without a body.
    const size = f.group.children.length ? 1 : 0;
    this.shades.setMatrixAt(
      i,
      new Matrix4().makeScale(size, 1, size).setPosition(at.x, FLOOR_Y + 0.012, at.z),
    );
    this.shades.instanceMatrix.needsUpdate = true;
  }

  /** What is in the way of somebody walking. */
  get solids(): Round[] {
    return [...this.figures.keys()].map((l) => ({ ...this.where.get(l)!, r: 0.24 }));
  }

  /** `camera` in room coordinates, `eye` and `ball` in the world. */
  update(
    t: number,
    dt: number,
    camera: Vector3,
    eye: Vector3,
    ball: { x: number; y: number; z: number },
    hide: number,
  ): void {
    this.playing.forEach((l, i) => this.settle(l, i, camera));
    for (const [level, f] of this.figures) {
      const { x, z } = this.where.get(level)!;
      const gap = Math.hypot(camera.x - x, camera.z - z);
      f.group.visible = gap > hide;
      if (!f.group.visible) continue;
      const met = hide < TOO_CLOSE && gap < HELLO;
      f.lookAt(
        this.held.get(level)?.watch ??
          (this.playing.includes(level) ? ball : met ? eye : undefined),
      );
      f.update(t, dt);
    }
  }

  /** Steps aside when the camera comes to where somebody waits. */
  private settle(level: Level, i: number, camera: Vector3): void {
    const now = this.where.get(level);
    if (this.held.has(level)) return;
    if (!now || Math.hypot(camera.x - now.x, camera.z - now.z) > 1.15) return;
    const taken = this.playing.filter((l) => l !== level).map((l) => this.where.get(l));
    const free = besideTable(this.slot).filter(
      (s) =>
        !taken.some((t) => t && Math.hypot(t.x - s.x, t.z - s.z) < 0.6) &&
        Math.hypot(camera.x - s.x, camera.z - s.z) > 1.6,
    );
    const next = free[i % Math.max(1, free.length)];
    if (next) this.stand(level, next);
  }
}
