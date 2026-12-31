import { PHYSICS as P, SOLVER as S } from './config';
import { bounceOffCushion, type CushionBody } from './cushion';
import { dexpNeg } from './dmath';
import type { Pocket, Table } from './table';
import type { Ball, Frame, SimEvent, SimResult } from './types';

type Contact =
  | { kind: 'ball'; a: Ball; b: Ball; approach: number }
  | { kind: 'cushion'; a: Ball; nx: number; ny: number; approach: number };

/**
 * Small time steps, cut short at the exact moment of the next contact, so nothing can
 * pass through anything. All contacts at that moment are solved together, hardest first,
 * which is what spreads a tight rack.
 */
export class Simulation {
  readonly balls: Ball[];
  readonly events: SimEvent[] = [];
  readonly frames: Frame[] = [];
  time = 0;
  timedOut = false;

  private readonly R: number;
  private readonly moving: boolean[];
  private readonly leaving: boolean[];
  private stalls = 0;
  /** Indices of balls close enough to meet soon, two by two, and how far they may still travel. */
  private near: number[] = [];
  private reach = 0;
  /** Something changed a ball's course suddenly: playback needs a frame right here. */
  private jolt = false;

  constructor(
    private readonly table: Table,
    balls: readonly Ball[],
  ) {
    this.balls = balls.map((b) => ({ ...b }));
    this.R = table.spec.ballRadius;
    this.moving = this.balls.map(() => false);
    this.leaving = this.balls.map(() => false);
    this.track(0);
    this.record();
  }

  run(): SimResult {
    this.resolveContacts();
    while (this.step());
    this.record();
    return {
      balls: this.balls,
      events: this.events,
      frames: this.frames,
      duration: this.time,
      timedOut: this.timedOut,
    };
  }

  /** Advances to the next event or the end of a small step. False once everything is at rest. */
  step(): boolean {
    let vmax = 0;
    let active = false;
    for (let i = 0; i < this.balls.length; i++) {
      const b = this.balls[i]!;
      const m =
        b.state === 'on'
          ? hasMotion(b) || !this.supported(b, i)
          : b.state === 'pocketed' && b.vz < 0;
      this.moving[i] = m;
      if (!m) continue;
      active = true;
      vmax = Math.max(vmax, b.vx * b.vx + b.vy * b.vy + b.vz * b.vz);
    }
    if (!active) return false;
    if (this.time > S.maxTime) {
      this.timedOut = true;
      for (const b of this.balls) stop(b);
      return false;
    }

    vmax = Math.sqrt(vmax);
    let dt = vmax * S.maxDt > S.maxTravel ? S.maxTravel / vmax : S.maxDt;
    let hit = false;
    const toi = this.timeOfImpact(dt);
    if (toi < dt) {
      hit = true;
      this.stalls = toi < 1e-9 ? this.stalls + 1 : 0;
      dt = toi;
      if (this.stalls > 100) {
        dt = 1e-5;
        this.stalls = 0;
      }
    }

    for (let i = 0; i < this.balls.length; i++) {
      if (this.moving[i]) this.advance(this.balls[i]!, i, dt);
    }
    this.time += dt;
    this.track(vmax * dt);
    if (this.resolveContacts() || hit || this.jolt) this.record();
    else if (this.time - this.frames[this.frames.length - 1]!.t >= S.frameInterval) this.record();
    return true;
  }

  private record(): void {
    const n = this.balls.length;
    const data = new Float64Array(n * 6);
    const vel = new Float64Array(n * 3);
    for (let i = 0; i < n; i++) {
      const b = this.balls[i]!;
      data[i * 6] = b.x;
      data[i * 6 + 1] = b.y;
      data[i * 6 + 2] = b.z;
      data[i * 6 + 3] = b.wx;
      data[i * 6 + 4] = b.wy;
      data[i * 6 + 5] = b.wz;
      vel[i * 3] = b.vx;
      vel[i * 3 + 1] = b.vy;
      vel[i * 3 + 2] = b.vz;
    }
    this.jolt = false;
    const last = this.frames[this.frames.length - 1];
    if (last && last.t === this.time) Object.assign(last, { data, vel });
    else this.frames.push({ t: this.time, data, vel });
  }

