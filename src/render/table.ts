import {
  BackSide,
  BoxGeometry,
  BufferGeometry,
  CircleGeometry,
  CylinderGeometry,
  DoubleSide,
  ExtrudeGeometry,
  Float32BufferAttribute,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  Path,
  RingGeometry,
  Shape,
  ShapeGeometry,
  type Material,
} from 'three';
import { SNOOKER_MARKS, type Pocket, type Table } from '../physics/table';
import { v3 } from './space';
import { clothBump, clothTexture, woodTexture } from './textures';

interface Cut {
  p: Pocket;
  /** Angles where the hole crosses the bed edge, entering and leaving. */
  a0: number;
  a1: number;
}

/** Where each hole meets the edge of the bed, clockwise from the top-left pocket. */
function cuts(t: Table): Cut[] {
  const X = t.halfL + t.spec.cushionDepth;
  const Y = t.halfW + t.spec.cushionDepth;
  return t.pockets.map((p) => {
    const sx = Math.sign(p.ox);
    const sy = Math.sign(p.oy);
    const onY = { x: Math.sqrt(p.r ** 2 - (Y - Math.abs(p.y)) ** 2), y: sy * Y - p.y };
    const onX = { y: Math.sqrt(p.r ** 2 - (X - Math.abs(p.x)) ** 2), x: sx * X - p.x };
    const angle = (x: number, y: number) => Math.atan2(y, x);
    if (p.side) {
      const first = angle(-sy * onY.x, onY.y);
      return { p, a0: first, a1: angle(sy * onY.x, onY.y) };
    }
    const alongY = angle(-sx * onY.x, onY.y);
    const alongX = angle(onX.x, -sy * onX.y);
    // Going clockwise, the top-left and bottom-right corners are met on the short rail first.
    return sx * sy < 0 ? { p, a0: alongX, a1: alongY } : { p, a0: alongY, a1: alongX };
  });
}

/** Bed outline: `inner` gives the cloth, otherwise the opening in the wooden rail. */
function outline<T extends Path>(path: T, t: Table, inner: boolean): T {
  for (const { p, a0, a1 } of cuts(t)) path.absarc(p.x, p.y, p.r, a0, a1, !inner);
  path.closePath();
  return path;
}

function flat(geometry: BufferGeometry, material: Material, y: number): Mesh {
  const m = new Mesh(geometry, material);
  m.rotation.x = -Math.PI / 2;
  m.position.y = y;
  m.receiveShadow = true;
  return m;
}

