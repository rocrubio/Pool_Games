import {
  ACESFilmicToneMapping,
  Box3,
  FogExp2,
  PCFShadowMap,
  Plane,
  Ray,
  Raycaster,
  Scene,
  Vector2,
  Vector3,
  WebGLRenderer,
  type Material,
  type Mesh,
  type Object3D,
  type WebGLRenderTarget,
} from 'three';
import type { Table } from '../physics/table';
import type { Level } from '../bots/level';
import type { RackKind } from '../rules/racks';
import type { AvatarLook } from '../characters/look';
import type { DrinkId, Held, Standing } from '../game/drinks';
import type { Quality } from '../game/settings';
import { AimLines } from './aimLines';
import { BallsView } from './balls';
import { CameraRig, type OnFoot } from './cameras';
import { CueView, layCue } from './cue';
import { DartsScene } from './darts';
import { FoosballScene } from './foosball';
import { FOOSBALL_PLACE } from './foosball/layout';
import type { Holder } from './room/grips';
import { Club } from './room/club';
import type { CueLine, Guest, Seated } from './room/guests';
import {
  BLOCKS,
  CUE_LIES,
  DARTS,
  FLOOR_Y,
  poseOf,
  type Pose,
  type Round,
  type Slot,
} from './room/plan';
import { Post } from './room/post';
import { capture, environment } from './room/reflections';
import { HAZE, shared } from './room/surface';
import { TableLight } from './room/tableLight';
import type { Station } from './station';
import { TableView } from './table';
import { BoardTexture, type Board } from './textures';

const QUALITY = {
  low: { ratio: 0.75, shadow: 0, samples: 0 },
  medium: { ratio: 1.25, shadow: 1024, samples: 4 },
  high: { ratio: 2, shadow: 2048, samples: 4 },
};
/** Closer than this to a lamp of its own, that lamp is on; further, it is not worth its cost. */
const LAMP_NEAR = 4.5;
/** Further than this the figures on the foosball table are drawn coarsely. */
const FIGURES_FAR = 3.2;
/** Longest piece of building work between two frames, in milliseconds. */
const SLICE = 24;

const PLACES = BLOCKS.map((b) => ({
  place: b.place,
  box: new Box3(
    new Vector3(b.x - b.hx, FLOOR_Y, b.z - b.hz),
    new Vector3(b.x + b.hx, FLOOR_Y + b.h, b.z + b.hz),
  ),
}));

function hitBy(ray: Ray, reach: number): Station | undefined {
  const hit = new Vector3();
  let best = reach;
  let found: Station | undefined;
  for (const { place, box } of PLACES) {
    if (!ray.intersectBox(box, hit)) continue;
    const d = hit.distanceTo(ray.origin);
    if (d < best) [best, found] = [d, place];
  }
  return found;
}

const isTable = (place: Station): boolean =>
  place === '8-ball' || place === '9-ball' || place === 'snooker' || place === 'cutthroat';

const pause = (ms = 0) => new Promise((r) => window.setTimeout(r, ms));

export class View {
  readonly renderer: WebGLRenderer;
  readonly scene = new Scene();
  readonly cue = new CueView();
  readonly lines = new AimLines();
  readonly rig: CameraRig;
  table!: TableView;
  balls!: BallsView;
  private readonly club = new Club();
  readonly darts = new DartsScene();
  readonly foos = new FoosballScene();
  /** Something at darts or foosball moved, so shadows need drawing again. */
  sideMoved = true;
  /** We sit at darts or foosball, not at a cue table. */
  private atSide = false;
  private readonly light = new TableLight();
  private readonly board = new BoardTexture();
  private post: Post | undefined;
  private labels = false;
  private dressed = false;
  /** The room is built, lit and shown. */
  private ready = false;
  private playing = false;
  private slot: Slot = 'eight';
  private quality: Quality = 'medium';
  private last = 0;
  private time = 0;
  /** Changes when something that throws a shadow moves. */
  private pose = 0;
  private readonly ray = new Raycaster();
  private readonly plane = new Plane(new Vector3(0, 1, 0));