  private emit(e: SimEvent): void {
    this.events.push(e);
    this.jolt = true;
  }

  // --- motion -------------------------------------------------------------------------

  private pocketOver(b: Ball): Pocket | undefined {
    const { halfL, halfW, pockets } = this.table;
    const m = this.R * 2;
    if (Math.abs(b.y) < halfW - m && Math.abs(b.x) < halfL - m) return undefined;
    for (const p of pockets) {
      const dx = b.x - p.x;
      const dy = b.y - p.y;
      if (dx * dx + dy * dy < p.r * p.r) return p;
    }
    return undefined;
  }

  /** Height the ball would rest at: the cloth, the rail top, or nothing. */
  private floor(b: Ball, i: number): number {
    if (!this.leaving[i]) return this.pocketOver(b) ? -Infinity : 0;
    const { halfL, halfW, noseZ, spec } = this.table;
    const w = spec.cushionDepth + spec.railWidth;
    return Math.abs(b.x) < halfL + w && Math.abs(b.y) < halfW + w ? noseZ : -Infinity;
  }

  private supported(b: Ball, i: number): boolean {
    return b.z <= this.floor(b, i) && b.vz <= 0;
  }

  private grounded(b: Ball): boolean {
    return b.z === 0 && b.vz === 0;
  }

  /** Down the pocket after it counts as pocketed. */
  private fall(b: Ball, dt: number): void {
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    b.z += b.vz * dt;
    b.vz -= P.gravity * dt;
    const p = this.nearestPocket(b);
    const dx = b.x - p.x;
    const dy = b.y - p.y;
    const d = Math.sqrt(dx * dx + dy * dy);
    if (d > p.r - this.R) this.hitLiner(b, p, dx / d, dy / d);
    if (b.z <= -P.pocketDepth) {
      b.z = -P.pocketDepth;
      stop(b);
    }
  }

  private nearestPocket(b: Ball): Pocket {
    const d2 = (p: Pocket): number => (b.x - p.x) ** 2 + (b.y - p.y) ** 2;
    return this.table.pockets.reduce((a, p) => (d2(p) < d2(a) ? p : a));
  }

  /** Leather wall of the pocket; (ux, uy) points from its middle to the ball. */
  private hitLiner(b: Ball, p: Pocket, ux: number, uy: number): void {
    const vn = b.vx * ux + b.vy * uy;
    b.x = p.x + ux * (p.r - this.R);
    b.y = p.y + uy * (p.r - this.R);
    if (vn <= 0) return;
    b.vx -= (1 + P.pocketRestitution) * vn * ux;
    b.vy -= (1 + P.pocketRestitution) * vn * uy;
    b.vz -= P.pocketDeflection * vn;
    this.jolt = true;
  }

  private advance(b: Ball, i: number, dt: number): void {
    if (b.state === 'pocketed') {
      this.fall(b, dt);
      return;
    }
    const onCloth = this.supported(b, i);
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    b.z += b.vz * dt;
    if (onCloth) this.applyCloth(b, dt);
    else b.vz -= P.gravity * dt;

    const { halfL, halfW, noseZ, pockets } = this.table;
    const outside = Math.abs(b.x) > halfL || Math.abs(b.y) > halfW;
    if (this.leaving[i]) {
      if (!outside) this.leaving[i] = false;
    } else if (outside && b.z + this.R > noseZ) {
      const clear = pockets.every((p) => (b.x - p.x) ** 2 + (b.y - p.y) ** 2 > (p.r + 0.02) ** 2);
      if (clear) this.leaving[i] = true;
    }

    const pocket = this.leaving[i] ? undefined : this.pocketOver(b);
    if (pocket) {
      this.insidePocket(b, pocket);
      return;
    }
    const floor = this.floor(b, i);
    if (b.z <= floor && floor > -Infinity) {
      b.z = floor;
      this.bounceOnSlate(b);
    }
    if (this.leaving[i]) {
      const resting = b.z === floor && Math.abs(b.vx) + Math.abs(b.vy) < 0.05;
      if (resting || b.z < -0.7) {
        b.state = 'off';
        stop(b);
        this.emit({ type: 'off', t: this.time + dt, x: b.x, y: b.y, speed: 0, a: b.id });
      }
    }
  }

