import {
  AdditiveBlending,
  BufferGeometry,
  CircleGeometry,
  DoubleSide,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  RingGeometry,
  type Material,
} from 'three';
import { getTable, SNOOKER_MARKS, type Table, type TableKind } from '../physics/table';
import { rackBalls, type RackKind } from '../rules/racks';
import { ballLight, rackedBalls } from './balls';
import { around } from './hands/around';
import { bedSize, clothGeometry, ClothMaterial } from './parts/cloth';
import { merge, paint } from './parts/mesh';
import {
  ballRails,
  chalkPlaces,
  glowGeometry,
  netGeometry,
  trimGeometry,
  wellGeometry,
} from './parts/pockets';
import { feet, woodGeometry } from './parts/rails';
import {
  clothBump,
  clothShade,
  clothTexture,
  dustTexture,
  netTexture,
  plateTexture,
  railTexture,
  type ShadePlan,
} from './textures';

const railHeight = (t: Table): number => t.noseZ + 0.006;

function shadePlan(t: Table): ShadePlan {
  const snooker = t.spec.kind === 'snooker';
  const baulk = -t.halfL + SNOOKER_MARKS.baulkFromCushion;
  return {
    key: t.spec.kind,
    size: bedSize(t),
    play: [t.halfL, t.halfW],
    head: snooker ? baulk : -t.halfL / 2,
    foot: t.halfL / 2,
  };
}

/** Lines and spots on the cloth. */
function markings(t: Table): BufferGeometry {
  const z = 0.0004;
  const flat = (g: BufferGeometry, x: number, y: number) =>
    g.rotateX(-Math.PI / 2).translate(x, z, -y);
  const line = (x: number) => flat(new PlaneGeometry(0.0026, 2 * t.halfW - 0.004), x, 0);
  if (t.spec.kind === 'pool') {
    return merge([
      line(-t.halfL / 2),
      ...[-1, 1].map((s) => flat(new CircleGeometry(0.0055, 24), (s * t.halfL) / 2, 0)),
    ]);
  }
  const { baulkFromCushion, dRadius, blackFromTop } = SNOOKER_MARKS;
  const baulk = -t.halfL + baulkFromCushion;
  const half = new RingGeometry(dRadius - 0.0013, dRadius + 0.0013, 72, 1, Math.PI / 2, Math.PI);
  return merge([
    line(baulk),
    flat(half, baulk, 0),
    ...(
      [
        [baulk, 0],
        [baulk, dRadius],
        [baulk, -dRadius],
        [0, 0],
        [t.halfL / 2, 0],
        [t.halfL - blackFromTop, 0],
      ] as const
    ).map(([x, y]) => flat(new CircleGeometry(0.004, 18), x, y)),
  ]);
}

export class TableView {
  readonly group = new Group();
  readonly railTop: number;
  private readonly cloth: ClothMaterial;
  private readonly wood: MeshStandardMaterial;
  private readonly rings: Mesh[] = [];

  constructor(
    readonly table: Table,
    clothColour: string,
  ) {
    const t = table;
    const top = (this.railTop = railHeight(t));
    around.table = t;
    around.railTop = top;
    ballLight.cloth.set(clothColour);

    this.cloth = new ClothMaterial(clothColour);
    this.add(clothGeometry(t, top), this.cloth).receiveShadow = true;

    this.wood = new MeshStandardMaterial({ color: '#5b2b1b', roughness: 0.36, vertexColors: true });
    const wood = this.add(woodGeometry(t, top), this.wood);
    wood.castShadow = wood.receiveShadow = true;

    const trim = new MeshStandardMaterial({ roughness: 0.48, vertexColors: true });
    const small = this.add(trimGeometry(t, top), trim);
    small.castShadow = small.receiveShadow = true;
    this.add(wellGeometry(t, top), new MeshBasicMaterial({ vertexColors: true }));

    const brass = new MeshStandardMaterial({ color: '#c9974e', metalness: 0.85, roughness: 0.3 });
    const snooker = t.spec.kind === 'snooker';
    this.add(merge([...feet(t), ...(snooker ? ballRails(t) : [])]), brass);

    const paintwork = new MeshLambertMaterial({
      color: '#fff8e6',
      transparent: true,
      opacity: snooker ? 0.62 : 0.5,
      depthWrite: false,
    });
    this.add(markings(t), paintwork).receiveShadow = true;

    const glow = new MeshBasicMaterial({
      vertexColors: true,
      transparent: true,
      blending: AdditiveBlending,
      side: DoubleSide,
      depthWrite: false,
    });
    t.pockets.forEach((_, i) => {
      const ring = this.add(glowGeometry(t, i, top), glow);
      ring.visible = false;
      ring.renderOrder = 2;
      this.rings.push(ring);
    });
  }