  constructor(canvas: HTMLCanvasElement, table: Table, cloth: string) {
    this.renderer = new WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.toneMapping = ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.14;
    this.renderer.shadowMap.type = PCFShadowMap;
    this.renderer.shadowMap.autoUpdate = false;
    this.scene.background = HAZE.colour;
    this.scene.fog = new FogExp2(HAZE.colour, HAZE.density);
    this.club.group.add(this.darts.group, this.foos.group);
    this.scene.add(
      this.club.group,
      this.light.group,
      this.cue.group,
      this.cue.hands,
      this.lines.group,
    );
    canvas.style.opacity = '0';
    canvas.style.transition = 'opacity 900ms ease-out';
    this.rig = new CameraRig(table);
    this.rig.setRoom(this.club.group.position);
    this.setTable(table, [], cloth);
    this.rig.visit(poseOf('hub', this.slot));
    window.addEventListener('resize', () => this.resize());
    window.addEventListener('pointermove', (e) => {
      this.rig.pointer.x = (e.clientX / window.innerWidth) * 2 - 1;
      this.rig.pointer.y = 1 - (e.clientY / window.innerHeight) * 2;
    });
    this.resize();
  }

  setTable(table: Table, ids: number[], cloth: string): void {
    if (this.table?.table !== table) {
      if (this.table) this.discard(this.table.group);
      this.table = new TableView(table, cloth);
      if (this.dressed) this.table.dress();
      this.scene.add(this.table.group);
      this.light.setKind(table.spec.kind);
      this.rig.setTable(table);
      this.setQuality(this.quality);
    }
    if (this.balls) {
      this.scene.remove(this.balls.group, this.balls.shades);
      this.balls.dispose();
    }
    this.balls = new BallsView(table.spec.kind, table.spec.ballRadius, ids, this.labels);
    this.scene.add(this.balls.group, this.balls.shades);
    this.ids = ids;
    this.pose = 0;
    this.anchor();
  }
  private ids: number[] = [];

  /** Builds the room. It takes a moment, so it is done in slices and the menu comes first. */
  dress(): void {
    if (this.dressed) return;
    this.dressed = true;
    this.table.dress();
    void this.build();
  }

  private async build(): Promise<void> {
    const fonts = ['60px "Abril Fatface"', '600 40px "Figtree Variable"'];
    const late = new Promise((r) => window.setTimeout(r, 1500));
    await Promise.race([Promise.all(fonts.map((f) => document.fonts.load(f))), late]).catch(
      () => undefined,
    );
    const work = this.club.build(this.board.texture);
    for (let done = false; !done; await pause()) {
      const start = performance.now();
      while (!done && performance.now() - start < SLICE) done = work.next().done === true;
    }
    this.foos.dress();
    this.scene.environment = environment(this.renderer);
    this.scene.environmentIntensity = 0.36;
    await pause();
    this.setQuality(this.quality);
    // With their lamps on and off, so that switching them on later does not hang the picture.
    for (const on of [true, false]) {
      this.lamps(on, on);
      await this.prepare(this.post?.scene ?? null);
    }
    await this.reflect();
    this.pose = 0;
    this.ready = true;
    document.body.dataset.room = 'ready';
    this.renderer.domElement.style.opacity = '1';
    for (const _ of this.club.invite()) {
      void _;
      await pause(120);
    }
    document.body.dataset.people = 'ready';
  }

  /** Has the graphics card ready for a kind of target, so that the first picture does not hang. */
  private async prepare(target: WebGLRenderTarget | null): Promise<void> {
    this.renderer.setRenderTarget(target);
    const done = this.renderer.compileAsync(this.scene, this.rig.camera);
    this.renderer.setRenderTarget(null);
    await done.catch(() => undefined);
  }

  /** What brass and glass show of the room. Low has no use for it. */
  private async reflect(): Promise<void> {
    if (this.reflected || this.quality === 'low') return;
    this.reflected = true;
    const views = capture(this.renderer, this.scene, this.club.group.position);
    for (let side = views.next(); ; side = views.next()) {
      if (side.done) {
        shared.uEnv.value = side.value;
        return;
      }
      await pause();
    }
  }
  private reflected = false;

  /** Glides to a place in the room. Ends a game, as far as the camera is concerned. */
  visit(place: Station): void {
    this.place = place;
    this.playing = this.atSide = this.rig.steady = false;
    this.cue.stand(undefined);
    this.anchor();
    this.light.mood(place, this.club.group.position);
    if (place === 'hub' && this.foot) this.rig.walk(this.foot);
    else this.rig.visit(poseOf(place, this.slot));
    this.club.me.pose(place === 'you');
    if (place !== 'bar') this.pickUp();
  }
  place: Station = 'hub';

