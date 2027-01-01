import {
  CanvasTexture,
  Group,
  SRGBColorSpace,
  Sprite,
  SpriteMaterial,
  Vector3,
  type PerspectiveCamera,
} from 'three';
import { HEIGHT, sameLook, type AvatarLook } from '../../characters/look';
import type { CueHold } from '../../characters/reach';
import type { Held } from '../../game/drinks';
import type { Place } from '../../net/protocol';
import { Body } from './body';
import { gripsFor, type Holder } from './grips';
import { canvas } from './paint';
import { besideTable, EYE, FLOOR_Y, TABLES, type Round, type Slot, type Stand } from './plan';

export interface Guest {
  id: string;
  name: string;
  look: AvatarLook;
  glass?: Held | undefined;
  at: Place;
}
/** Somebody who plays. `shot` is there for the one whose turn it is. */
export interface Seated {
  id: string;
  /** Cue ball and direction, in table coordinates. */
  shot?: { x: number; y: number; angle: number } | undefined;
  /** At darts and foosball: their own place, and what they hold there. */
  at?: Holder | undefined;
}

/** The cue on the table: its tip, and the way from there to the butt. In room coordinates. */
export interface CueLine {
  tip: Vector3;
  back: Vector3;
}

/** The body is this far to the left of the cue, and at least this far behind the ball. */
const ASIDE = 0.2;
const ROOM_TO_LEAN = 0.72;
/** Where the hands take the cue, in metres from the tip, and how far the left one reaches. */
const BRIDGE = 0.2;
const LONGEST = 0.87;
const BUTT = 1.36;
/** From here on nobody can lean to the ball from behind, and as far as they lean from the side. */
const FAR = 1.75;
const SIDE = 1.02;

/** Further away than this somebody is put there rather than walking. */
const JUMP = 4;
const TAG = { near: 4.5, far: 10 };

interface Shown {
  guest: Guest;
  body: Body | undefined;
  tag: Sprite;
  x: number;
  z: number;
  turn: number;
  /** Where the right hand holds the cue, from the tip. It stays there during the stroke. */
  grip?: number | undefined;
}

const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));

/** The other people of an online room. */
export class Guests {
  readonly group = new Group();
  private readonly shown = new Map<string, Shown>();
  private seated: readonly Seated[] = [];
  private slot: Slot = 'eight';
  /** Places beside the table that the regulars have taken. */
  taken = 0;
  private busy = 0;

  set(list: readonly Guest[]): void {
    const here = new Set(list.map((g) => g.id));
    for (const [id, s] of this.shown) if (!here.has(id)) this.drop(id, s);
    for (const g of list) {
      const s = this.shown.get(g.id);
      if (!s) {
        const tag = nameTag(g.name);
        this.group.add(tag);
        this.shown.set(g.id, { guest: g, body: undefined, tag, ...spot(g.at) });
        continue;
      }
      if (s.guest.name !== g.name) {
        forget(s.tag);
        this.group.add((s.tag = nameTag(g.name)));
      }
      s.guest = g;
    }
  }

  seat(list: readonly Seated[], slot: Slot): void {
    this.seated = list;
    this.slot = slot;
  }

  /** What is in the way of somebody walking. */
  get solids(): Round[] {
    return [...this.shown.values()].filter((s) => s.body).map(({ x, z }) => ({ x, z, r: 0.42 }));
  }