  private applyCloth(b: Ball, dt: number): void {
    const R = this.R;
    const ux = b.vx - R * b.wy;
    const uy = b.vy + R * b.wx;
    const u = Math.sqrt(ux * ux + uy * uy);
    const { slidingFriction, rollingFriction } = this.table.surface;
    const du = 3.5 * slidingFriction * P.gravity * dt;
    if (u > du) {
      const dv = (slidingFriction * P.gravity * dt) / u;
      b.vx -= dv * ux;
      b.vy -= dv * uy;
      b.wx -= ((2.5 * dv) / R) * uy;
      b.wy += ((2.5 * dv) / R) * ux;
    } else {
      b.vx -= (2 / 7) * ux;
      b.vy -= (2 / 7) * uy;
      const v = Math.sqrt(b.vx * b.vx + b.vy * b.vy);
      const loss = rollingFriction * P.gravity * dt;
      const k = v > loss ? 1 - loss / v : 0;
      b.vx *= k;
      b.vy *= k;
      b.wx = -b.vy / R;
      b.wy = b.vx / R;
    }
    const still = b.vx === 0 && b.vy === 0;
    const dw = (still ? P.spinDecayInPlace : P.spinDecay) * dt;
    b.wz = Math.abs(b.wz) <= dw ? 0 : b.wz - Math.sign(b.wz) * dw;
  }

  private bounceOnSlate(b: Ball): void {
    if (b.vz >= 0) return;
    const R = this.R;
    const impact = -b.vz;
    const ux = b.vx - R * b.wy;
    const uy = b.vy + R * b.wx;
    const u = Math.sqrt(ux * ux + uy * uy);
    if (u > 1e-9) {
      const dv =
        Math.min(
          this.table.surface.slidingFriction * (1 + P.slateRestitution) * impact,
          (2 / 7) * u,
        ) / u;
      b.vx -= dv * ux;
      b.vy -= dv * uy;
      b.wx -= ((2.5 * dv) / R) * uy;
      b.wy += ((2.5 * dv) / R) * ux;
    }
    const up = impact * P.slateRestitution;
    b.vz = up < 0.05 ? 0 : up;
    if (b.vz > 0) {
      this.emit({ type: 'slate', t: this.time, x: b.x, y: b.y, speed: impact, a: b.id });
    }
  }

  private insidePocket(b: Ball, p: Pocket): void {
    const R = this.R;
    const dx = b.x - p.x;
    const dy = b.y - p.y;
    const d = Math.sqrt(dx * dx + dy * dy);
    if (d > 1e-9) {
      const ux = dx / d;
      const uy = dy / d;
      // The lip: a circle at cloth level that the ball leans on while it tips in.
      const gap = p.r - d;
      const h = b.z + R;
      const dist = Math.sqrt(gap * gap + h * h);
      if (h > 0 && dist < R && dist > 1e-9) {
        const nx = (-ux * gap) / dist;
        const ny = (-uy * gap) / dist;
        const nz = h / dist;
        const push = R - dist;
        b.x += nx * push;
        b.y += ny * push;
        b.z += nz * push;
        const vn = b.vx * nx + b.vy * ny + b.vz * nz;
        if (vn < 0) {
          b.vx -= vn * nx;
          b.vy -= vn * ny;
          b.vz -= vn * nz;
        }
      }
      // The liner at the back.
      if (d > p.r - R && ux * p.ox + uy * p.oy > 0 && h < this.table.noseZ + R) {
        this.hitLiner(b, p, ux, uy);
      }
    }
    if (b.z < -1.5 * R) {
      const speed = Math.sqrt(b.vx * b.vx + b.vy * b.vy + b.vz * b.vz);
      b.state = 'pocketed';
      this.emit({ type: 'pocket', t: this.time, x: b.x, y: b.y, speed, a: b.id, pocket: p.id });
    }
  }