  /** The hub is seen through the eyes of this walker from now on. */
  walkAs(foot: OnFoot & { ahead: number }): void {
    this.foot = foot;
    if (this.place === 'hub' && !this.playing) this.rig.walk(foot);
  }
  private foot: (OnFoot & { ahead: number }) | undefined;

  // --- people ---------------------------------------------------------------------------

  /** What the player looks like: in the mirror, and in the picture at the place `you`. */
  setYou(look: AvatarLook): void {
    this.club.me.setLook(look);
  }

  /** The figure in front of the mirror while choosing; `undefined` leaves it as it is. */
  showYou(look: AvatarLook | undefined): void {
    if (look) this.club.me.setLook(look);
  }

  /** Turns the figure in front of the mirror by a drag of so many pixels. */
  turnYou(dx: number): void {
    this.club.me.turn(dx);
  }

  /** Puts people where they are; call it with everybody whenever something changed. */
  setGuests(list: readonly Guest[]): void {
    this.club.guests.set(list);
  }

  /** Who of them plays at the table in use, and who of these is at the shot. */
  seatGuests(list: readonly Seated[]): void {
    this.club.guests.seat(list, this.slot);
  }

  guestReacts(id: string, mood: 'happy' | 'sad'): void {
    this.club.guests.react(id, mood);
  }

  /** Everybody somebody on foot has to walk round. */
  get crowd(): Round[] {
    return [...this.club.people.solids, ...this.club.guests.solids];
  }

  // --- drinks ---------------------------------------------------------------------------

  /** The glasses that stand about the room. */
  setShelf(list: readonly Standing[]): void {
    this.club.shelf.set(list);
  }

  /** The bartender pours this and puts it on the counter; then it is in your hand. */
  serve(id: DrinkId): void {
    this.club.me.hold(undefined);
    this.club.keeper.serve(id);
    this.ordered = id;
  }
  private ordered: DrinkId | undefined;

  private pickUp(): void {
    if (!this.ordered) return;
    this.club.me.holds({ id: this.ordered, sips: this.served }, this.club.keeper.take());
    this.ordered = undefined;
  }

  /** The glass in the hand. Without one the hand is empty. */
  holdGlass(held: Held | undefined): void {
    this.served = held?.sips ?? 0;
    if (this.ordered) return;
    this.club.me.holds(held);
  }
  private served = 0;

  /** Takes a seat at the table of this game; the camera follows the aim from here on. */
  enter(game: RackKind): void {
    this.game = game;
    this.playing = true;
    this.atSide = this.rig.steady = false;
    this.pickUp();
    this.club.me.pose(false);
    this.hint(undefined);
    this.anchor();
    this.light.mood('hub', this.club.group.position);
    this.rig.visit(undefined);
  }
  game: RackKind = '8-ball';

  /** Takes a place at darts or foosball, seen from `pose` in room coordinates. */
  play(pose: Pose): void {
    this.playing = this.atSide = this.rig.steady = true;
    this.pickUp();
    this.club.me.pose(false);
    this.hint(undefined);
    this.light.mood('hub', this.club.group.position);
    this.rig.visit(pose);
  }

  steer(pose: Pose): void {
    this.rig.steer(pose);
  }

  /** Who of the regulars plays darts or foosball, and where. */
  holdRegulars(held: ReadonlyMap<Level, Holder>): void {
    const key = JSON.stringify([...held]);
    if (key === this.heldKey) return;
    this.heldKey = key;
    this.club.people.hold(held);
    this.sideMoved = true;
  }
  private heldKey = '[]';

  /** The ray of a point of the screen, in room coordinates. */
  roomRay(clientX: number, clientY: number): Ray {
    this.aimRay(clientX, clientY);
    const ray = this.ray.ray.clone();
    ray.origin.sub(this.club.group.position);
    return ray;
  }

  private lamps(darts: boolean, foos: boolean): void {
    this.darts.lamp(darts);
    this.foos.lamp(foos);
  }

