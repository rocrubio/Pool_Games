import {
  BoxGeometry,
  CylinderGeometry,
  Group,
  LatheGeometry,
  Mesh,
  MeshStandardMaterial,
  SphereGeometry,
  TorusGeometry,
  Vector2,
  type BufferGeometry,
} from 'three';
import { drinkOf, type DrinkId, type Glass } from '../game/drinks';

type Outline = readonly (readonly [radius: number, height: number])[];
interface Shape {
  shell: Outline;
  /** The drink inside, from its bottom to its top when full. */
  drink: Outline;
}

const SHAPES: Record<Glass, Shape> = {
  pint: {
    shell: [
      [0, 0],
      [0.03, 0],
      [0.032, 0.012],
      [0.034, 0.05],
      [0.042, 0.1],
      [0.0425, 0.118],
      [0.041, 0.152],
    ],
    drink: [
      [0, 0.009],
      [0.029, 0.009],
      [0.032, 0.05],
      [0.0395, 0.1],
      [0.0395, 0.122],
      [0, 0.122],
    ],
  },
  wine: {
    shell: [
      [0, 0],
      [0.034, 0],
      [0.034, 0.002],
      [0.006, 0.008],
      [0.0036, 0.03],
      [0.0036, 0.085],
      [0.012, 0.096],
      [0.034, 0.118],
      [0.0405, 0.145],
      [0.038, 0.175],
      [0.032, 0.2],
    ],
    drink: [
      [0, 0.096],
      [0.012, 0.099],
      [0.032, 0.12],
      [0.038, 0.143],
      [0, 0.143],
    ],
  },
  tumbler: {
    shell: [
      [0, 0],
      [0.036, 0],
      [0.039, 0.006],
      [0.04, 0.085],
    ],
    drink: [
      [0, 0.012],
      [0.036, 0.012],
      [0.037, 0.045],
      [0, 0.045],
    ],
  },
  coupe: {
    shell: [
      [0, 0],
      [0.033, 0],
      [0.033, 0.002],
      [0.006, 0.008],
      [0.0036, 0.03],
      [0.0036, 0.092],
      [0.02, 0.1],
      [0.044, 0.118],
      [0.051, 0.142],
    ],
    drink: [
      [0, 0.1],
      [0.018, 0.103],
      [0.041, 0.12],
      [0.0475, 0.136],
      [0, 0.136],
    ],
  },
  highball: {
    shell: [
      [0, 0],
      [0.029, 0],
      [0.031, 0.005],
      [0.032, 0.155],
    ],
    drink: [
      [0, 0.009],
      [0.028, 0.009],
      [0.029, 0.128],
      [0, 0.128],
    ],
  },
  mug: {
    shell: [
      [0, 0],
      [0.03, 0],
      [0.037, 0.008],
      [0.0385, 0.09],
      [0.035, 0.09],
      [0.033, 0.012],
      [0, 0.01],
    ],
    drink: [
      [0, 0.06],
      [0.033, 0.06],
      [0.0345, 0.078],
      [0, 0.078],
    ],
  },
};

const clear = new MeshStandardMaterial({
  color: '#fff3e2',
  transparent: true,
  opacity: 0.26,
  roughness: 0.04,
  envMapIntensity: 4,
  depthWrite: false,
  side: 2,
});
const china = new MeshStandardMaterial({ color: '#1f6450', roughness: 0.25, envMapIntensity: 2 });
const foam = new MeshStandardMaterial({ color: '#fbf1da', roughness: 0.9, emissive: '#4a4030' });
const ice = new MeshStandardMaterial({
  color: '#eef8ff',
  transparent: true,
  opacity: 0.45,
  roughness: 0.1,
  envMapIntensity: 3,
});
const solid = (color: string): MeshStandardMaterial =>
  new MeshStandardMaterial({ color, roughness: 0.55 });
const lime = solid('#9ccc4a');
const cherry = solid('#b0142c');
const straw = solid('#f3e6cc');
const drinks = new Map<string, MeshStandardMaterial>();

