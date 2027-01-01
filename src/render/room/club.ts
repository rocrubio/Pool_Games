import { Shelf } from './shelf';
import {
  AdditiveBlending,
  BackSide,
  Group,
  Vector3,
  type Mesh,
  type PerspectiveCamera,
  type Points,
  type ShaderMaterial,
  type Texture,
} from 'three';
import { LEVELS } from '../../bots/level';
import type { Quality } from '../../game/settings';
import type { OnFoot } from '../cameras';
import type { Station } from '../station';
import { makeDust, makeHalos, makeWindows, tubeMaterial } from './air';
import { addBanquette, addBar } from './bar';
import { Batch, type Look } from './batch';
import { addCat, addTail } from './cat';
import { addDecor } from './decor';
import { Guests, type CueLine } from './guests';
import { addJukebox } from './jukebox';
import { Keeper } from './keeper';
import { addLamps, makeBeams } from './lamps';
import { Me } from './me';
import { Mirror } from './mirror';
import { addNeon } from './neon';
import {
  paintBoards,
  paintBricks,
  paintGrain,
  paintPlaster,
  paintTiles,
  type Slices,
} from './paint';
import { FACE_TO_FACE, People, TOO_CLOSE } from './people';
import { addPhone } from './phone';
import { BANQUETTES, BLOCKS, FLOOR_Y, ROOM, SLOTS, slotFor, TABLES, type Slot } from './plan';
import { paintChalkboard, paintPrints, paintRunner } from './prints';
import { addWoodwork, buildShell } from './shell';
import { buildStill } from './still';
import { setSimple, shared, surface } from './surface';

/** Above this the camera looks down through the ceiling and the lamps. */
const OVERHEAD = 1.75;
const LAMPS_OFF = 0.98;
/** Friends round the table must not hide the shot. */
const IN_THE_WAY = 1.5;
/** Somebody walking sees them up to here; they keep a little further apart. */
const FRIENDS_APART = 0.5;
/** How sharp the mirror is, and every how many pictures it looks again. */
const GLASS = {
  low: { width: 192, every: 4 },
  medium: { width: 384, every: 2 },
  high: { width: 640, every: 1 },
};

const FAN = { x: -2.2, y: FLOOR_Y + ROOM.height - 0.72, z: 1.6 };
const CAT = { x: ROOM.east - 0.4, y: FLOOR_Y + 0.463, z: 4.95 };

const LAST: Record<string, number> = { wall: 2, floor: 2.1, overhead: 2.2 };

/** What the club needs to know of each picture. The ball is in world space. */
interface Scene {
  camera: PerspectiveCamera;
  ball: Vector3;
  calm: boolean;
  /** Where the camera is; undefined at the table. */
  place: Station | undefined;
  /** Somebody walking about, if that is how the room is seen. */
  foot: (OnFoot & { ahead: number }) | undefined;
  /** The cue over the table in use. */
  cue: CueLine | undefined;
}

/** The whole basement, except the table in use. */
export class Club {
  readonly group = new Group();
  readonly people = new People();
  readonly guests = new Guests();
  readonly keeper = new Keeper();
  readonly shelf = new Shelf();
  readonly me = new Me();
  readonly mirror = new Mirror();
  private readonly overhead = new Group();
  private readonly lamps = {} as Record<Slot, Group>;
  private readonly stills = {} as Record<Slot, Group>;
  private readonly board = new Group();
  private readonly beams = new Group();
  private dust: Points | undefined;
  private fan: Mesh | undefined;
  private cat: Mesh | undefined;
  private tail: Mesh | undefined;
  private slot: Slot = 'eight';
  private glow = 0;
  private wanted = 0;
  private quality: Quality = 'medium';

  constructor() {
    this.group.add(this.overhead, this.board, this.beams, this.mirror.mesh);
    this.group.add(this.people.group, this.guests.group, this.keeper.group, this.me.group);
    this.group.add(this.shelf.group);
    for (const s of SLOTS) {
      this.lamps[s] = new Group();
      this.stills[s] = new Group();
      this.group.add(this.lamps[s], this.stills[s]);
    }
    this.setSlot('eight');
  }

