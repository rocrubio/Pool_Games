import {
  BackSide,
  BufferAttribute,
  BufferGeometry,
  Color,
  Group,
  Mesh,
  SphereGeometry,
  Vector3,
  type Material,
  type Object3D,
  type ShaderMaterial,
  type Texture,
} from 'three';
import { TessellateModifier } from 'three/examples/jsm/modifiers/TessellateModifier.js';
import { getTable } from '../../physics/table';
import { rackBalls } from '../../rules/racks';
import { TableView } from '../table';
import { ballColour } from '../textures';
import { isMesh, shade } from './batch';
import type { Slices } from './paint';
import { TABLES, type Slot } from './plan';
import { surface } from './surface';

/** The table as somebody would see it from across the room: never touched, never moved. */
function model(slot: Slot): Object3D {
  const { kind, cloth } = TABLES[slot];
  const view = new TableView(getTable(kind), cloth);
  view.dress();
  const g = new Group();
  g.add(view.group, balls(slot));
  return g;
}

function balls(slot: Slot): Group {
  const { kind } = TABLES[slot];
  const g = new Group();
  const { ballRadius } = getTable(kind).spec;
  const game = slot === 'snooker' ? 'snooker' : slot === 'nine' ? '9-ball' : '8-ball';
  const shell = new SphereGeometry(ballRadius, 20, 14);
  for (const b of rackBalls(game, 7)) {
    const geometry = shell.clone();
    const tint: number[] = [];
    const colour = new Color(ballColour(kind, b.id));
    const white = new Color('#f4efe2');
    const pos = geometry.getAttribute('position');
    for (let i = 0; i < pos.count; i++) {
      const band = Math.abs(pos.getY(i)) / ballRadius;
      const c = kind === 'pool' && b.id > 8 && band > 0.6 ? white : colour;
      tint.push(c.r, c.g, c.b);
    }
    geometry.setAttribute('color', new BufferAttribute(new Float32Array(tint), 3));
    const m = new Mesh(geometry);
    m.rotation.set(b.id * 1.3, b.id * 2.1, b.id * 0.7);
    m.position.set(b.x, ballRadius, -b.y);
    m.userData.gloss = 1;
    g.add(m);
  }
  return g;
}

interface Part {
  position: number[];
  normal: number[];
  uv: number[];
  tint: number[];
  finish: number[];
  map: Texture | null;
}

interface Paint extends Material {
  color?: Color;
  map?: Texture | null;
  roughness?: number;
  metalness?: number;
  clearcoat?: number;
  isMeshBasicMaterial?: boolean;
  vertexColors: boolean;
}

/**
 * Turns any object into meshes with the light painted on: one per texture. Faces are cut
 * small enough to show how the light falls off.
 */
export function* freeze(source: Object3D, x: number, z: number): Slices<Mesh[]> {
  source.position.set(x, 0, z);
  source.updateMatrixWorld(true);
  const meshes: Mesh<BufferGeometry, Material | Material[]>[] = [];
  source.traverse((o) => {
    if (isMesh(o) && o.visible) meshes.push(o);
  });
  const parts = new Map<Texture | null, Part>();
  const p = new Vector3();
  const n = new Vector3();
  const c = new Color();
  const uvAt = new Vector3();
  for (const m of meshes) {
    const material = (Array.isArray(m.material) ? m.material[0] : m.material) as Paint;
    if (material.transparent && material.opacity < 0.2) continue;
    const map = material.map ?? null;
    let part = parts.get(map);
    if (!part) {
      part = { position: [], normal: [], uv: [], tint: [], finish: [], map };
      parts.set(map, part);
    }
    let g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone();
    g.applyMatrix4(m.matrixWorld);
    g = cut(g);
    const [pos, nor, uv, col] = ['position', 'normal', 'uv', 'color'].map((k) => g.getAttribute(k));
    const flip = material.side === BackSide;
    const base = material.color ?? new Color('#ffffff');
    const gloss =
      (m.userData.gloss as number | undefined) ??
      Math.max((1 - (material.roughness ?? 1)) * 0.6, (material.clearcoat ?? 0) * 0.55);
    map?.updateMatrix();
    for (let i = 0; i < pos!.count; i++) {
      const k = flip ? i - (i % 3) + (2 - (i % 3)) : i;
      p.fromBufferAttribute(pos!, k);
      n.fromBufferAttribute(nor!, k).normalize();
      if (flip) n.negate();
      c.copy(base);
      if (col && (material.vertexColors || !material.color || m.userData.gloss)) {
        c.setRGB(col.getX(k), col.getY(k), col.getZ(k));
      }
      if (material.isMeshBasicMaterial && !m.userData.gloss) c.multiplyScalar(material.opacity);
      else shade(p, n, c, 0.1);
      part.position.push(p.x, p.y, p.z);
      part.normal.push(n.x, n.y, n.z);
      part.tint.push(c.r, c.g, c.b);
      part.finish.push(gloss, material.metalness ?? 0);
      uvAt.set(uv?.getX(k) ?? 0, uv?.getY(k) ?? 0, 1);
      if (map) uvAt.applyMatrix3(map.matrix);
      part.uv.push(uvAt.x, uvAt.y);
    }
    g.dispose();
    yield;
  }
  return [...parts.values()].map((part) => {
    const g = new BufferGeometry();
    for (const [name, size] of [
      ['position', 3],
      ['normal', 3],
      ['uv', 2],
      ['tint', 3],
      ['finish', 2],
    ] as const) {
      g.setAttribute(name, new BufferAttribute(new Float32Array(part[name]), size));
    }
    return new Mesh(g, materialFor(part.map));
  });
}

const painted = new Map<Texture | null, ShaderMaterial>();
function materialFor(map: Texture | null): ShaderMaterial {
  let m = painted.get(map);
  if (!m) painted.set(map, (m = surface(map ? { map, shine: true } : { shine: true })));
  return m;
}

/** Long flat triangles are divided; small ones stay. */
function cut(g: BufferGeometry): BufferGeometry {
  g.computeBoundingBox();
  const size = g.boundingBox!.getSize(new Vector3());
  if (Math.max(size.x, size.y, size.z) < 0.5) return g;
  return new TessellateModifier(0.3, 5).modify(g);
}

export function* buildStill(slot: Slot): Slices<Mesh[]> {
  const source = model(slot);
  yield;
  const { x, z } = TABLES[slot];
  return yield* freeze(source, x, z);
}