  /** Lamps of their own only where somebody could see them, and coarse figures from afar. */
  private nearby(): void {
    const { camera } = this.rig;
    const at = this.club.group.position;
    const far = (x: number, z: number): number =>
      Math.hypot(camera.position.x - at.x - x, camera.position.z - at.z - z);
    const foos = far(FOOSBALL_PLACE.x, FOOSBALL_PLACE.z);
    this.lamps(far(DARTS.x, DARTS.z) < LAMP_NEAR, foos < LAMP_NEAR);
    this.foos.setDetail(this.quality !== 'low' && foos < FIGURES_FAR);
  }
  /** Moves the room so that the table in use stands at the origin. */
  private anchor(): void {
    const { kind } = this.table.table.spec;
    const game = this.playing ? this.game : this.running;
    const named = game ?? (this.place === '9-ball' || this.place === 'cutthroat' ? this.place : '');
    const nine = named === '9-ball' || named === 'cutthroat';
    const other = !isTable(this.place);
    let slot: Slot = kind === 'snooker' ? 'snooker' : nine ? 'nine' : 'eight';
    // The same table stays in use while walking about.
    if (!game && other && kind === 'pool' && this.slot === 'nine') slot = 'nine';
    if (slot === this.slot) return;
    this.slot = slot;
    this.club.setSlot(slot);
    this.rig.setRoom(this.club.group.position);
    this.club.people.setOpponents(this.levels, slot);
  }

  /** The match on the table in use, also while nobody at this computer sits there. */
  setRunning(game: RackKind | undefined): void {
    this.running = game;
  }
  private running: RackKind | undefined;

  /** What the eyes rest on, if it leads somewhere and is not too far away. */
  lookedAt(reach = 3.2): Station | undefined {
    const c = this.rig.camera;
    const ray = new Ray(
      c.position.clone().sub(this.club.group.position),
      c.getWorldDirection(new Vector3()),
    );
    return this.ready ? hitBy(ray, reach) : undefined;
  }

  /** The object in the room under the pointer that leads somewhere. */
  placeAt(clientX: number, clientY: number): Station | undefined {
    if (!this.ready || this.playing) return undefined;
    this.aimRay(clientX, clientY);
    const ray = this.ray.ray.clone();
    ray.origin.sub(this.club.group.position);
    return hitBy(ray, Infinity);
  }

  /** Lights up the object that belongs to a place, or none. */
  hint(place: Station | undefined): void {
    this.club.hint(place);
  }

  /** The regulars in the current match stand by the table; the others stay about the room. */
  setOpponents(levels: readonly Level[]): void {
    this.levels = levels;
    this.club.guests.taken = levels.length;
    this.club.people.setOpponents(levels, this.slot);
  }
  private levels: readonly Level[] = [];

  /** One of them reacts to what just happened. */
  react(level: Level, mood: 'happy' | 'sad'): void {
    this.club.people.react(level, mood);
  }

  setBoard(b: Board): void {
    this.board.draw(b);
  }

  setLabels(on: boolean): void {
    if (on === this.labels) return;
    this.labels = on;
    if (this.table.table.spec.kind === 'snooker') {
      this.setTable(this.table.table, this.ids, this.table.colour);
    }
  }

  setQuality(q: Quality): void {
    this.quality = q;
    const { ratio, shadow, samples } = QUALITY[q];
    this.renderer.setPixelRatio(q === 'low' ? ratio : Math.min(window.devicePixelRatio, ratio));
    this.renderer.shadowMap.enabled = shadow > 0;
    this.light.setShadows(shadow);
    this.club.setQuality(q);
    this.foos.setShadows(shadow);
    this.table.setBump(this.dressed && q === 'high');
    this.post?.dispose();
    this.post = samples ? new Post(samples) : undefined;
    this.pose = 0;
    this.resize();
    this.scene.traverse((o) => {
      const m = (o as Mesh).material as Material | undefined;
      if (m && 'isMeshStandardMaterial' in m) m.needsUpdate = true;
    });
    if (this.ready) void this.reflect();
  }