  // --- contact detection --------------------------------------------------------------

  /** Keeps the list of close pairs valid while the fastest ball travels `way`. */
  private track(way: number): void {
    this.reach -= 2 * way;
    if (this.reach > 0) return;
    this.reach = S.nearMargin;
    const far = 2 * this.R + S.nearMargin + 2 * S.maxTravel + 2e-3;
    const { balls, near } = this;
    near.length = 0;
    for (let i = 0; i < balls.length; i++) {
      const a = balls[i]!;
      if (a.state !== 'on') continue;
      for (let j = i + 1; j < balls.length; j++) {
        const b = balls[j]!;
        if (b.state !== 'on') continue;
        if (Math.abs(b.x - a.x) < far && Math.abs(b.y - a.y) < far) near.push(i, j);
      }
    }
  }

  private timeOfImpact(limit: number): number {
    const { balls, moving, leaving, near } = this;
    const D = 2 * this.R;
    let best = limit;
    for (let k = 0; k < near.length; k += 2) {
      if (!moving[near[k]!] && !moving[near[k + 1]!]) continue;
      const a = balls[near[k]!]!;
      const b = balls[near[k + 1]!]!;
      if (a.state !== 'on' || b.state !== 'on') continue;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const reach = D + 2 * S.maxTravel + 1e-3;
      if (dx > reach || dx < -reach || dy > reach || dy < -reach) continue;
      const dz = b.z - a.z;
      const wx = b.vx - a.vx;
      const wy = b.vy - a.vy;
      const wz = b.vz - a.vz;
      const dot = dx * wx + dy * wy + dz * wz;
      if (dot > -S.minApproach * D) continue;
      const c = dx * dx + dy * dy + dz * dz - D * D;
      best = Math.min(best, firstRoot(wx * wx + wy * wy + wz * wz, dot, c));
    }
    for (let i = 0; i < balls.length; i++) {
      const a = balls[i]!;
      if (moving[i] && a.state === 'on' && !leaving[i]) best = this.cushionImpact(a, best);
    }
    return best;
  }

  private nearCushion(b: Ball): boolean {
    const m = this.R + 2 * S.maxTravel;
    return Math.abs(b.x) > this.table.halfL - m || Math.abs(b.y) > this.table.halfW - m;
  }

  /** Horizontal distance from the nose at which a ball at this height touches it. */
  private noseReach(b: Ball): number {
    const dz = this.table.noseZ - (b.z + this.R);
    const q = this.R * this.R - dz * dz;
    if (q <= 0) return 0;
    // On the cloth the contact is treated as exactly one radius away, which is how frozen
    // balls and the playing area are measured.
    return b.z === 0 ? this.R : Math.sqrt(q);
  }

  private cushionImpact(b: Ball, best: number): number {
    if (!this.nearCushion(b)) return best;
    const reach = this.noseReach(b);
    if (reach === 0) return best;
    this.eachNose(b, reach + 2 * S.maxTravel, (nx, ny, dist, arc) => {
      const gap = dist - reach;
      const vn = b.vx * nx + b.vy * ny;
      if (gap <= S.contactEps) {
        if (this.cushionApproach(b, nx, ny) > S.minApproach) best = 0;
        return;
      }
      if (arc) {
        const rr = arc.r + reach;
        const cx = b.x - arc.x;
        const cy = b.y - arc.y;
        const dot = cx * b.vx + cy * b.vy;
        if (dot >= 0) return;
        const t = firstRoot(b.vx * b.vx + b.vy * b.vy, dot, cx * cx + cy * cy - rr * rr);
        best = Math.min(best, t);
      } else if (vn < -S.minApproach) {
        best = Math.min(best, gap / -vn);
      }
    });
    return best;
  }

