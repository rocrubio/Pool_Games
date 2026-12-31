import {
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  CapsuleGeometry,
  CatmullRomCurve3,
  Color,
  CylinderGeometry,
  Euler,
  LatheGeometry,
  Matrix3,
  Matrix4,
  Mesh,
  PlaneGeometry,
  Quaternion,
  SphereGeometry,
  TorusGeometry,
  TubeGeometry,
  Vector2,
  Vector3,
  type Material,
  type Object3D,
  type ShaderMaterial,
} from 'three';
import { createRng } from '../../physics/dmath';
import { lightAt, type Rgb } from './light';
import { FLOOR_Y } from './plan';

export interface Look {
  colour: string | Color;
  /** 0 matt to 1 mirror. */
  gloss?: number;
  metal?: number;
  /** Shines by itself with this strength instead of being lit. */
  emit?: number;
  /** Changes the colour over the surface; gets local coordinates. */
  paint?: (x: number, y: number, z: number, c: Color) => void;
  /** How far light creeps round the shape. */
  wrap?: number;
  /** Texture coordinates run along the longest side, in metres. */
  grain?: boolean;
  /** Where in the texture the 0 to 1 coordinates go: left, bottom, width, height. */
  region?: readonly [number, number, number, number];
}

interface Piece {
  geometry: BufferGeometry;
  matrix: Matrix4;
  look: Look;
}

const steps = (d: number, unit = 0.3): number => Math.max(1, Math.min(24, Math.ceil(d / unit)));

/** Collects still objects and turns them into one lit mesh per material. */
export class Batch {
  private readonly pieces = new Map<string, Piece[]>();
  private frame = new Matrix4();
  private readonly rng = createRng(77);

  /** Following pieces are placed relative to this point on the floor, turned about y. */
  at(x: number, z: number, turn = 0, h = 0): this {
    this.frame = new Matrix4()
      .makeRotationY(turn)
      .premultiply(new Matrix4().makeTranslation(x, FLOOR_Y + h, z));
    return this;
  }

  /** `h` is the height of the centre above the frame. */
  add(
    key: string,
    geometry: BufferGeometry,
    look: Look,
    x = 0,
    h = 0,
    z = 0,
    turn: readonly [number, number, number] = [0, 0, 0],
  ): this {
    const m = new Matrix4().compose(
      new Vector3(x, h, z),
      new Quaternion().setFromEuler(new Euler(...turn)),
      new Vector3(1, 1, 1),
    );
    let list = this.pieces.get(key);
    if (!list) this.pieces.set(key, (list = []));
    list.push({ geometry, matrix: m.premultiply(this.frame), look });
    return this;
  }

  box(
    key: string,
    size: readonly [number, number, number],
    look: Look,
    x: number,
    h: number,
    z: number,
    turn?: readonly [number, number, number],
  ): this {
    const [a, b, c] = size;
    return this.add(
      key,
      new BoxGeometry(a, b, c, steps(a), steps(b), steps(c)),
      look,
      x,
      h,
      z,
      turn,
    );
  }

  /** `r` is the radius at the bottom and at the top. */
  rod(
    key: string,
    r: readonly [number, number],
    length: number,
    look: Look,
    x: number,
    h: number,
    z: number,
    turn?: readonly [number, number, number],
    sides = 14,
  ): this {
    const g = new CylinderGeometry(r[1], r[0], length, sides, steps(length));
    return this.add(key, g, look, x, h, z, turn);
  }

  ball(key: string, r: number, look: Look, x: number, h: number, z: number, squash = 1): this {
    const g = new SphereGeometry(r, ...(r < 0.03 ? ([10, 7] as const) : ([16, 12] as const))).scale(
      1,
      squash,
      1,
    );
    return this.add(key, g, look, x, h, z);
  }

  ring(
    key: string,
    r: number,
    thick: number,
    look: Look,
    x: number,
    h: number,
    z: number,
    turn?: readonly [number, number, number],
  ): this {
    return this.add(
      key,
      new TorusGeometry(r, thick, thick < 0.006 ? 4 : 6, 28),
      look,
      x,
      h,
      z,
      turn,
    );
  }

  /** Turned shape from [radius, height] pairs. */
  lathe(
    key: string,
    outline: readonly (readonly [number, number])[],
    look: Look,
    x: number,
    h: number,
    z: number,
    sides = Math.max(...outline.map(([r]) => r)) < 0.06 ? 12 : 20,
  ): this {
    const points = outline.map(([r, y]) => new Vector2(r, y));
    if (points[0]!.y > points[points.length - 1]!.y) points.reverse();
    const g = new LatheGeometry(points, sides);
    return this.add(key, g, look, x, h, z);
  }

  tube(
    key: string,
    points: readonly (readonly [number, number, number])[],
    r: number,
    look: Look,
    segments = 24,
    closed = false,
  ): this {
    const curve = new CatmullRomCurve3(
      points.map((p) => new Vector3(...p)),
      closed,
    );
    return this.add(key, new TubeGeometry(curve, segments, r, r < 0.012 ? 5 : 8, closed), look);
  }

  capsule(
    key: string,
    r: number,
    length: number,
    look: Look,
    x: number,
    h: number,
    z: number,
    turn?: readonly [number, number, number],
  ): this {
    return this.add(
      key,
      new CapsuleGeometry(r, length, 5, 12, steps(length, 0.15)),
      look,
      x,
      h,
      z,
      turn,
    );
  }

