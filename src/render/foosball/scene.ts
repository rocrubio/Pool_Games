/* The foosball table in the room: still parts, eight bars that move, the ball and the beads. */
import {
  BufferGeometry,
  Color,
  CylinderGeometry,
  DynamicDrawUsage,
  Group,
  InstancedMesh,
  LatheGeometry,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  Quaternion,
  SpotLight,
  SphereGeometry,
  Vector2,
  Vector3,
  type Material,
} from 'three';
import { BARS, DT, forwardOf, RULES, SWING, type Side } from '../../foosball/config';
import { OFFSETS } from '../../foosball/geometry';
import type { SimState } from '../../foosball/types';
import { merge, paint } from '../parts/mesh';
import { contactTexture } from '../textures';
import { figureParts, type Detail } from './figure';
import {
  FOOSBALL_PLACE,
  gripStart,
  HANDLE,
  handleSide,
  PLAY_Y,
  rodTail,
  type Place,
} from './layout';
import {
  ballGeometry,
  COUNTER,
  floorGeometry,
  LAMP_HEIGHT,
  lampGeometry,
  tableGeometry,
} from './table';
import { enamelMaterial, floorTexture, woodTexture } from './textures';

/** The players of one bar as they hang, in the bar's own space (x along the table). */
export function playersGeometry(bar: number, detail: Detail = 'near'): BufferGeometry {
  const { side, role } = BARS[bar]!;
  const list: BufferGeometry[] = [];
  OFFSETS[role]!.forEach((offset, i) => {
    const parts = figureParts(side, bar * 8 + i, detail);
    for (const g of parts) {
      if (forwardOf(side) < 0) g.rotateY(Math.PI);
      g.translate(0, 0, -offset);
      list.push(g);
    }
  });
  return merge(list);
}

/** The turned wooden grip on the owner's side. */
function handleGeometry(bar: number): BufferGeometry {
  const { side, role } = BARS[bar]!;
  const n = HANDLE.length;
  const r = HANDLE.radius;
  const outline = [
    [0, 0],
    [r * 0.72, 0],
    [r * 0.82, n * 0.05],
    [r * 0.66, n * 0.14],
    [r * 0.86, n * 0.35],
    [r, n * 0.62],
    [r * 0.94, n * 0.86],
    [r * 0.66, n * 0.98],
    [0, n],
  ].map(([a, b]) => new Vector2(a, b));
  const g = new LatheGeometry(outline, 20);
  paint(
    g,
    '#9a5c2c',
    (p) => 0.86 + 0.28 * Math.abs(Math.sin(p.x * 900 + p.z * 500 + Math.sin(p.y * 90) * 2)),
  );
  g.rotateX((handleSide(side) * Math.PI) / 2).translate(0, 0, handleSide(side) * gripStart(role));
  const ferrule = new CylinderGeometry(r * 0.76, r * 0.76, 0.01, 18).rotateX(Math.PI / 2);
  ferrule.translate(0, 0, handleSide(side) * (gripStart(role) - 0.004));
  return merge([g, paint(ferrule, '#c09550')]);
}

/** The steel rod with its stop rings, end cap and the sleeves the players are pinned to. */
function rodGeometry(bar: number): BufferGeometry {
  const { side, role } = BARS[bar]!;
  const s = handleSide(side);
  const [near, far] = [gripStart(role), rodTail(role)];
  const rod = new CylinderGeometry(0.008, 0.008, near + far, 12).rotateX(Math.PI / 2);
  const list = [paint(rod.translate(0, 0, (s * (near - far)) / 2), '#d6d8da')];
  const ring = (z: number, r: number, w: number, colour: string): void => {
    const g = new CylinderGeometry(r, r, w, 14).rotateX(Math.PI / 2).translate(0, 0, z);
    list.push(paint(g, colour));
  };
  ring(-s * far, 0.012, 0.02, '#2c2725');
  for (const offset of OFFSETS[role]!) {
    for (const d of [-0.021, 0.021]) ring(-offset + d, 0.0105, 0.007, '#9d9fa2');
  }
  return merge(list);
}

const GOAL_BEADS = RULES.goals[RULES.goals.length - 1]!;
const GAME_BEADS = RULES.games[RULES.games.length - 1]! / 2 + 0.5;
const BEADS = 2 * (GOAL_BEADS + GAME_BEADS);

const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