  private eachNose(
    b: Ball,
    range: number,
    f: (nx: number, ny: number, dist: number, arc?: { x: number; y: number; r: number }) => void,
  ): void {
    for (const s of this.table.segments) {
      const px = b.x - s.ax;
      const py = b.y - s.ay;
      const dist = px * s.nx + py * s.ny;
      if (dist < 0 || dist > range) continue;
      const along = px * s.dx + py * s.dy;
      if (along < -S.maxTravel || along > s.len + S.maxTravel) continue;
      if (along >= 0 && along <= s.len) f(s.nx, s.ny, dist);
    }
    for (const a of this.table.arcs) {
      const px = b.x - a.x;
      const py = b.y - a.y;
      const d2 = px * px + py * py;
      const far = range + a.r;
      if (d2 > far * far || d2 < 1e-12) continue;
      const d = Math.sqrt(d2);
      if (d < a.r) continue;
      f(px / d, py / d, d - a.r, a);
    }
  }

  private noseNormalZ(b: Ball): number {
    return (b.z + this.R - this.table.noseZ) / this.R;
  }

  private cushionApproach(b: Ball, nx: number, ny: number): number {
    const vn = b.vx * nx + b.vy * ny;
    if (this.grounded(b)) return -vn;
    const nz = this.noseNormalZ(b);
    return -(vn * Math.sqrt(1 - nz * nz) + b.vz * nz);
  }

  // --- contact resolution -------------------------------------------------------------

  private resolveContacts(): boolean {
    let any = false;
    for (let pass = 0; pass < 400; pass++) {
      const c = this.hardestContact();
      if (!c) break;
      any = true;
      const e = pass < 200 ? 1 : 0;
      if (c.kind === 'cushion') {
        this.hitCushion(c, e);
        continue;
      }
      const cluster = pass < 20 ? this.touching(c.a, c.b) : [];
      if (cluster.length > 2) this.hitCluster(cluster, c.approach);
      else this.hitBalls(c.a, c.b, e);
    }
    return any;
  }

  private hardestContact(): Contact | undefined {
    const { balls, leaving, near } = this;
    const D = 2 * this.R;
    let best: Contact | undefined;
    let top: number = S.minApproach;
    for (let k = 0; k < near.length; k += 2) {
      const a = balls[near[k]!]!;
      const b = balls[near[k + 1]!]!;
      if (a.state !== 'on' || b.state !== 'on') continue;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      if (dx > D + 1e-4 || dx < -D - 1e-4 || dy > D + 1e-4 || dy < -D - 1e-4) continue;
      const dz = b.z - a.z;
      const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
      if (d > D + S.contactEps || d < 1e-9) continue;
      if (d < D) {
        const half = (D - d) / 2 / d;
        a.x -= dx * half;
        a.y -= dy * half;
        b.x += dx * half;
        b.y += dy * half;
      }
      const approach = -((b.vx - a.vx) * dx + (b.vy - a.vy) * dy + (b.vz - a.vz) * dz) / d;
      if (approach > top) {
        top = approach;
        best = { kind: 'ball', a, b, approach };
      }
    }
    for (let i = 0; i < balls.length; i++) {
      const a = balls[i]!;
      if (a.state !== 'on') continue;
      if (leaving[i] || !this.nearCushion(a)) continue;
      const reach = this.noseReach(a);
      if (reach === 0) continue;
      this.eachNose(a, reach + S.contactEps, (nx, ny, dist) => {
        if (dist < reach) {
          a.x += nx * (reach - dist);
          a.y += ny * (reach - dist);
        }
        const approach = this.cushionApproach(a, nx, ny);
        if (approach > top) {
          top = approach;
          best = { kind: 'cushion', a, nx, ny, approach };
        }
      });
    }
    return best;
  }

  private hitBalls(a: Ball, b: Ball, bounce: number): void {
    let nx = b.x - a.x;
    let ny = b.y - a.y;
    let nz = b.z - a.z;
    const d = Math.sqrt(nx * nx + ny * ny + nz * nz);
    nx /= d;
    ny /= d;
    nz /= d;
    const flat = this.grounded(a) && this.grounded(b);
    const rx = a.vx - b.vx;
    const ry = a.vy - b.vy;
    const rz = a.vz - b.vz;
    const vn = rx * nx + ry * ny + rz * nz;
    const e = vn < 0.01 ? 0 : ballBounce(vn) * bounce;
    const jn = ((1 + e) * vn) / 2;

    this.pushApart(a, b, nx, ny, nz, jn, flat);
    for (const q of [a, b]) if (q.z === 0 && q.vz < 0) this.bounceOnSlate(q);
    this.emitHit(a, b, vn);
  }

