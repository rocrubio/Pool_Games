import { Group, HemisphereLight, PointLight, SpotLight, Vector3 } from 'three';
import type { TableKind } from '../../physics/table';
import { setBallLamps } from '../balls';
import type { Station } from '../station';
import { LAMP_Y, TABLES } from './plan';

interface Glow {
  at: readonly [number, number, number];
  colour: string;
  power: number;
  reach: number;
}
/** Seen from the table in use. */
const USUAL: readonly [Glow, Glow] = [
  { at: [-3.8, 1.3, 0.4], colour: '#ff4a30', power: 7, reach: 9 },
  { at: [3.6, 1.5, -1.6], colour: '#6f94d0', power: 4.5, reach: 9 },
];
/** In room coordinates. */
const MOODS: Partial<Record<Station, readonly [Glow, Glow]>> = {
  you: [
    { at: [-3.25, 1.05, -3.55], colour: '#ffd9b0', power: 7.5, reach: 7 },
    { at: [-4.9, 1.25, -5.7], colour: '#ff9a4e', power: 4, reach: 5 },
  ],
  bar: [
    { at: [0.95, 0.95, -5.1], colour: '#ffd3a2', power: 4.2, reach: 5 },
    { at: [-0.7, 1.1, -7.0], colour: '#ff9a45', power: 3.5, reach: 4 },
  ],
};

/** The only real lights: lamps over the table in use, and a little colour from the room. */
export class TableLight {
  readonly group = new Group();
  private spots: SpotLight[] = [];
  private power = 1;
  private size = 0;
  private readonly sign = new PointLight();
  private readonly street = new PointLight();

  constructor() {
    const sky = new HemisphereLight('#c08a6c', '#70402c', 0.95);
    this.group.add(sky, this.sign, this.street);
    this.mood('hub', new Vector3());
  }

  /**
   * The two small lights go where people need them. Usually they stand for the red sign and the
   * rainy street; at the mirror and the bar they light whoever stands there. `shift` is where
   * the room stands in the world.
   */
  mood(place: Station, shift: Vector3): void {
    const own = MOODS[place];
    (own ?? USUAL).forEach((m, i) => {
      const light = i ? this.street : this.sign;
      light.color.set(m.colour);
      light.intensity = m.power;
      light.distance = m.reach;
      light.position.set(...m.at);
      if (own) light.position.add(shift);
    });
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