  get colour(): string {
    return `#${this.cloth.color.getHexString()}`;
  }

  /** Cloth weave, wood grain, name plate and the dust round the chalk. */
  dress(): void {
    const { table: t, railTop } = this;
    this.cloth.dress(clothTexture(), clothShade(shadePlan(t)));
    this.wood.color.set('#ffffff');
    this.wood.map = railTexture();
    this.wood.needsUpdate = true;

    const plate = new MeshStandardMaterial({
      map: plateTexture(),
      metalness: 0.55,
      roughness: 0.34,
    });
    // Read from the head of the table, looking along it.
    const face = new PlaneGeometry(0.128, 0.024).rotateX(-Math.PI / 2).rotateY(-Math.PI / 2);
    const out = t.halfL + t.spec.cushionDepth + t.spec.railWidth * 0.75;
    this.add(face.translate(-out, railTop + 0.0008, 0), plate).receiveShadow = true;

    const dust = new MeshLambertMaterial({
      map: dustTexture(),
      transparent: true,
      depthWrite: false,
    });
    const spots = chalkPlaces(t).map(([x, y, a]) =>
      new PlaneGeometry(0.09, 0.07)
        .rotateX(-Math.PI / 2)
        .rotateY(a)
        .translate(x + 0.012, railTop + 0.0005, -y),
    );
    this.add(merge(spots), dust);
    if (t.spec.kind === 'snooker') {
      const net = new MeshStandardMaterial({
        map: netTexture(),
        alphaTest: 0.4,
        side: DoubleSide,
        roughness: 0.9,
      });
      this.add(netGeometry(t, railTop), net);
    }
  }

  /** Only on High: it nearly halves the speed of drawing the cloth. */
  setBump(on: boolean): void {
    this.cloth.bumpMap = on ? clothBump() : null;
    this.cloth.bumpScale = 0.3;
    this.cloth.needsUpdate = true;
  }

  setCloth(colour: string): void {
    this.cloth.color.set(colour);
    ballLight.cloth.set(colour);
  }

  highlight(pockets: readonly number[]): void {
    this.rings.forEach((r, i) => (r.visible = pockets.includes(i)));
  }

  private add(geometry: BufferGeometry, material: Material): Mesh {
    const m = new Mesh(geometry, material);
    this.group.add(m);
    return m;
  }
}

/**
 * A table nobody plays on, with its balls racked: four draw calls and no lamps of its own.
 * `glow` is the light it seems to get from its own lamp, 0 for none.
 */
export function staticTable(
  kind: TableKind,
  cloth: string,
  rack: RackKind = kind === 'snooker' ? 'snooker' : '8-ball',
  glow = 0.55,
): Group {
  const t = getTable(kind);
  const top = railHeight(t);
  const balls = rackBalls(rack, 7);
  const r = t.spec.ballRadius;
  const plan = { ...shadePlan(t), balls: balls.map(({ x, y }) => ({ x, y, r })) };
  plan.key = `${kind}-${rack}`;
  const felt = new ClothMaterial(cloth, glow);
  felt.dress(clothTexture(), clothShade(plan));

  const wood = new MeshLambertMaterial({ map: railTexture(), vertexColors: true });
  wood.emissive.set('#ffffff');
  wood.emissiveMap = railTexture();
  wood.emissiveIntensity = glow * 0.22;
  const trim = new MeshLambertMaterial({ vertexColors: true, side: DoubleSide });
  const marks = paint(markings(t), kind === 'snooker' ? '#b9c4ae' : '#a9b6b8');

  const g = new Group();
  g.add(
    new Mesh(clothGeometry(t, top), felt),
    new Mesh(woodGeometry(t, top), wood),
    new Mesh(merge([trimGeometry(t, top), wellGeometry(t, top), marks]), trim),
    rackedBalls(t, balls, cloth, glow),
  );
  return g;
}