function liquid(colour: string): MeshStandardMaterial {
  let m = drinks.get(colour);
  if (!m) {
    m = new MeshStandardMaterial({ color: colour, emissive: colour, roughness: 0.12 });
    // A drink holds the light of the room.
    m.emissiveIntensity = 0.32;
    m.envMapIntensity = 1.6;
    drinks.set(colour, m);
  }
  return m;
}

const turned = (o: Outline, sides = 24): LatheGeometry =>
  new LatheGeometry(
    o.map(([r, y]) => new Vector2(r, y)),
    sides,
  );

/** One glass with its drink, standing on the origin. */
export interface GlassModel {
  readonly group: Group;
  readonly id: DrinkId;
  /** 1 is as it was poured, 0 empty. */
  fill(k: number): void;
  dispose(): void;
}

export function makeGlass(id: DrinkId): GlassModel {
  const { glass, colour } = drinkOf(id);
  const shape = SHAPES[glass];
  const group = new Group();
  const made: BufferGeometry[] = [];
  const put = (g: BufferGeometry, m: MeshStandardMaterial, to: Group = group): Mesh => {
    made.push(g);
    const mesh = new Mesh(g, m);
    to.add(mesh);
    return mesh;
  };
  const low = shape.drink[0]![1];
  const high = shape.drink[shape.drink.length - 1]![1];
  const inside = put(turned(shape.drink.map(([r, y]) => [r, y - low])), liquid(colour));
  inside.position.y = low;
  // What floats goes down with the drink.
  const afloat = new Group();
  group.add(afloat);
  if (glass === 'pint') {
    const head = put(new CylinderGeometry(0.0405, 0.0395, 0.02, 24), foam, afloat);
    head.position.y = 0.01;
  }
  if (glass === 'highball') {
    for (const [x, y, z, a] of [
      [0.008, -0.012, 0.007, 0.5],
      [-0.01, -0.038, -0.004, 1.2],
      [0.005, 0.002, -0.012, 2.1],
    ] as const) {
      const cube = put(new BoxGeometry(0.02, 0.02, 0.02), ice, afloat);
      cube.position.set(x, y, z);
      cube.rotation.set(a * 0.4, a, 0.3);
    }
    if (id !== 'water') {
      const pipe = put(new CylinderGeometry(0.003, 0.003, 0.19, 8), straw);
      pipe.position.set(0.01, 0.11, 0.004);
      pipe.rotation.z = -0.16;
    }
    const wedge = put(new CylinderGeometry(0.022, 0.022, 0.005, 18), lime);
    wedge.position.set(-0.03, 0.155, 0.006);
    wedge.rotation.set(Math.PI / 2, 0.3, 0);
  }
  if (glass === 'coupe') {
    const fruit = id === 'green-baize' ? lime : cherry;
    const ball = put(new SphereGeometry(0.0095, 14, 10), fruit, afloat);
    ball.position.set(0.016, 0.003, 0.008);
    const pick = put(new CylinderGeometry(0.0009, 0.0009, 0.1, 6), straw, afloat);
    pick.position.set(0.0, 0.02, 0.0);
    pick.rotation.set(0.35, 0, 1.1);
  }
  if (glass === 'mug') {
    const ear = put(new TorusGeometry(0.022, 0.005, 8, 20, Math.PI), china);
    ear.position.set(0.037, 0.047, 0);
    ear.rotation.z = -Math.PI / 2;
  }
  const shell = put(turned(shape.shell, 32), glass === 'mug' ? china : clear);
  shell.renderOrder = 4;

  const fill = (k: number): void => {
    const on = k > 0.03;
    inside.visible = on;
    inside.scale.y = Math.max(0.03, k);
    afloat.visible = on;
    afloat.position.y = low + (high - low) * k;
  };
  fill(1);
  return {
    group,
    id,
    fill,
    dispose: () => {
      group.removeFromParent();
      made.forEach((g) => g.dispose());
    },
  };
}
