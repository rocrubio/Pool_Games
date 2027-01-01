/* Darts in the room: the lit board, the line, darts in flight and in the board, the aim mark. */
import {
  BoxGeometry,
  BufferGeometry,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  RingGeometry,
  SpotLight,
  type Material,
} from 'three';
import {
  BULL_HEIGHT,
  BULL_RADIUS,
  DOUBLE_INNER,
  DOUBLE_OUTER,
  OUTER_BULL_RADIUS,
  TREBLE_INNER,
  TREBLE_OUTER,
} from '../../darts/config';
import type { Flight } from '../../darts/flight';
import { merge, paint } from '../parts/mesh';
import { FLOOR_Y, DARTS } from '../room/plan';
import { boardGeometry } from './board';
import { DART_COLOURS, dartGeometry } from './dart';
import { BOARD_AT, LINE_X } from './layout';

/** How deep the point goes in. */
const DEPTH = 0.008;
/** Seconds to pull the darts out. */
const PULL = 0.45;

interface Thrown {
  mesh: Mesh;
  flight: Flight;
  age: number;
  pulled?: number;
}

export type DartSound = 'dartBoard' | 'dartWire' | 'dartFall' | 'dartPull';

const WIRES = [
  BULL_RADIUS,
  OUTER_BULL_RADIUS,
  TREBLE_INNER,
  TREBLE_OUTER,
  DOUBLE_INNER,
  DOUBLE_OUTER,
];

/** Whether a point touches the wire spider. */
export function onWire(x: number, y: number): boolean {
  const r = Math.hypot(x, y);
  const near = 0.0013;
  if (WIRES.some((w) => Math.abs(r - w) < near)) return true;
  if (r <= OUTER_BULL_RADIUS || r > DOUBLE_OUTER) return false;
  // Radial wires lie half a wedge off each number.
  const step = Math.PI / 10;
  const off = (((Math.atan2(x, y) % step) + step) % step) - step / 2;
  return Math.abs(Math.sin(off) * r) < near;
}

