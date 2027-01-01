import { BLOCKS, ROOM, ROUNDS, START, type Round } from '../render/room/plan';

/** How close to a wall or a table somebody can stand: half a pair of shoulders. */
export const GIRTH = 0.28;
const SPEED = { walk: 1.9, fast: 3.3 };
/** How quickly the speed follows the keys: getting going and coming to rest. */
const START_UP = 7;
const STOP = 10;
const PITCH = { down: -1.05, up: 0.75 };
const TURN_PER_PIXEL = 0.0042;
/** People give way: they slow you down but never hold you. */
const PUSH = 1.25;
/** Longest step that cannot jump through anything. */
const STRIDE = 0.08;

export interface Steering {
  /** 1 forwards, -1 backwards. */
  ahead: number;
  /** 1 to the right, -1 to the left. */
  side: number;
  fast: boolean;
}

/** Somebody walking about the room, seen from inside. Knows nothing about keys or pictures. */
export class Walker {
  x: number = START.x;
  z: number = START.z;
  /** 0 looks south, a quarter turn looks east. */
  turn: number = START.turn;
  pitch: number = START.pitch;
  /** Metres walked, for the steps. */
  walked = 0;
  private vx = 0;
  private vz = 0;

  get speed(): number {
    return Math.hypot(this.vx, this.vz);
  }

  /** The part of the speed that goes where the eyes look: below zero backwards. */
  get ahead(): number {
    return this.vx * Math.sin(this.turn) + this.vz * Math.cos(this.turn);
  }

  /** The mouse was dragged this far: the eyes go the same way. */
  look(dx: number, dy: number): void {
    this.turn = wrap(this.turn - dx * TURN_PER_PIXEL);
    this.pitch = clamp(this.pitch - dy * TURN_PER_PIXEL * 0.8, PITCH.down, PITCH.up);
  }

  /** `people` are in the way too, but softly. */
  step(dt: number, to: Steering, people: readonly Round[] = []): void {
    const size = Math.max(1, Math.hypot(to.ahead, to.side));
    const top = (to.fast ? SPEED.fast : SPEED.walk) * (to.ahead < 0 ? 0.75 : 1);
    const [s, c] = [Math.sin(this.turn), Math.cos(this.turn)];
    // Your right hand is on the west side while you look south.
    const wx = ((s * to.ahead - c * to.side) / size) * top;
    const wz = ((c * to.ahead + s * to.side) / size) * top;
    const k = 1 - Math.exp(-(to.ahead || to.side ? START_UP : STOP) * dt);
    this.vx += (wx - this.vx) * k;
    this.vz += (wz - this.vz) * k;
    if (this.speed < 0.01) this.vx = this.vz = 0;

    const n = Math.max(1, Math.ceil((this.speed * dt) / STRIDE));
    const { x, z } = this;
    for (let i = 0; i < n; i++) this.move(dt / n, people);
    const moved = Math.hypot(this.x - x, this.z - z);
    this.walked += moved;
  }

  private move(dt: number, people: readonly Round[]): void {
    const from = { x: this.x, z: this.z };
    const at = { x: from.x + this.vx * dt, z: from.z + this.vz * dt };
    for (const p of people) {
      const d = Math.hypot(at.x - p.x, at.z - p.z);
      const deep = p.r + GIRTH - d;
      if (deep <= 0) continue;
      const out = Math.min(deep, PUSH * dt) / (d || 1);
      at.x += d ? (at.x - p.x) * out : out;
      at.z += (at.z - p.z) * out;
    }
    const wanted = { ...at };
    settle(at);
    // A gap that is too narrow: try the two directions by themselves, or stay.
    if (stuck(at)) Object.assign(at, { x: from.x, z: from.z + this.vz * dt });
    if (stuck(at)) Object.assign(at, { x: from.x + this.vx * dt, z: from.z });
    if (stuck(at)) Object.assign(at, from);
    this.x = at.x;
    this.z = at.z;
    if (dt > 0) this.stopAgainst(at.x - wanted.x, at.z - wanted.z);
  }

  /** What pushed back takes its share of the speed, so that the legs stop at a wall. */
  private stopAgainst(px: number, pz: number): void {
    const size = Math.hypot(px, pz);
    if (size < 1e-9) return;
    const [nx, nz] = [px / size, pz / size];
    const into = Math.min(0, this.vx * nx + this.vz * nz);
    this.vx -= nx * into;
    this.vz -= nz * into;
  }

  /** Puts somebody here, or on the nearest free floor. */
  place(x: number, z: number, turn: number): void {
    const at = { x, z };
    for (let i = 0; i < 40 && (i === 0 || stuck(at)); i++) settle(at);
    Object.assign(this, { x: at.x, z: at.z, turn: wrap(turn), vx: 0, vz: 0 });
  }
}

const clamp = (v: number, a: number, b: number): number => Math.min(b, Math.max(a, v));
const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));

/** Pushes a point out of everything it is in, so that it slides along the edges. */
function settle(p: { x: number; z: number }): void {
  for (let round = 0; round < 6; round++) {
    let touched = false;
    for (const b of BLOCKS) {
      const nx = clamp(p.x, b.x - b.hx, b.x + b.hx);
      const nz = clamp(p.z, b.z - b.hz, b.z + b.hz);
      const d = Math.hypot(p.x - nx, p.z - nz);
      if (d >= GIRTH) continue;
      touched = true;
      if (d > 1e-9) {
        p.x = nx + ((p.x - nx) / d) * GIRTH;
        p.z = nz + ((p.z - nz) / d) * GIRTH;
      } else if (b.hx - Math.abs(p.x - b.x) < b.hz - Math.abs(p.z - b.z)) {
        p.x = b.x + (Math.sign(p.x - b.x) || 1) * (b.hx + GIRTH);
      } else p.z = b.z + (Math.sign(p.z - b.z) || 1) * (b.hz + GIRTH);
    }
    for (const c of ROUNDS) {
      const [dx, dz] = [p.x - c.x, p.z - c.z];
      const d = Math.hypot(dx, dz);
      const reach = c.r + GIRTH;
      if (d >= reach) continue;
      touched = true;
      p.x = c.x + (d ? dx / d : 1) * reach;
      p.z = c.z + (d ? dz / d : 0) * reach;
    }
    p.x = clamp(p.x, ROOM.west + GIRTH, ROOM.east - GIRTH);
    p.z = clamp(p.z, ROOM.north + GIRTH, ROOM.south - GIRTH);
    if (!touched) return;
  }
}

/** Whether this point is inside something, give or take a few millimetres. */
export function stuck(p: { x: number; z: number }, slack = 0.005): boolean {
  const near = GIRTH - slack;
  return (
    BLOCKS.some(
      (b) =>
        Math.hypot(
          p.x - clamp(p.x, b.x - b.hx, b.x + b.hx),
          p.z - clamp(p.z, b.z - b.hz, b.z + b.hz),
        ) < near,
    ) ||
    ROUNDS.some((c) => Math.hypot(p.x - c.x, p.z - c.z) < c.r + near) ||
    p.x < ROOM.west + near ||
    p.x > ROOM.east - near ||
    p.z < ROOM.north + near ||
    p.z > ROOM.south - near
  );
}