  /** Paints, builds and lights everything, a little at a time. */
  *build(board: Texture): Slices<void> {
    const bricks = yield* paintBricks();
    const boards = yield* paintBoards();
    const grain = yield* paintGrain();
    const plaster = yield* paintPlaster();
    const prints = yield* paintPrints();
    yield* buildShell({ brick: bricks.map, relief: bricks.relief, boards, plaster }, (m) => {
      this.still(m, m.name === 'overhead' ? this.overhead : this.group);
    });

    const b = new Batch();
    addWoodwork(b);
    addBar(b, prints.at);
    yield;
    for (const s of BANQUETTES) addBanquette(b, s.z, s.length, true);
    addJukebox(b, prints.at);
    addPhone(b, prints.at);
    yield;
    addDecor(b, prints.at);
    const { halo } = addNeon(b);
    yield;
    const wood = surface({ map: grain, shine: true });
    const plain = surface({ shine: true });
    const glass = surface({ glass: true });
    const printed = surface({ map: prints.map, shine: true });
    const light = surface();
    const leaves = surface({ shine: true });
    leaves.side = 2;
    const add = (map?: Texture): ShaderMaterial => {
      const m = surface(map ? { map } : {});
      m.blending = AdditiveBlending;
      m.transparent = true;
      m.depthWrite = false;
      m.uniforms.uHaze = { value: 0 };
      return m;
    };
    yield* b.bake(
      {
        wood,
        plain,
        glass,
        leaves,
        prints: printed,
        neon: light,
        halo: add(halo),
        glow: add(),
        overhead: wood,
        pipes: plain,
        tubes: tubeMaterial(),
        chalk: surface({ map: paintChalkboard() }),
        rug: surface({ map: paintRunner() }),
        tiles: surface({ map: paintTiles(), shine: true }),
      },
      (m, key) => {
        m.name = key;
        if (key === 'halo' || key === 'glow') m.renderOrder = 3;
        this.still(m, key === 'overhead' || key === 'pipes' ? this.overhead : this.group);
      },
    );
    yield* this.addMoving(wood, plain);
    yield* this.addBoard(board, wood);
    const inside = surface();
    inside.side = BackSide;
    for (const s of SLOTS) {
      const l = new Batch();
      addLamps(l, s);
      yield* l.bake({ plain, inside }, (m) => this.still(m, this.lamps[s]));
      this.beams.add(...makeBeams(s));
      this.lamps[s].add(makeHalos(s));
      yield;
      this.stills[s].add(buildStill(s));
      yield;
    }
    this.still(makeWindows(), this.group);
    this.group.add(makeHalos());
    this.dust = makeDust();
    this.group.add(this.dust);
    yield;
    this.setSlot(this.slot);
    this.setQuality(this.quality);
  }

  /** The regulars come in once the room is shown: each takes a moment to make. */
  *invite(): Slices<void> {
    this.keeper.enter();
    yield;
    for (const l of LEVELS) {
      this.people.add(l);
      yield;
    }
  }

  /** Large things behind come last, so that what is hidden costs nothing. */
  private still(m: Mesh, to: Group): void {
    m.renderOrder ||= m.name in LAST ? LAST[m.name]! : 1;
    m.matrixAutoUpdate = false;
    m.updateMatrix();
    to.add(m);
  }

  /** The fan and the cat. */
  private *addMoving(wood: ShaderMaterial, plain: ShaderMaterial): Slices<void> {
    const b = new Batch();
    const blade: Look = { colour: '#4a2417', gloss: 0.35, grain: true };
    b.at(FAN.x, FAN.z, 0, FAN.y - FLOOR_Y);
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2;
      b.box('wood', [0.62, 0.012, 0.13], blade, Math.cos(a) * 0.42, 0, -Math.sin(a) * 0.42, [
        0.16,
        a,
        0,
      ]);
      b.box('wood', [0.14, 0.014, 0.04], blade, Math.cos(a) * 0.1, 0.005, -Math.sin(a) * 0.1, [
        0,
        a,
        0,
      ]);
    }
    b.lathe(
      'wood',
      [
        [0, -0.06],
        [0.05, -0.05],
        [0.075, 0],
        [0.07, 0.05],
        [0.02, 0.08],
        [0.014, 0.62],
      ],
      { ...blade, colour: '#6b4a2a' },
      0,
      0,
      0,
    );
    const moved = (m: Mesh, at: { x: number; y: number; z: number }): Mesh => {
      m.geometry.translate(-at.x, -at.y, -at.z);
      m.position.set(at.x, at.y, at.z);
      m.matrixAutoUpdate = true;
      return m;
    };
    yield* b.bake({ wood }, (m) => this.overhead.add((this.fan = moved(m, FAN))));

