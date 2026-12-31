import {
  AdditiveBlending,
  BackSide,
  BoxGeometry,
  Color,
  CylinderGeometry,
  Group,
  HemisphereLight,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  PMREMGenerator,
  PointLight,
  Scene,
  SpotLight,
  type Texture,
  type WebGLRenderer,
} from 'three';
import type { Table } from '../physics/table';
import { neonTexture, woodTexture } from './textures';

export const FLOOR_Y = -0.82;
const LAMP_Y = 1.15;

/** What the balls reflect: a dark room with the lamps above the table. */
export function environment(renderer: WebGLRenderer): Texture {
  const s = new Scene();
  s.background = new Color('#0a0706');
  const box = (w: number, h: number, d: number, x: number, y: number, z: number, c: Color) => {
    const m = new Mesh(new BoxGeometry(w, h, d), new MeshBasicMaterial({ color: c, side: 2 }));
    m.position.set(x, y, z);
    s.add(m);
  };
  for (const x of [-2.4, 0, 2.4]) box(1.3, 0.05, 0.9, x, 4, 0, new Color(16, 12.5, 8.5));
  box(5, 0.8, 0.1, 0, 0.8, -7, new Color(1.6, 0.35, 0.2));
  box(0.1, 1.2, 4, -7, 0.6, 0, new Color(0.2, 0.5, 0.7));
  box(20, 0.1, 20, 0, -3, 0, new Color(0.05, 0.035, 0.025));
  const pmrem = new PMREMGenerator(renderer);
  const { texture } = pmrem.fromScene(s, 0.02);
  pmrem.dispose();
  return texture;
}

/** The room and its lights, sized to the table. */
export class Lounge {
  readonly group = new Group();
  private readonly spots: SpotLight[] = [];

  constructor(table: Table) {
    const { spec } = table;
    const g = this.group;

    const floorWood = woodTexture('#2b1a12', '#0b0503', 21);
    floorWood.repeat.set(7, 7);
    const floor = new Mesh(
      new PlaneGeometry(14, 14),
      new MeshStandardMaterial({ map: floorWood, roughness: 0.55 }),
    );
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = FLOOR_Y;
    floor.receiveShadow = true;

    const walls = new Mesh(
      new BoxGeometry(14, 3.6, 11),
      new MeshStandardMaterial({ color: '#5a2c24', roughness: 0.9, side: BackSide }),
    );
    walls.position.y = FLOOR_Y + 1.8;
    g.add(floor, walls);

    const panel = new MeshStandardMaterial({ color: '#3a1d12', roughness: 0.5 });
    // The bar is at the foot end, where the players look on the break.
    const end = new Group();
    end.rotation.y = -Math.PI / 2;
    end.position.x = 1.5;
    g.add(end);
    const bar = new Mesh(new BoxGeometry(6, 1.1, 0.6), panel);
    bar.position.set(0, FLOOR_Y + 0.55, -4.6);
    const shelf = new Mesh(new BoxGeometry(6, 0.05, 0.3), panel);
    shelf.position.set(0, FLOOR_Y + 1.5, -5.3);
    end.add(bar, shelf);
    const glass = ['#7a4a12', '#23513a', '#6b1e1e', '#264a63'].map(
      (c) =>
        new MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: 0.5, roughness: 0.1 }),
    );
    for (let i = 0; i < 22; i++) {
      const h = 0.22 + ((i * 7) % 4) * 0.03;
      const b = new Mesh(new CylinderGeometry(0.03, 0.045, h, 10), glass[(i * 5) % 4]);
      b.position.set(-2.75 + i * 0.26, FLOOR_Y + 1.525 + h / 2, -5.3);
      end.add(b);
    }

    const sign = new Mesh(
      new PlaneGeometry(3.4, 0.85),
      new MeshBasicMaterial({
        map: neonTexture('Last Frame', '#ff5a36'),
        transparent: true,
        blending: AdditiveBlending,
        depthWrite: false,
      }),
    );
    sign.position.set(0, FLOOR_Y + 2.2, -5.4);
    const signGlow = new PointLight('#ff5a36', 14, 9);
    signGlow.position.set(0, FLOOR_Y + 2.4, -4.8);
    const sideGlow = new PointLight('#2f9ac4', 16, 10);
    sideGlow.position.set(-6, 0.8, 1);
    const barGlow = new PointLight('#ffb066', 8, 6);
    barGlow.position.set(0, FLOOR_Y + 1.9, -4.9);
    end.add(sign, signGlow, barGlow);
    g.add(sideGlow, new HemisphereLight('#ffdfb8', '#2a1a12', 0.5));

    const shade = new MeshStandardMaterial({ color: '#15392b', roughness: 0.4, side: BackSide });
    const shadeOut = new MeshStandardMaterial({ color: '#0f2b20', roughness: 0.35 });
    const bulb = new MeshBasicMaterial({ color: new Color(2.4, 1.9, 1.3) });
    const xs = spec.kind === 'snooker' ? [-1.2, 0, 1.2] : [-0.7, 0.7];
    for (const x of xs) {
      const cone = new CylinderGeometry(0.07, 0.25, 0.2, 40, 1, true);
      const outer = new Mesh(cone, shadeOut);
      const inner = new Mesh(cone, shade);
      const lamp = new Mesh(new CylinderGeometry(0.07, 0.07, 0.02, 24), bulb);
      const cord = new Mesh(new CylinderGeometry(0.006, 0.006, 1.6, 6), shadeOut);
      outer.position.set(x, LAMP_Y, 0);
      inner.position.copy(outer.position);
      lamp.position.set(x, LAMP_Y - 0.02, 0);
      cord.position.set(x, LAMP_Y + 0.9, 0);
      g.add(outer, inner, lamp, cord);

      const spot = new SpotLight(
        '#ffe2b8',
        spec.kind === 'snooker' ? 6.5 : 7.5,
        7,
        1.12,
        0.65,
        1.7,
      );
      spot.position.set(x, LAMP_Y - 0.03, 0);
      spot.target.position.set(x, 0, 0);
      spot.shadow.camera.near = 0.3;
      spot.shadow.camera.far = 3;
      spot.shadow.bias = -0.0004;
      spot.shadow.normalBias = 0.004;
      spot.shadow.radius = 5;
      this.spots.push(spot);
      g.add(spot, spot.target);
    }
  }

  /** The shades would block the view from above. */
  setLampsVisible(on: boolean): void {
    for (const o of this.group.children) {
      if (o instanceof Mesh && o.position.y > LAMP_Y - 0.1 && Math.abs(o.position.z) < 0.01) {
        o.visible = on;
      }
    }
  }

  setShadows(size: number): void {
    for (const s of this.spots) {
      s.castShadow = size > 0;
      if (size > 0) s.shadow.mapSize.set(size, size);
      s.shadow.map?.dispose();
      s.shadow.map = null;
    }
  }
}