  /** Normal impulse (per unit mass) along n plus the friction it allows. */
  private pushApart(
    a: Ball,
    b: Ball,
    nx: number,
    ny: number,
    nz: number,
    jn: number,
    flat: boolean,
  ): void {
    const R = this.R;
    const rx = a.vx - b.vx;
    const ry = a.vy - b.vy;
    const rz = a.vz - b.vz;
    const vn = rx * nx + ry * ny + rz * nz;
    const wx = a.wx + b.wx;
    const wy = a.wy + b.wy;
    const wz = a.wz + b.wz;
    const tx = rx - vn * nx + R * (wy * nz - wz * ny);
    const ty = ry - vn * ny + R * (wz * nx - wx * nz);
    const tz = rz - vn * nz + R * (wx * ny - wy * nx);
    const slip = Math.sqrt(tx * tx + ty * ty + tz * tz);
    let fx = 0;
    let fy = 0;
    let fz = 0;
    if (slip > 1e-9) {
      const jt = Math.min(ballGrip(slip) * jn, slip / 7) / slip;
      fx = jt * tx;
      fy = jt * ty;
      fz = jt * tz;
    }
    // Two balls on the cloth: the tiny vertical kick is absorbed by the slate.
    const lift = flat ? 0 : 1;
    a.vx -= jn * nx + fx;
    a.vy -= jn * ny + fy;
    a.vz -= lift * (jn * nz + fz);
    b.vx += jn * nx + fx;
    b.vy += jn * ny + fy;
    b.vz += lift * (jn * nz + fz);
    const k = 2.5 / R;
    const mx = k * (ny * fz - nz * fy);
    const my = k * (nz * fx - nx * fz);
    const mz = k * (nx * fy - ny * fx);
    a.wx -= mx;
    a.wy -= my;
    a.wz -= mz;
    b.wx -= mx;
    b.wy -= my;
    b.wz -= mz;
  }

  private emitHit(a: Ball, b: Ball, speed: number, t = this.time): void {
    this.emit({
      type: 'ball',
      t,
      x: (a.x + b.x) / 2,
      y: (a.y + b.y) / 2,
      speed,
      a: a.id,
      b: b.id,
    });
  }

  /** Every ball connected to these two through touching balls. */
  private touching(a: Ball, b: Ball): Ball[] {
    const out = [a, b];
    const reach = (2 * this.R + S.clusterEps) ** 2;
    for (const p of out) {
      for (const q of this.balls) {
        if (q.state !== 'on' || out.includes(q)) continue;
        if ((p.x - q.x) ** 2 + (p.y - q.y) ** 2 + (p.z - q.z) ** 2 <= reach) out.push(q);
      }
    }
    return out;
  }