  /** Upright picture facing +z. */
  card(
    key: string,
    w: number,
    hh: number,
    look: Look,
    x: number,
    h: number,
    z: number,
    turn?: readonly [number, number, number],
  ): this {
    const g = new PlaneGeometry(w, hh, steps(w), steps(hh));
    return this.add(key, g, look, x, h, z, turn);
  }

  /** Works out the light, one mesh at a time. */
  *bake(materials: Record<string, ShaderMaterial>, to: (m: Mesh, key: string) => void) {
    for (const [key, list] of this.pieces) {
      const out = new Merged(list);
      for (const p of list) {
        out.push(p, this.rng);
        yield;
      }
      const mesh = new Mesh(out.finish(), materials[key]);
      mesh.matrixAutoUpdate = false;
      to(mesh, key);
    }
    this.pieces.clear();
  }
}

const tone = new Color();
const light: Rgb = [0, 0, 0];

/** One growing geometry with position, normal, uv, tint and finish. */
export class Merged {
  private readonly position: Float32Array;
  private readonly normal: Float32Array;
  private readonly uv: Float32Array;
  private readonly tint: Float32Array;
  private readonly sheen: Float32Array;
  private readonly index: Uint32Array;
  private v = 0;
  private i = 0;

  constructor(pieces: readonly { geometry: BufferGeometry }[]) {
    let v = 0;
    let i = 0;
    for (const { geometry: g } of pieces) {
      const n = g.getAttribute('position').count;
      v += n;
      i += g.index?.count ?? n;
    }
    this.position = new Float32Array(v * 3);
    this.normal = new Float32Array(v * 3);
    this.uv = new Float32Array(v * 2);
    this.tint = new Float32Array(v * 3);
    this.sheen = new Float32Array(v * 2);
    this.index = new Uint32Array(i);
  }

  push({ geometry: g, matrix, look }: Piece, rng: () => number): void {
    const pos = g.getAttribute('position');
    const nor = g.getAttribute('normal');
    const uv = g.getAttribute('uv');
    const turn = new Matrix3().getNormalMatrix(matrix);
    const base = new Color(look.colour);
    const p = new Vector3();
    const n = new Vector3();
    const { grain, region, emit, paint } = look;
    g.computeBoundingBox();
    const size = g.boundingBox!.getSize(new Vector3()).toArray();
    const long = size.indexOf(Math.max(...size));
    const shift = [rng(), rng()] as const;
    const first = this.v;
    for (let k = 0; k < pos.count; k++, this.v++) {
      const v = this.v;
      p.fromBufferAttribute(pos, k);
      n.fromBufferAttribute(nor, k);
      tone.copy(base);
      paint?.(p.x, p.y, p.z, tone);
      if (grain) {
        const at = p.toArray();
        const face = n.toArray().map(Math.abs);
        const side = [0, 1, 2].filter((a) => a !== long).sort((a, b) => face[a]! - face[b]!)[0]!;
        this.uv[v * 2] = at[long]! * 0.8 + shift[0];
        this.uv[v * 2 + 1] = (at[side]! + (face[side]! > 0.7 ? 0.13 : 0)) * 1.6 + shift[1];
      } else if (uv) {
        const [a, b, w, h] = region ?? [0, 0, 1, 1];
        this.uv[v * 2] = a + uv.getX(k) * w;
        this.uv[v * 2 + 1] = b + uv.getY(k) * h;
      }
      p.applyMatrix4(matrix);
      n.applyMatrix3(turn).normalize();
      this.position.set([p.x, p.y, p.z], v * 3);
      this.normal.set([n.x, n.y, n.z], v * 3);
      if (emit) tone.multiplyScalar(emit);
      else shade(p, n, tone, look.wrap);
      this.tint.set([tone.r, tone.g, tone.b], v * 3);
      this.sheen.set([look.gloss ?? 0.12, look.metal ?? 0], v * 2);
    }
    const count = g.index?.count ?? pos.count;
    for (let k = 0; k < count; k++) this.index[this.i++] = first + (g.index?.getX(k) ?? k);
    g.dispose();
  }

  finish(): BufferGeometry {
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(this.position, 3));
    g.setAttribute('normal', new BufferAttribute(this.normal, 3));
    g.setAttribute('uv', new BufferAttribute(this.uv, 2));
    g.setAttribute('tint', new BufferAttribute(this.tint, 3));
    g.setAttribute('finish', new BufferAttribute(this.sheen, 2));
    g.setIndex(new BufferAttribute(this.index, 1));
    return g;
  }
}

/** Multiplies a colour by the light that falls on it. */
export function shade(p: Vector3, n: Vector3, c: Color, wrap?: number): void {
  lightAt(p.x, p.y, p.z, n.x, n.y, n.z, light, wrap);
  // Less light gets in close to the floor.
  const h = Math.min(1, Math.max(0, (p.y - FLOOR_Y) / 0.4));
  const k = n.y > 0.9 ? 1 : 0.5 + 0.5 * h;
  c.r *= light[0] * k;
  c.g *= light[1] * k;
  c.b *= light[2] * k;
}

export const isMesh = (o: Object3D): o is Mesh<BufferGeometry, Material> => 'isMesh' in o;