export class FoosballScene {
  /** Add this to the scene. It stands at `place` in room coordinates. */
  readonly group = new Group();
  private readonly bars: Group[] = [];
  /** The players of each bar, and their two models. */
  private readonly players: { mesh: Mesh; near: BufferGeometry; far: BufferGeometry }[] = [];
  private close = true;
  private readonly ball: Mesh;
  private readonly shade: Mesh;
  private readonly beads: InstancedMesh;
  private readonly bead = new Float32Array(BEADS);
  private readonly beadGoal = new Float32Array(BEADS);
  private readonly spot = new SpotLight('#ffe4bd', 4.8, 3.4, 0.86, 0.72, 2);
  private readonly wood = new MeshStandardMaterial({ vertexColors: true, roughness: 0.44 });
  private readonly floor = new MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.34,
    color: '#6f9a6a',
  });
  private readonly contact = new MeshBasicMaterial({
    transparent: true,
    depthWrite: false,
    opacity: 0,
  });
  private readonly turned = new Quaternion();
  private time: number | undefined;
  private last = '';
  private dressed = false;

  constructor(place: Place = FOOSBALL_PLACE) {
    this.group.position.set(place.x, PLAY_Y, place.z);
    this.group.rotation.y = place.turn;
    const iron = new MeshStandardMaterial({ vertexColors: true, roughness: 0.46, metalness: 0.55 });
    const steel = new MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.22,
      metalness: 0.85,
    });
    const enamel = new MeshStandardMaterial({ vertexColors: true, roughness: 0.34 });
    // The players are old paint, only half matt.
    const paintwork = enamelMaterial();

    const add = (g: BufferGeometry, m: Material, to: Group = this.group): Mesh => {
      const mesh = new Mesh(g, m);
      mesh.castShadow = mesh.receiveShadow = true;
      to.add(mesh);
      return mesh;
    };
    const still = tableGeometry();
    add(still.wood, this.wood);
    add(still.iron, iron);
    add(floorGeometry(), this.floor).castShadow = false;

    BARS.forEach((bar, i) => {
      const group = new Group();
      group.position.set(bar.x, SWING.axisHeight, 0);
      const near = merge([playersGeometry(i), handleGeometry(i)]);
      const far = merge([playersGeometry(i, 'far'), handleGeometry(i)]);
      this.players.push({ mesh: add(near, paintwork, group), near, far });
      add(rodGeometry(i), steel, group);
      this.group.add(group);
      this.bars.push(group);
    });

    this.ball = add(
      ballGeometry(),
      new MeshStandardMaterial({ vertexColors: true, roughness: 0.38 }),
    );
    // A soft spot under the ball, so that its height can be read.
    this.shade = new Mesh(new PlaneGeometry(0.06, 0.06).rotateX(-Math.PI / 2), this.contact);
    this.group.add(this.shade);

    this.beads = new InstancedMesh(
      merge([paint(new SphereGeometry(0.0115, 12, 8).scale(1, 1, 0.86), '#ffffff')]),
      enamel,
      BEADS,
    );
    this.beads.instanceMatrix.setUsage(DynamicDrawUsage);
    this.beads.castShadow = true;
    this.beads.frustumCulled = false;
    this.group.add(this.beads);
    this.setScore([0, 0], [0, 0], true);
    this.paintBeads();

    const lamp = lampGeometry();
    const shadeMat = new MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.4,
      metalness: 0.2,
      emissive: '#0a2016',
    });
    this.group.add(new Mesh(lamp.shade, shadeMat));
    this.group.add(new Mesh(lamp.glow, new MeshBasicMaterial({ vertexColors: true, side: 2 })));
    this.spot.position.set(0, LAMP_HEIGHT + 0.04, 0);
    this.spot.target.position.set(0, 0, 0);
    this.spot.shadow.camera.near = 0.3;
    this.spot.shadow.camera.far = 2.5;
    this.spot.shadow.bias = -0.0004;
    this.spot.shadow.normalBias = 0.004;
    this.group.add(this.spot, this.spot.target);
  }

  /** Paints the textures. Call once, when the menu is up. */
  dress(): void {
    if (this.dressed) return;
    this.dressed = true;
    this.wood.map = woodTexture();
    this.wood.color.set('#ffffff');
    this.floor.map = floorTexture();
    this.floor.color.set('#ffffff');
    this.contact.map = contactTexture();
    this.contact.opacity = 0.75;
    for (const m of [this.wood, this.floor, this.contact]) m.needsUpdate = true;
  }

  /** The lamp over the table, which can be off while nobody is near. */
  lamp(on: boolean): void {
    this.spot.visible = on;
  }

  /** The players in full, or much coarser for when they are far away. */
  setDetail(near: boolean): void {
    if (near === this.close) return;
    this.close = near;
    for (const p of this.players) p.mesh.geometry = near ? p.near : p.far;
    this.last = '';
  }

  /** Shadows of the lamp: the map's size, or 0 for none. */
  setShadows(size: number): void {
    this.spot.castShadow = size > 0;
    if (size > 0) this.spot.shadow.mapSize.set(size, size);
    this.spot.shadow.map?.dispose();
    this.spot.shadow.map = null;
  }

  /** The bead counters. `now` puts them there without sliding. */
  setScore(goals: readonly number[], games: readonly number[] = [0, 0], now = false): void {
    for (const side of [0, 1] as const) {
      const near = handleSide(side);
      const put = (first: number, count: number, scored: number, half: number): void => {
        for (let i = 0; i < count; i++) {
          // Bead 0 goes first, to the owner's end of the wire.
          const z =
            i < scored
              ? near * (half - 0.022 - i * 0.022)
              : -near * (half - 0.022 - (count - 1 - i) * 0.022);
          this.beadGoal[first + i] = z;
          if (now) this.bead[first + i] = z;
        }
      };
      const first = side * (GOAL_BEADS + GAME_BEADS);
      put(first, GOAL_BEADS, goals[side] ?? 0, COUNTER.half);
      put(first + GOAL_BEADS, GAME_BEADS, games[side] ?? 0, 0.09);
    }
    this.last = '';
    this.placeBeads();
  }

  private paintBeads(): void {
    for (const side of [0, 1] as Side[]) {
      for (let i = 0; i < GOAL_BEADS + GAME_BEADS; i++) {
        const game = i >= GOAL_BEADS;
        const colour = game
          ? '#d1a54c'
          : side === 0
            ? i % 2
              ? '#1c3f94'
              : '#9c1824'
            : i % 2
              ? '#d9b35a'
              : '#efeadc';
        this.beads.setColorAt(side * (GOAL_BEADS + GAME_BEADS) + i, paintColour(colour));
      }
    }
  }

  private placeBeads(): void {
    const m = new Matrix4();
    for (let i = 0; i < BEADS; i++) {
      const side = i < BEADS / 2 ? -1 : 1;
      const game = i % (BEADS / 2) >= GOAL_BEADS;
      m.makeTranslation(
        side * (COUNTER.x + (game ? COUNTER.games : 0)),
        COUNTER.y - (game ? 0.006 : 0),
        this.bead[i]!,
      );
      this.beads.setMatrixAt(i, m);
    }
    this.beads.instanceMatrix.needsUpdate = true;
  }

  /**
   * Shows the table between two states of the simulation, `alpha` from 0 (`a`) to 1 (`b`).
   * `dt` is the time since the last picture, for the beads. With `ball` false none is shown.
   * True if anything moved, so that shadows need drawing again.
   */
  update(a: SimState, b: SimState, alpha: number, dt = 0, ball = true): boolean {
    let key = ball ? 'b' : '';
    this.bars.forEach((group, i) => {
      const p = a.bars[i]!;
      const q = b.bars[i]!;
      const s = lerp(p.s, q.s, alpha);
      const angle = lerp(p.a, q.a, alpha);
      group.position.z = -s;
      // Positive swings the feet towards the goal the side attacks.
      group.rotation.z = angle * forwardOf(BARS[i]!.side);
      key += `${s.toFixed(5)},${angle.toFixed(4)};`;
    });

    const from = a.ball;
    const to = b.ball;
    // A new ball is not carried across the table from where the old one was.
    const jump = Math.hypot(to.x - from.x, to.y - from.y, to.z - from.z) > 0.25;
    const k = jump ? 1 : alpha;
    const x = lerp(from.x, to.x, k);
    const y = lerp(from.y, to.y, k);
    const z = lerp(from.z, to.z, k);
    this.ball.visible = this.shade.visible = ball;
    this.ball.position.set(x, z, -y);
    this.shade.position.set(x, Math.min(z - 0.0165, 0.02) + 0.0008, -y);
    const time = lerp(a.tick, b.tick, alpha) * DT;
    const step = this.time === undefined ? 0 : time - this.time;
    this.time = time;
    if (step > 0 && step < 0.25) {
      // The physics' axes (x, y, z) are (x, -z, y) here.
      spin.set(lerp(from.wx, to.wx, k), lerp(from.wz, to.wz, k), -lerp(from.wy, to.wy, k));
      const speed = spin.length();
      if (speed > 1e-3) {
        this.turned.setFromAxisAngle(spin.divideScalar(speed), speed * step);
        this.ball.quaternion.premultiply(this.turned).normalize();
      }
    }
    key += `${x.toFixed(4)},${y.toFixed(4)},${z.toFixed(4)}`;

    let sliding = false;
    for (let i = 0; i < BEADS; i++) {
      const gap = this.beadGoal[i]! - this.bead[i]!;
      if (gap === 0) continue;
      const move = Math.min(Math.abs(gap), 0.9 * dt);
      this.bead[i]! += Math.sign(gap) * move;
      if (Math.abs(this.beadGoal[i]! - this.bead[i]!) < 1e-5) this.bead[i] = this.beadGoal[i]!;
      sliding = true;
    }
    if (sliding) this.placeBeads();

    const moved = sliding || key !== this.last;
    this.last = key;
    return moved;
  }

  dispose(): void {
    const materials = new Set<Material>();
    this.group.traverse((o) => {
      if (!(o instanceof Mesh)) return;
      (o.geometry as BufferGeometry).dispose();
      materials.add(o.material as Material);
    });
    for (const m of materials) m.dispose();
    // The model that is not on show.
    for (const p of this.players) (this.close ? p.far : p.near).dispose();
    this.wood.map?.dispose();
    this.floor.map?.dispose();
    this.spot.dispose();
  }
}

const spin = new Vector3();
const colours = new Map<string, Color>();
function paintColour(hex: string): Color {
  let c = colours.get(hex);
  if (!c) colours.set(hex, (c = new Color(hex)));
  return c;
}
