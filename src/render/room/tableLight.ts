import { Group, HemisphereLight, PointLight, SpotLight } from 'three';
import type { TableKind } from '../../physics/table';
import { setBallLamps } from '../balls';
import { LAMP_Y, TABLES } from './plan';

/** The only real lights: lamps over the table in use, and a little colour from the room. */
export class TableLight {
  readonly group = new Group();
  private spots: SpotLight[] = [];
  private power = 1;
  private size = 0;

  constructor() {
    const sky = new HemisphereLight('#c08a6c', '#70402c', 0.95);
    // The red sign from the east, the rainy street from the south-west.
    const sign = new PointLight('#ff4a30', 7, 9);
    sign.position.set(3.4, 1.2, 0.6);
    const street = new PointLight('#5f88c8', 5, 9);
    street.position.set(-4.4, 1.5, 2.4);
    this.group.add(sky, sign, street);
  }

  setKind(kind: TableKind): void {
    for (const s of this.spots) {
      this.group.remove(s, s.target);
      s.dispose();
    }
    const { lamps } = kind === 'snooker' ? TABLES.snooker : TABLES.eight;
    this.power = kind === 'snooker' ? 3.8 : 4.3;
    setBallLamps(lamps.map((x) => ({ x, y: LAMP_Y - 0.03, z: 0 })));
    this.spots = lamps.map((x) => {
      const s = new SpotLight('#ffe8cd', this.power, 6, 1.16, 0.75, 2);
      s.position.set(x, LAMP_Y - 0.03, 0);
      s.target.position.set(x, 0, 0);
      s.shadow.camera.near = 0.3;
      s.shadow.camera.far = 2.4;
      s.shadow.bias = -0.0006;
      s.shadow.normalBias = 0.006;
      s.shadow.radius = 3;
      this.group.add(s, s.target);
      return s;
    });
    this.setShadows(this.size);
  }

  setShadows(size: number): void {
    this.size = size;
    for (const s of this.spots) {
      s.castShadow = size > 0;
      if (size > 0) s.shadow.mapSize.set(size, size);
      s.shadow.map?.dispose();
      s.shadow.map = null;
    }
  }

  /** 0 is normal, 1 is as bright as it gets when the table is pointed at. */
  swell(k: number): void {
    for (const s of this.spots) s.intensity = this.power * (1 + 0.3 * k);
  }
}