  render(): void {
    const now = performance.now() / 1000;
    const dt = Math.min(0.1, Math.max(0, now - this.last));
    this.last = now;
    this.time += dt;
    if (!this.ready) return;
    const { rig, club, cue, renderer } = this;
    this.balls.settle();
    this.nearby();
    if (this.atSide) cue.group.visible = cue.hands.visible = false;
    else if (this.playing) cue.stand(rig.standing ? rig.camera : undefined);
    else if (!this.running || this.place === 'cue') this.showCue(this.place === 'cue');
    const { camera } = rig;
    club.update(this.time, dt, {
      camera,
      ball: this.balls.get(0)?.position ?? new Vector3(),
      calm: rig.reducedMotion,
      place: this.playing ? undefined : this.place,
      foot: !this.playing && this.place === 'hub' ? this.foot : undefined,
      cue: this.cueLine,
    });
    if (club.keeper.ready) this.pickUp();
    const at = club.group.position;
    club.mirror.update(renderer, this.scene, camera, at, this.place === 'you' && !this.playing);
    this.light.swell(club.swell);
    const moved = this.moved();
    renderer.shadowMap.needsUpdate = moved || this.sideMoved;
    this.sideMoved = false;
    if (this.post) this.post.render(renderer, this.scene, rig.camera);
    else renderer.render(this.scene, rig.camera);
  }

  /** Where the cue is, for whoever holds it. */
  private get cueLine(): CueLine | undefined {
    const { group } = this.cue;
    const used = !this.atSide && (this.playing || (this.running && this.place !== 'cue'));
    if (!used || !group.visible) return undefined;
    return {
      tip: group.position.clone().sub(this.club.group.position),
      back: new Vector3(0, 1, 0).applyQuaternion(group.quaternion),
    };
  }

  /** Lays the player's cue across the cloth, or puts it away. */
  private showCue(on: boolean): void {
    const { group, hands } = this.cue;
    group.visible = on;
    hands.visible = false;
    if (on) layCue(this.cue, new Vector3(...CUE_LIES.tip), new Vector3(...CUE_LIES.butt));
  }

  /** Whether a ball or the cue moved since the last picture. */
  private moved(): boolean {
    let sum = 1;
    let k = 1;
    const add = (o: Object3D): void => {
      if (!o.visible) return;
      const { x, y, z } = o.position;
      sum += (x * 1.37 + y * 2.11 + z * 3.17 + 1) * (k *= 1.01);
    };
    for (const b of this.balls.group.children) add(b);
    const { group } = this.cue;
    add(group);
    if (group.visible)
      sum += group.quaternion.x * 7 + group.quaternion.y * 11 + group.quaternion.z * 13;
    const changed = sum !== this.pose;
    this.pose = sum;
    return changed;
  }

  /** Where the pointer meets the plane through the ball centres, in table coordinates. */
  pointOnTable(clientX: number, clientY: number): { x: number; y: number } | undefined {
    this.aimRay(clientX, clientY);
    this.plane.constant = -this.table.table.spec.ballRadius;
    const p = this.ray.ray.intersectPlane(this.plane, new Vector3());
    return p ? { x: p.x, y: -p.z } : undefined;
  }

  ballAt(clientX: number, clientY: number): number | undefined {
    this.aimRay(clientX, clientY);
    const hit = this.ray
      .intersectObjects(this.balls.group.children, false)
      .find((h) => h.object.visible);
    return hit?.object.userData.id as number | undefined;
  }

  pocketAt(clientX: number, clientY: number): number | undefined {
    const p = this.pointOnTable(clientX, clientY);
    if (!p) return undefined;
    return this.table.table.pockets.find((k) => Math.hypot(k.x - p.x, k.y - p.y) < k.r * 1.35)?.id;
  }

  private aimRay(clientX: number, clientY: number): void {
    const r = this.renderer.domElement.getBoundingClientRect();
    const x = ((clientX - r.left) / r.width) * 2 - 1;
    const y = 1 - ((clientY - r.top) / r.height) * 2;
    this.ray.setFromCamera(new Vector2(x, y), this.rig.camera);
  }

  private resize(): void {
    const { innerWidth: w, innerHeight: h } = window;
    this.renderer.setSize(w, h);
    const size = this.renderer.getDrawingBufferSize(new Vector2());
    this.post?.setSize(size.x, size.y);
    shared.uScreen.value.copy(size);
    this.rig.camera.aspect = w / h;
    this.rig.camera.updateProjectionMatrix();
  }

  private discard(group: Object3D): void {
    this.scene.remove(group);
    group.traverse((o) => {
      const m = o as Mesh;
      m.geometry?.dispose();
      // Textures are shared between tables, so only the rest goes.
      (m.material as Material | undefined)?.dispose();
    });
  }
}
