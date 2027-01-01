import { Group, Vector3 } from 'three';
import type { AvatarLook } from '../../characters/look';
import { SIPS, type DrinkId } from '../../game/drinks';
import { makeGlass, type GlassModel } from '../glasses';
import { Body } from './body';
import { FLOOR_Y, KEEPER, SERVED } from './plan';

/** The one behind the bar. */
const LOOK: AvatarLook = {
  skin: 'bronze',
  face: 'oval',
  eyes: 'hazel',
  hair: 'bun',
  hairColour: 'black',
  beard: 'none',
  glasses: 'round',
  build: 'medium',
  height: 'medium',
  top: 'waistcoat',
  topColour: 'forest',
  trousers: 'charcoal',
  shoes: 'charcoal',
};

/** Seconds: turned to the shelves, back again, and the glass put down. */
const AWAY = 0.5;
const BACK = 1.35;
const DOWN = 1.85;
/** How long a full glass stands there before it is picked up. */
const STANDS = 1.1;
const SERVING = DOWN + STANDS;

const smooth = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Serves one drink at a time: to the shelves and back, and the glass stands on the counter. */
export class Keeper {
  readonly group = new Group();
  private body: Body | undefined;
  private since = Infinity;
  private order: DrinkId | undefined;
  private glass: GlassModel | undefined;
  private readonly at = new Vector3(SERVED.x, SERVED.y, SERVED.z);

  enter(): void {
    this.body = new Body(LOOK);
    this.group.add(this.body.group);
  }

  serve(id: DrinkId): void {
    this.clear();
    this.order = id;
    this.since = 0;
  }

  /** The glass has stood there long enough to be picked up. */
  get ready(): boolean {
    return !!this.glass && this.since >= SERVING;
  }

  /** Takes the glass off the counter and says where it stood, in room coordinates. */
  take(): Vector3 | undefined {
    this.order = undefined;
    if (!this.glass) return undefined;
    this.clear();
    return this.at;
  }

  private clear(): void {
    this.glass?.dispose();
    this.glass = undefined;
  }

  /** `eye` in world space, `near` whether somebody stands at the bar. */
  update(t: number, dt: number, eye: Vector3, near: boolean): void {
    const { body } = this;
    if (!body) return;
    this.since += dt;
    const s = this.since;
    const away = smooth(0, AWAY, s) * (1 - smooth(BACK - 0.35, BACK, s));
    const serving = s < DOWN + 0.4;
    const idle = near ? 0 : 0.55 * Math.sin(t * 0.21);
    body.group.position.set(
      KEEPER.x + 0.28 * away + 0.1 * Math.sin(t * 0.13),
      FLOOR_Y,
      KEEPER.z + 0.3 * smooth(BACK, DOWN, s) * (1 - smooth(DOWN, DOWN + 0.5, s)),
    );
    body.group.rotation.y = idle + Math.PI * 0.94 * away;
    const pouring = serving && s > AWAY + 0.25 && s < DOWN && this.order;
    body.carry(pouring ? { id: this.order!, sips: SIPS } : undefined);
    body.lookAt(near && away < 0.3 ? eye : undefined);
    body.update(t, dt, 0);
    if (this.order && s >= DOWN && !this.glass) {
      this.glass = makeGlass(this.order);
      this.group.add(this.glass.group);
      this.order = undefined;
    }
    if (this.glass) {
      // Slides the last bit over the stone.
      const k = smooth(DOWN, DOWN + 0.35, s);
      this.glass.group.position.set(this.at.x, this.at.y, this.at.z - 0.16 * (1 - k));
    }
  }
}