  /** `eye` in room coordinates, `watch` what the others look at, `hide` how close is too close. */
  update(
    t: number,
    dt: number,
    eye: Vector3,
    camera: PerspectiveCamera,
    watch: Vector3,
    hide: number,
    cue: CueLine | undefined,
  ): void {
    this.build();
    for (const s of this.shown.values()) {
      const turn = this.seated.findIndex((p) => p.id === s.guest.id);
      const seat = this.seated[turn];
      const to = seat ? this.stand(seat, turn) : s.guest.at;
      const speed = this.walk(s, to, dt);
      const { body, tag } = s;
      const gap = Math.hypot(eye.x - s.x, eye.z - s.z);
      if (body) {
        body.group.position.set(s.x, FLOOR_Y, s.z);
        body.group.rotation.y = s.turn;
        body.group.visible = gap > hide;
        body.carry(s.guest.glass);
        body.grips = seat?.at && gripsFor(seat.at, HEIGHT[s.guest.look.height]);
        body.bent = !!seat?.shot && Math.abs(speed) < 0.3;
        if (body.bent && cue) this.grasp(s, body, cue, dt);
        else if (!body.bent) s.grip = body.cue = undefined;
        // Bent down, the eyes follow the cue by themselves.
        const ahead = body.bent ? body.group.localToWorld(AHEAD.clone()) : undefined;
        body.lookAt(ahead ?? (seat ? watch : gap < 3 ? camera.position : undefined));
        if (body.group.visible) body.update(t, dt, speed);
      }
      this.label(tag, s, gap, camera, gap > hide && !!body);
    }
  }

  /** Moves somebody towards their place and returns their speed along the way they face. */
  private walk(s: Shown, to: Stand, dt: number): number {
    const [dx, dz] = [to.x - s.x, to.z - s.z];
    const gap = Math.hypot(dx, dz);
    if (gap > JUMP || dt <= 0) {
      Object.assign(s, spot(to));
      return 0;
    }
    // News comes ten times a second: close most of the gap until the next.
    const step = Math.min(gap, Math.min(gap * 7, 3.6) * dt);
    if (gap > 1e-4) {
      s.x += (dx / gap) * step;
      s.z += (dz / gap) * step;
    }
    s.turn += wrap(to.turn - s.turn) * (1 - Math.exp(-8 * dt));
    const speed = step / dt;
    if (speed < 0.05) return 0;
    const ahead = (dx * Math.sin(s.turn) + dz * Math.cos(s.turn)) / gap;
    return ahead < -0.3 ? -speed : speed;
  }