  /**
   * An impact into touching balls (the break, a tight pack). The balls are treated as stiff
   * springs for the fraction of a millisecond the impact lasts, so the force travels through
   * the pack the way it really does instead of ball by ball.
   */
  private hitCluster(cluster: Ball[], approach: number): void {
    const D = 2 * this.R;
    const h = S.clusterDt;
    const k = P.ballStiffness / this.table.spec.ballMass;
    const damping = (1.5 * (1 - ballBounce(approach))) / Math.max(approach, 0.05);
    const pairs: { a: Ball; b: Ball; flat: boolean; speed: number; at: number }[] = [];
    const reach = D + 0.002;
    cluster.forEach((a, i) => {
      for (const b of cluster.slice(i + 1)) {
        if ((a.x - b.x) ** 2 + (a.y - b.y) ** 2 + (a.z - b.z) ** 2 > reach * reach) continue;
        pairs.push({ a, b, flat: this.grounded(a) && this.grounded(b), speed: 0, at: 0 });
      }
    });

    let n = 0;
    for (let busy = true; busy && n < S.clusterMaxSteps; n++) {
      busy = false;
      for (const p of pairs) {
        const { a, b } = p;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const dz = b.z - a.z;
        const d2 = dx * dx + dy * dy + dz * dz;
        const vn = ((a.vx - b.vx) * dx + (a.vy - b.vy) * dy + (a.vz - b.vz) * dz) / D;
        if (d2 >= D * D) {
          if (vn > S.minApproach && d2 < (D + vn * S.clusterWait) ** 2) busy = true;
          continue;
        }
        busy = true;
        if (p.speed === 0) p.at = n;
        p.speed = Math.max(p.speed, vn);
        const d = Math.sqrt(d2);
        const depth = D - d;
        const force = k * depth * Math.sqrt(depth) * (1 + damping * vn);
        if (force > 0) this.pushApart(a, b, dx / d, dy / d, dz / d, force * h, p.flat);
      }
      for (const b of cluster) {
        b.x += b.vx * h;
        b.y += b.vy * h;
        b.z += b.vz * h;
      }
    }
    const start = this.time;
    this.time += n * h;
    this.track(this.reach);
    for (const b of cluster) {
      if (b.z < 0 && !this.pocketOver(b)) b.z = 0;
      if (b.z === 0 && b.vz < 0) this.bounceOnSlate(b);
    }
    pairs.sort((p, q) => p.at - q.at);
    for (const { a, b, speed, at } of pairs) {
      if (speed > S.minApproach) this.emitHit(a, b, speed, start + at * h);
    }
  }

  private hitCushion(c: Contact & { kind: 'cushion' }, bounce: number): void {
    const R = this.R;
    const b = c.a;
    const k = this.table.surface;
    const vn = c.approach;
    const e = Math.max(
      k.cushionRestitutionMin,
      k.cushionRestitution - k.cushionRestitutionLoss * vn,
    );
    // Towards the cushion is y, along it is x.
    const { nx, ny } = c;
    const body: CushionBody = {
      x: b.vy * nx - b.vx * ny,
      y: -b.vx * nx - b.vy * ny,
      z: b.vz,
      wx: R * (b.wy * nx - b.wx * ny),
      wy: R * (-b.wx * nx - b.wy * ny),
      wz: R * b.wz,
    };
    bounceOffCushion(body, {
      restitution: vn < 0.01 ? 0 : bounce * e,
      cushionFriction: k.cushionFriction,
      clothFriction: k.slidingFriction,
      sin: Math.max(-0.95, Math.min(0.95, (this.table.noseZ - b.z - R) / R)),
      grounded: this.grounded(b),
    });
    b.vx = -body.x * ny - body.y * nx;
    b.vy = body.x * nx - body.y * ny;
    b.vz = body.z;
    b.wx = (-body.wx * ny - body.wy * nx) / R;
    b.wy = (body.wx * nx - body.wy * ny) / R;
    b.wz = body.wz / R;
    if (b.z === 0 && b.vz < 0) this.bounceOnSlate(b);
    this.emit({ type: 'cushion', t: this.time, x: b.x, y: b.y, speed: vn, a: b.id });
  }
}

const ballBounce = (vn: number): number =>
  Math.max(P.ballRestitutionMin, P.ballRestitution - P.ballRestitutionLoss * vn);

const ballGrip = (slip: number): number =>
  P.ballFriction + P.ballFrictionExtra * dexpNeg(P.ballFrictionFade * slip);

/** Smallest t ≥ 0 with a·t² + 2·half·t + c = 0, given half < 0. Infinity if none. */
function firstRoot(a: number, half: number, c: number): number {
  if (c <= 0) return 0;
  const disc = half * half - a * c;
  if (disc < 0) return Infinity;
  return c / (-half + Math.sqrt(disc));
}

function hasMotion(b: Ball): boolean {
  return b.vx !== 0 || b.vy !== 0 || b.vz !== 0 || b.wx !== 0 || b.wy !== 0 || b.wz !== 0;
}

function stop(b: Ball): void {
  b.vx = b.vy = b.vz = b.wx = b.wy = b.wz = 0;
}

export const simulate = (table: Table, balls: readonly Ball[]): SimResult =>
  new Simulation(table, balls).run();