function cushionGeometry(t: Table, railTop: number): BufferGeometry {
  const out: number[] = [];
  const quad = (a: number[], b: number[], c: number[], d: number[]) =>
    out.push(...a, ...b, ...c, ...a, ...c, ...d);
  const P = (p: { x: number; y: number }, z: number) => v3(p.x, p.y, z).toArray();
  for (const { nose, back } of t.pieces) {
    for (let i = 0; i < nose.length - 1; i++) {
      const [a, b] = [nose[i]!, nose[i + 1]!];
      const [c, d] = [back[i]!, back[i + 1]!];
      const under = (p: typeof a, q: typeof a) => {
        const l = Math.hypot(q.x - p.x, q.y - p.y) || 1;
        const k = Math.min(0.014, l) / l;
        return { x: p.x + (q.x - p.x) * k, y: p.y + (q.y - p.y) * k };
      };
      quad(P(a, t.noseZ), P(c, railTop), P(d, railTop), P(b, t.noseZ));
      quad(P(under(a, c), 0), P(a, t.noseZ), P(b, t.noseZ), P(under(b, d), 0));
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(out, 3));
  g.computeVertexNormals();
  return g;
}

export class TableView {
  readonly group = new Group();
  readonly railTop: number;
  private readonly cloth: MeshStandardMaterial;
  private readonly wood: MeshPhysicalMaterial;
  private readonly rings: Mesh[] = [];

  constructor(
    readonly table: Table,
    clothColour: string,
  ) {
    const t = table;
    const { spec } = t;
    this.railTop = t.noseZ + 0.006;
    this.cloth = new MeshStandardMaterial({
      color: clothColour,
      roughness: 0.95,
      side: DoubleSide,
    });

    const bed = flat(new ShapeGeometry(outline(new Shape(), t, true), 24), this.cloth, 0);
    const cushions = new Mesh(cushionGeometry(t, this.railTop), this.cloth);
    cushions.receiveShadow = true;

    const wood = (this.wood = new MeshPhysicalMaterial({
      color: '#5b2b1b',
      roughness: 0.42,
      clearcoat: 0.45,
      clearcoatRoughness: 0.38,
    }));
    const ox = t.halfL + spec.cushionDepth + spec.railWidth;
    const oy = t.halfW + spec.cushionDepth + spec.railWidth;
    const frame = new Shape();
    const r = 0.07;
    frame.moveTo(-ox + r, -oy);
    frame.lineTo(ox - r, -oy).absarc(ox - r, -oy + r, r, -Math.PI / 2, 0, false);
    frame.lineTo(ox, oy - r).absarc(ox - r, oy - r, r, 0, Math.PI / 2, false);
    frame.lineTo(-ox + r, oy).absarc(-ox + r, oy - r, r, Math.PI / 2, Math.PI, false);
    frame.lineTo(-ox, -oy + r).absarc(-ox + r, -oy + r, r, Math.PI, Math.PI * 1.5, false);
    frame.holes.push(outline(new Path(), t, false));
    const rail = flat(
      new ExtrudeGeometry(frame, {
        depth: 0.2,
        bevelEnabled: true,
        bevelSize: 0.004,
        bevelThickness: 0.004,
        bevelOffset: -0.004,
        bevelSegments: 2,
        curveSegments: 24,
      }),
      wood,
      this.railTop - 0.204,
    );
    rail.castShadow = true;
    this.group.add(bed, cushions, rail);

    const leather = new MeshStandardMaterial({ color: '#241812', roughness: 0.75, side: BackSide });
    const dark = new MeshBasicMaterial({ color: '#020202' });
    const trim = new MeshStandardMaterial({ color: '#b08a4c', metalness: 0.9, roughness: 0.28 });
    const glow = new MeshBasicMaterial({ color: '#ffc46b', transparent: true, opacity: 0.85 });
    for (const { p, a0, a1 } of cuts(t)) {
      const well = new Mesh(new CylinderGeometry(p.r, p.r, 0.14, 36, 1, true), leather);
      well.position.copy(v3(p.x, p.y, -0.0705));
      const bottom = flat(new CircleGeometry(p.r, 36), dark, -0.14);
      bottom.position.copy(v3(p.x, p.y, -0.14));
      const sweep = (((a0 - a1) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
      const lip = flat(new RingGeometry(p.r, p.r + 0.011, 40, 1, a1, sweep), trim, 0);
      lip.position.copy(v3(p.x, p.y, this.railTop + 0.001));
      const ring = flat(new RingGeometry(p.r - 0.012, p.r - 0.004, 40), glow, 0);
      ring.position.copy(v3(p.x, p.y, 0.003));
      ring.visible = false;
      this.rings.push(ring);
      this.group.add(well, bottom, lip, ring);
    }

    const legs = new MeshPhysicalMaterial({ color: '#2c140d', roughness: 0.4, clearcoat: 0.5 });
    for (const sx of spec.kind === 'snooker' ? [-1, 0, 1] : [-1, 1]) {
      for (const sy of [-1, 1]) {
        const leg = new Mesh(new CylinderGeometry(0.085, 0.055, 0.66, 20), legs);
        leg.position.copy(v3(sx * (ox - 0.22), sy * (oy - 0.2), -0.48));
        leg.castShadow = true;
        this.group.add(leg);
      }
    }
    this.addMarkings();
    this.addSights();
  }

  get colour(): string {
    return `#${this.cloth.color.getHexString()}`;
  }

  /** Cloth weave, wood grain and the chalk on the rail. */
  dress(): void {
    this.cloth.map = clothTexture();
    this.cloth.bumpScale = 0.35;
    this.wood.color.set('#ffffff');
    this.wood.map = woodTexture('#6b3420', '#1d0a05', 5, [1.4, 1.4]);
    this.cloth.needsUpdate = this.wood.needsUpdate = true;

    const { halfL, halfW, spec } = this.table;
    const paper = new MeshStandardMaterial({ color: '#23508a', roughness: 0.8 });
    const chalk = new MeshStandardMaterial({ color: '#5f97cf', roughness: 1 });
    const rail = halfW + spec.cushionDepth + spec.railWidth * 0.68;
    for (const [x, y, turn] of [
      [-halfL * 0.62, -rail, 0.4],
      [halfL * 0.38, rail, -0.3],
    ] as const) {
      const cube = new Mesh(new BoxGeometry(0.022, 0.02, 0.022), paper);
      cube.position.copy(v3(x, y, this.railTop + 0.01));
      cube.rotation.y = turn;
      cube.castShadow = true;
      const top = new Mesh(new CylinderGeometry(0.009, 0.0105, 0.003, 20), chalk);
      top.position.y = 0.0105;
      cube.add(top);
      this.group.add(cube);
    }
  }

  /** Only on High: it nearly halves the speed of drawing the cloth. */
  setBump(on: boolean): void {
    this.cloth.bumpMap = on ? clothBump() : null;
    this.cloth.needsUpdate = true;
  }

  setCloth(colour: string): void {
    this.cloth.color.set(colour);
  }

  highlight(pockets: readonly number[]): void {
    this.rings.forEach((r, i) => (r.visible = pockets.includes(i)));
  }

  private addMarkings(): void {
    const { table: t } = this;
    const paint = new MeshBasicMaterial({ color: '#e9e2d0', transparent: true, opacity: 0.4 });
    const add = (g: BufferGeometry, x: number, y: number) => {
      const m = flat(g, paint, 0);
      m.position.copy(v3(x, y, 0.0006));
      this.group.add(m);
    };
    const line = (x: number) => {
      const s = new Shape();
      s.moveTo(-0.0015, -t.halfW).lineTo(0.0015, -t.halfW);
      s.lineTo(0.0015, t.halfW).lineTo(-0.0015, t.halfW);
      add(new ShapeGeometry(s), x, 0);
    };
    if (t.spec.kind === 'pool') {
      line(-t.halfL / 2);
      for (const s of [-1, 1]) add(new CircleGeometry(0.006, 20), (s * t.halfL) / 2, 0);
      return;
    }
    const { baulkFromCushion, dRadius, blackFromTop } = SNOOKER_MARKS;
    const baulk = -t.halfL + baulkFromCushion;
    line(baulk);
    add(
      new RingGeometry(dRadius - 0.0015, dRadius + 0.0015, 64, 1, Math.PI / 2, Math.PI),
      baulk,
      0,
    );
    for (const [x, y] of [
      [baulk, 0],
      [baulk, dRadius],
      [baulk, -dRadius],
      [0, 0],
      [t.halfL / 2, 0],
      [t.halfL - blackFromTop, 0],
    ] as const) {
      add(new CircleGeometry(0.004, 16), x, y);
    }
  }

  private addSights(): void {
    const { table: t, railTop } = this;
    if (t.spec.kind !== 'pool') return;
    const pearl = new MeshStandardMaterial({ color: '#efe6d2', roughness: 0.25 });
    const off = t.spec.cushionDepth + t.spec.railWidth * 0.5;
    const add = (x: number, y: number) => {
      const m = flat(new CircleGeometry(0.008, 4), pearl, 0);
      m.position.copy(v3(x, y, railTop + 0.001));
      this.group.add(m);
    };
    for (const s of [-1, 1]) {
      for (let i = 1; i < 8; i++) {
        if (i !== 4) add(-t.halfL + (i * t.halfL) / 4, s * (t.halfW + off));
      }
      for (let i = 1; i < 4; i++) add(s * (t.halfL + off), -t.halfW + (i * t.halfW) / 2);
    }
  }
}