  /** Left hand under the shaft as near the ball as the arm allows, right hand at the butt. */
  private grasp(s: Shown, body: Body, cue: CueLine, dt: number): void {
    const size = HEIGHT[s.guest.look.height];
    const [sn, cs] = [Math.sin(s.turn), Math.cos(s.turn)];
    /** A point on the cue this far from the tip, in their own space. */
    const at = (far: number): [number, number, number] => {
      const p = cue.tip.clone().addScaledVector(cue.back, far);
      const [x, z] = [p.x - s.x, p.z - s.z];
      return [(x * cs - z * sn) / size, (p.y - FLOOR_Y) / size, (x * sn + z * cs) / size];
    };
    const away = (far: number): number => Math.hypot(at(far)[0], at(far)[2]);
    let front = BRIDGE;
    while (front < BUTT - 0.15 && away(front) > LONGEST) front += 0.02;
    // Level with the hip when they stand behind the cue, close to the left hand beside it.
    const along = at(0)[2] - at(1)[2];
    const hip = along > 0.5 ? (at(0)[2] - 0.02) / along : 0;
    const wanted = Math.min(BUTT, Math.max(front + 0.38, hip));
    s.grip = s.grip === undefined ? wanted : s.grip + (wanted - s.grip) * (1 - Math.exp(-dt));
    const [a, b] = [at(front), at(s.grip)];
    body.cue = {
      front: a,
      back: b,
      ahead: [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
    } satisfies CueHold;
  }

  private stand(p: Seated, i: number): Stand {
    if (p.at) return p.at.stand;
    const t = TABLES[this.slot];
    if (p.shot) return behindCue(t, p.shot);
    const places = besideTable(this.slot);
    // Out of the way of the one who plays.
    const shooter = this.seated.find((s) => s.shot)?.shot;
    const busy = shooter && behindCue(t, shooter);
    const free = places.filter((s) => !busy || Math.hypot(s.x - busy.x, s.z - busy.z) > 0.9);
    return free[(this.taken + i) % free.length]!;
  }

  private label(tag: Sprite, s: Shown, gap: number, camera: PerspectiveCamera, on: boolean): void {
    const k = 1 - Math.min(1, Math.max(0, (gap - TAG.near) / (TAG.far - TAG.near)));
    tag.visible = on && k > 0.02;
    if (!tag.visible) return;
    tag.material.opacity = k;
    // At darts and foosball the camera is close and looks down: the tag sits just over the hair.
    const over = s.guest.at ? 1.81 : 1.97;
    tag.position.set(s.x, FLOOR_Y + HEIGHT[s.guest.look.height] * over, s.z);
    // About the same size on screen from two metres on.
    const size = 0.026 * Math.max(1.6, Math.min(gap, 6)) * (camera.fov / 50);
    tag.scale.set(size * (tag.userData.wide as number), size, 1);
  }

  /** Makes one person at a time: each takes a moment. */
  private build(): void {
    if (this.busy) return;
    const next = [...this.shown.values()].find(
      (s) => !s.body || !sameLook(s.body.look, s.guest.look),
    );
    if (!next) return;
    this.busy = window.setTimeout(() => {
      this.busy = 0;
      if (this.shown.get(next.guest.id) !== next) return;
      const body = new Body(next.guest.look);
      next.body?.dispose();
      next.body = body;
      this.group.add(body.group);
    }, 30);
  }

  private drop(id: string, s: Shown): void {
    s.body?.dispose();
    forget(s.tag);
    this.shown.delete(id);
  }
}

/** Straight on at eye level, in somebody's own space. */
const AHEAD = new Vector3(0, 1.585, 3);

const spot = ({ x, z, turn }: Stand): Stand => ({ x, z, turn });

/** At the rail, just left of the line of the shot, so that the cue passes under the right arm. */
export function behindCue(
  t: { x: number; z: number; hx: number; hz: number },
  shot: { x: number; y: number; angle: number },
): Stand {
  const [dx, dz] = [-Math.cos(shot.angle), Math.sin(shot.angle)];
  const reach = (d: number, from: number, half: number): number =>
    Math.abs(d) < 1e-6 ? Infinity : (Math.sign(d) * half - from) / d;
  const edge = (x: number, z: number, ax: number, az: number): number =>
    Math.min(reach(ax, x, t.hx), reach(az, z, t.hz));
  const [x, z] = [shot.x - dz * ASIDE, -shot.y + dx * ASIDE];
  const behind = edge(x, z, dx, dz);
  const turn = Math.atan2(-dx, -dz);
  if (behind > FAR) {
    // Too far to lean: from the long side instead, with the left hand towards the ball.
    const [sx, sz] = [shot.x + dx * 0.62, -shot.y + dz * 0.62];
    const side = edge(sx, sz, -dz, dx) + 0.16;
    if (side < SIDE) return { x: t.x + sx - dz * side, z: t.z + sz + dx * side, turn: turn - 1.2 };
  }
  const lean = Math.min(0.22, Math.max(0, behind - FAR));
  const back = Math.max(behind + 0.3 - lean, ROOM_TO_LEAN);
  return { x: t.x + x + dx * back, z: t.z + z + dz * back, turn };
}

function nameTag(name: string): Sprite {
  const size = 44;
  const font = `600 ${size}px "Figtree Variable", system-ui, sans-serif`;
  const probe = canvas(1, 1)[1];
  probe.font = font;
  const wide = Math.ceil(Math.min(520, probe.measureText(name).width)) + 52;
  const [c, g] = canvas(wide, 76);
  g.fillStyle = 'rgb(11 26 24 / 82%)';
  g.strokeStyle = 'rgb(201 151 78 / 85%)';
  g.lineWidth = 3;
  g.beginPath();
  g.roundRect(3, 3, wide - 6, 70, 12);
  g.fill();
  g.stroke();
  g.font = font;
  g.fillStyle = '#ffe9c7';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(name, wide / 2, 40, wide - 40);
  const map = new CanvasTexture(c);
  map.colorSpace = SRGBColorSpace;
  const tag = new Sprite(
    new SpriteMaterial({ map, transparent: true, depthWrite: false, fog: false }),
  );
  tag.userData.wide = wide / 76;
  tag.renderOrder = 8;
  tag.position.y = EYE;
  return tag;
}

function forget(tag: Sprite): void {
  tag.removeFromParent();
  tag.material.map?.dispose();
  tag.material.dispose();
}