export class DartsScene {
  /** Add this to the scene; it is already in room coordinates. */
  readonly group = new Group();
  private readonly board = new Group();
  private readonly darts: Thrown[] = [];
  private readonly shapes = new Map<number, BufferGeometry>();
  private readonly metal = new MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.36,
    metalness: 0.25,
  });
  private readonly mark: Mesh;
  private readonly dot: Mesh;
  private readonly spot = new SpotLight('#ffe2b8', 1.7, 2.2, 0.62, 0.65, 2);

  constructor() {
    const { beds, wires } = boardGeometry();
    this.board.position.set(...BOARD_AT);
    // Facing east: x on the board is to the thrower's right.
    this.board.rotation.y = Math.PI / 2;
    const face = new Mesh(
      beds,
      new MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.96,
        emissive: '#0c0a08',
      }),
    );
    face.receiveShadow = true;
    const spider = new Mesh(
      wires,
      new MeshStandardMaterial({ color: '#c4c6c8', roughness: 0.3, metalness: 0.75 }),
    );
    this.board.add(face, spider);

    const ink = new MeshBasicMaterial({
      color: '#ffe9b0',
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
      depthTest: false,
      toneMapped: false,
    });
    this.mark = new Mesh(new RingGeometry(0.93, 1, 56), ink);
    this.dot = new Mesh(new RingGeometry(0, 0.0022, 16), ink);
    for (const m of [this.mark, this.dot]) {
      m.visible = false;
      m.renderOrder = 10;
      this.board.add(m);
    }

    // The lamp on its brass arm over the board.
    this.spot.position.set(DARTS.x + 0.44, BOARD_AT[1] + 0.43, DARTS.z);
    this.spot.target.position.set(BOARD_AT[0], BOARD_AT[1] - 0.03, DARTS.z);

    const brass = new MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.35,
      metalness: 0.65,
    });
    const line = merge([
      paint(
        new BoxGeometry(0.035, 0.012, 0.82).translate(LINE_X + 0.0175, FLOOR_Y + 0.006, DARTS.z),
        '#c79a4e',
      ),
      paint(
        new BoxGeometry(0.05, 0.004, 0.86).translate(LINE_X + 0.0175, FLOOR_Y + 0.002, DARTS.z),
        '#241812',
      ),
    ]);
    this.group.add(this.board, this.spot, this.spot.target, new Mesh(line, brass));
  }

  /**
   * Throws one dart. `player` picks the colour; `age` is how long ago it left the hand. The
   * caller keeps calling `update`.
   */
  throw(flight: Flight, player = 0, age = 0): void {
    const k = ((player % DART_COLOURS.length) + DART_COLOURS.length) % DART_COLOURS.length;
    let shape = this.shapes.get(k);
    if (!shape) this.shapes.set(k, (shape = dartGeometry(DART_COLOURS[k]!)));
    const mesh = new Mesh(shape, this.metal);
    mesh.castShadow = true;
    mesh.rotation.order = 'YXZ';
    this.board.add(mesh);
    const dart = { mesh, flight, age };
    this.darts.push(dart);
    this.place(dart);
  }

  /** The lamp over the board, which can be off while nobody is near. */
  lamp(on: boolean): void {
    this.spot.visible = on;
  }

  /** Pulls all darts out of the board and picks up the others. */
  clear(now = false): void {
    for (const d of [...this.darts]) {
      if (now) this.remove(d);
      else d.pulled ??= 0;
    }
  }

  get count(): number {
    return this.darts.length;
  }

  /** The aim mark and its closing ring of `radius` metres; no point, no mark. */
  setAim(point: { x: number; y: number } | undefined, radius?: number): void {
    this.dot.visible = !!point;
    this.mark.visible = !!point && radius !== undefined;
    if (!point) return;
    this.dot.position.set(point.x, point.y, 0.012);
    this.mark.position.set(point.x, point.y, 0.012);
    if (radius !== undefined) this.mark.scale.setScalar(Math.max(0.004, radius));
  }

  /** Runs on by `dt` seconds. Returns what should be heard now; `moving` is true while busy. */
  update(dt: number): { sounds: DartSound[]; moving: boolean } {
    const sounds: DartSound[] = [];
    let moving = false;
    for (const d of [...this.darts]) {
      const was = d.age;
      d.age += dt;
      const { flight } = d;
      if (was < flight.hit && d.age >= flight.hit && flight.stuck) {
        const { x, y } = flight.landing;
        sounds.push(onWire(x, y) ? 'dartWire' : 'dartBoard');
      }
      if (was < flight.duration && d.age >= flight.duration && !flight.stuck)
        sounds.push('dartFall');
      if (d.pulled !== undefined) {
        if (d.pulled === 0 && !sounds.includes('dartPull')) sounds.push('dartPull');
        d.pulled += dt;
        if (d.pulled >= PULL) {
          this.remove(d);
          moving = true;
          continue;
        }
      }
      if (was < flight.duration + 0.6 || d.pulled !== undefined) {
        this.place(d);
        moving = true;
      }
    }
    return { sounds, moving };
  }

  private place({ mesh, flight, age, pulled }: Thrown): void {
    const p = flight.at(Math.min(age, flight.duration));
    const after = age - flight.hit;
    if (flight.stuck && after >= 0) {
      // It stays at its own slant, sagging a little, and shivers for a moment.
      const slant = Math.max(-0.24, Math.min(0.24, flight.at(flight.hit).pitch)) - 0.03;
      const quiver = after < 0.6 ? 0.11 * Math.exp(-after * 9) * Math.sin(after * 70) : 0;
      mesh.position.set(flight.landing.x, flight.landing.y, -DEPTH);
      mesh.rotation.set(slant + quiver, -p.yaw + quiver * 0.4, 0);
    } else if (!flight.stuck && age >= flight.duration) {
      // Lying on the floor.
      mesh.position.set(p.x, -BULL_HEIGHT + 0.015, p.z);
      mesh.rotation.set(0, -p.yaw - 0.8, Math.PI / 4);
    } else {
      mesh.position.set(p.x, p.y, p.z);
      mesh.rotation.set(p.pitch, -p.yaw, 0);
    }
    if (pulled !== undefined) {
      const k = pulled / PULL;
      mesh.position.z += 0.22 * k * k;
      mesh.position.y += 0.05 * k;
    }
  }

  private remove(d: Thrown): void {
    this.board.remove(d.mesh);
    this.darts.splice(this.darts.indexOf(d), 1);
  }

  /** The dart meshes, in the order thrown. */
  get meshes(): readonly Mesh[] {
    return this.darts.map((d) => d.mesh);
  }

  dispose(): void {
    const materials = new Set<Material>([this.metal]);
    this.group.traverse((o) => {
      if (!(o instanceof Mesh)) return;
      (o.geometry as BufferGeometry).dispose();
      materials.add(o.material as Material);
    });
    for (const g of this.shapes.values()) g.dispose();
    for (const m of materials) m.dispose();
    this.spot.dispose();
  }
}