    const turn = -1.15;
    const c = new Batch();
    c.at(CAT.x, CAT.z, turn, CAT.y - FLOOR_Y);
    addCat(c);
    yield* c.bake({ cat: plain }, (m) => this.group.add((this.cat = moved(m, CAT))));
    const t = new Batch();
    t.at(CAT.x, CAT.z, turn, CAT.y - FLOOR_Y);
    addTail(t);
    yield* t.bake({ cat: plain }, (m) => this.group.add((this.tail = moved(m, CAT))));
  }

  private *addBoard(texture: Texture, wood: ShaderMaterial): Slices<void> {
    const b = new Batch();
    b.at(ROOM.east, 0, -Math.PI / 2);
    const [w, h] = [0.98, 0.572];
    b.box(
      'wood',
      [w + 0.1, h + 0.1, 0.03],
      { colour: '#5d2c1b', gloss: 0.4, grain: true },
      0,
      1.88,
      0.015,
    );
    b.card('board', w, h, { colour: '#ffffff', emit: 0.62 }, 0, 1.88, 0.034);
    yield* b.bake({ wood, board: surface({ map: texture }) }, (m) => this.still(m, this.board));
  }

  /** The table that is really there; the others are painted copies. */
  setSlot(slot: Slot): void {
    this.slot = slot;
    for (const s of SLOTS) this.stills[s].visible = s !== slot;
    this.board.position.set(0, slot === 'snooker' ? 0.68 : 0, slot === 'snooker' ? -2.7 : 2.98);
    this.group.position.set(-TABLES[slot].x, 0, -TABLES[slot].z);
    shared.uShift.value.copy(this.group.position);
  }

  hint(place: Station | undefined): void {
    this.wanted = place ? 1 : 0;
    if (!place) return;
    const game =
      place === '8-ball' || place === '9-ball' || place === 'cutthroat' || place === 'snooker';
    const table = game ? slotFor(place) : undefined;
    if (table) {
      const t = TABLES[table];
      shared.uHint.value.set(t.x, 0.1, t.z, t.hx + 0.75);
      return;
    }
    const block = BLOCKS.find((k) => k.place === place);
    if (!block) return void (this.wanted = 0);
    shared.uHint.value.set(block.x, FLOOR_Y + block.h * 0.55, block.z, block.h * 0.75);
  }

  /** How strongly the table in use is lit up right now. */
  get swell(): number {
    const { x, z } = TABLES[this.slot];
    const h = shared.uHint.value;
    return Math.hypot(h.x - x, h.z - z) < 0.1 ? this.glow : 0;
  }

  setQuality(q: Quality): void {
    this.quality = q;
    setSimple(q === 'low');
    this.beams.visible = q === 'high';
    this.mirror.setQuality(GLASS[q].width, GLASS[q].every);
    if (this.dust) this.dust.visible = q !== 'low';
  }

  /** `eye` in room coordinates. */
  update(t: number, dt: number, seen: Scene): void {
    const { camera, ball, calm, place, foot } = seen;
    const shift = this.group.position;
    const eye = camera.position.clone().sub(shift);
    shared.uTime.value = calm ? 0 : t;
    this.glow += (this.wanted - this.glow) * (1 - Math.exp(-9 * dt));
    shared.uHintGlow.value = this.glow;
    this.overhead.visible = eye.y < OVERHEAD;
    for (const s of SLOTS) {
      const p = TABLES[s];
      const over = Math.abs(eye.x - p.x) < p.hx + 0.9 && Math.abs(eye.z - p.z) < p.hz + 0.9;
      this.lamps[s].visible = eye.y < LAMPS_OFF || (!over && eye.y < OVERHEAD);
    }
    if (this.dust) this.dust.visible = this.quality !== 'low' && eye.y < OVERHEAD;
    if (!calm) {
      if (this.fan) this.fan.rotation.y = t * 1.15;
      if (this.cat)
        this.cat.scale.set(1, 1 + 0.035 * Math.sin(t * 1.5), 1 + 0.012 * Math.sin(t * 1.5));
      if (this.tail) {
        const flick = Math.max(0, Math.sin(t * 0.43)) ** 24;
        this.tail.rotation.y = 0.16 * flick * Math.sin(t * 7);
      }
    }
    const hide = foot ? FACE_TO_FACE : TOO_CLOSE;
    this.people.update(t, dt, eye, camera.position, ball, hide);
    this.guests.update(t, dt, eye, camera, ball, foot ? FRIENDS_APART : IN_THE_WAY, seen.cue);
    this.keeper.update(t, dt, camera.position, place === 'bar');
    this.me.update(t, dt, camera, shift, foot, calm, place === 'bar');
  }
}
