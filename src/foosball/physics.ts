import {
  BALL,
  BARS,
  DT,
  FLOOR,
  forwardOf,
  GOAL,
  GRAVITY,
  NET,
  PLAYER_CONTACT,
  REST_SPEED,
  ROLES,
  SWING,
  TABLE,
  WALL,
} from './config';
import { stepBar, tickControl } from './control';
import { floorHeight, gapTo, nearestPart, PLAYER_LENGTH, type Closest } from './geometry';
import type { Ball, Bar, SimEvent, SimState } from './types';

const R = BALL.radius;
const M = BALL.mass;
const L2 = TABLE.length / 2;
const W2 = TABLE.width / 2;
const G2 = GOAL.width / 2;
/** Turning a sliding impulse into spin: solid ball, so tangential mobility is 3.5 / mass. */
const SPIN = 2.5 / (M * R * R);
/** No part of a player moves further than this between two looks when it is close to the ball. */
const FINE_TRAVEL = 0.0015;
/** This far under the floor the ball is in a box, not on the floor. */
const SUNK = 0.004;
const MIN_STEP = DT / 64;

/** Surfaces the ball is touching, as normals pointing away from them: it cannot go that way. */
type Touch = [number, number, number][];

interface Material {
  restitution: number;
  restitutionLoss: number;
  restitutionMin: number;
  friction: number;
}

/** Adds the impulse `(px, py, pz)` to the ball at the surface point in direction `-n`. */
function push(
  ball: Ball,
  nx: number,
  ny: number,
  nz: number,
  px: number,
  py: number,
  pz: number,
): void {
  ball.vx += px / M;
  ball.vy += py / M;
  ball.vz += pz / M;
  ball.wx += -R * (ny * pz - nz * py) * SPIN;
  ball.wy += -R * (nz * px - nx * pz) * SPIN;
  ball.wz += -R * (nx * py - ny * px) * SPIN;
}

/** The ball against something that does not move. `n` points from it to the ball. */
function hitStatic(
  ball: Ball,
  nx: number,
  ny: number,
  nz: number,
  depth: number,
  m: Material,
  touch: Touch,
  events: SimEvent[] | undefined,
  type: 'wall' | 'floor',
  t: number,
): number {
  ball.x += nx * depth;
  ball.y += ny * depth;
  ball.z += nz * depth;
  touch.push([nx, ny, nz]);
  const vn = ball.vx * nx + ball.vy * ny + ball.vz * nz;
  if (vn >= 0) return 0;
  const speed = -vn;
  const e =
    speed > REST_SPEED ? Math.max(m.restitutionMin, m.restitution - m.restitutionLoss * speed) : 0;
  const jn = M * speed * (1 + e);
  push(ball, nx, ny, nz, nx * jn, ny * jn, nz * jn);
  // Friction at the point of contact, against its sliding.
  const cx = ball.vx - R * (ball.wy * nz - ball.wz * ny);
  const cy = ball.vy - R * (ball.wz * nx - ball.wx * nz);
  const cz = ball.vz - R * (ball.wx * ny - ball.wy * nx);
  const along = cx * nx + cy * ny + cz * nz;
  const tx = cx - along * nx;
  const ty = cy - along * ny;
  const tz = cz - along * nz;
  const slip = Math.hypot(tx, ty, tz);
  if (slip > 1e-9) {
    const jt = Math.min(m.friction * jn, (slip * M) / 3.5);
    push(ball, nx, ny, nz, (-tx / slip) * jt, (-ty / slip) * jt, (-tz / slip) * jt);
  }
  if (events && speed > (type === 'floor' ? 0.3 : 0.12)) {
    events.push({ type, strength: speed, t });
  }
  return speed;
}

/** An edge of the goal mouth: a segment parallel to y or z, with a radius of its own. */
function edge(
  ball: Ball,
  x: number,
  y: number,
  z: number,
  radius: number,
  touch: Touch,
  events: SimEvent[] | undefined,
  t: number,
): void {
  const dx = ball.x - x;
  const dy = ball.y - y;
  const dz = ball.z - z;
  const d = Math.hypot(dx, dy, dz);
  const depth = R + radius - d;
  if (depth > 0 && d > 1e-9) {
    hitStatic(ball, dx / d, dy / d, dz / d, depth, WALL, touch, events, 'wall', t);
  }
}

const clampTo = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);

/** Floor, walls, goal mouths and goal boxes. */
function solveStatic(ball: Ball, touch: Touch, events: SimEvent[] | undefined, t: number): void {
  const ax = Math.abs(ball.x);
  const sx = ball.x < 0 ? -1 : 1;
  const ay = Math.abs(ball.y);
  const sy = ball.y < 0 ? -1 : 1;
  const inMouth = ay < G2 && ball.z < GOAL.height;

  // Below the level of the floor there is only the inside of a goal box.
  const sunk = ball.z < -SUNK;
  if (sunk && ax < L2 + R && ay < G2 && ax > L2 - R) {
    hitStatic(ball, sx, 0, 0, L2 + R - ax, WALL, touch, events, 'wall', t);
  }
  if (ax <= L2 && !sunk) {
    const h = floorHeight(ball.x, ball.y);
    if (ball.z - R < h) {
      let nx = 0;
      let ny = 0;
      let nz = 1;
      if (h > 0) {
        const gx = (floorHeight(ball.x + 1e-5, ball.y) - floorHeight(ball.x - 1e-5, ball.y)) / 2e-5;
        const gy = (floorHeight(ball.x, ball.y + 1e-5) - floorHeight(ball.x, ball.y - 1e-5)) / 2e-5;
        const len = Math.hypot(gx, gy, 1);
        nx = -gx / len;
        ny = -gy / len;
        nz = 1 / len;
      }
      hitStatic(ball, nx, ny, nz, (h - (ball.z - R)) * nz, FLOOR, touch, events, 'floor', t);
    }
  }

  const low = ball.z < TABLE.wallHeight + R / 2;
  if (low && ay + R > W2 && ay < W2 + R) {
    hitStatic(ball, 0, -sy, 0, ay + R - W2, WALL, touch, events, 'wall', t);
  }
  if (low && !inMouth && ax + R > L2 && ax < L2 + R) {
    // Beside a post the post itself is the surface.
    if (ay >= G2 + GOAL.postRadius * 2 || ball.z >= GOAL.height + R / 2) {
      hitStatic(ball, -sx, 0, 0, ax + R - L2, WALL, touch, events, 'wall', t);
    }
  }
  if (ax + R < L2 - GOAL.postRadius || ay > G2 + GOAL.postRadius * 2 + R) return;

  // Posts, crossbar and the lip of the floor.
  const post = G2 + GOAL.postRadius;
  edge(
    ball,
    sx * L2,
    sy * post,
    clampTo(ball.z, 0, GOAL.height),
    GOAL.postRadius,
    touch,
    events,
    t,
  );
  edge(ball, sx * L2, clampTo(ball.y, -post, post), GOAL.height, 0.002, touch, events, t);
  if (ax > L2 || ball.z < 0) edge(ball, sx * L2, clampTo(ball.y, -G2, G2), 0, 0, touch, events, t);
  if (ax <= L2) return;

  // Inside the box.
  if (ay + R > G2) hitStatic(ball, 0, -sy, 0, ay + R - G2, WALL, touch, events, 'wall', t);
  if (ball.z + R > GOAL.height) {
    hitStatic(ball, 0, 0, -1, ball.z + R - GOAL.height, WALL, touch, events, 'wall', t);
  }
  if (ball.z - R < -GOAL.drop) {
    hitStatic(ball, 0, 0, 1, -GOAL.drop - (ball.z - R), FLOOR, touch, events, 'floor', t);
    // The box holds it: no rolling back out over the lip.
    ball.vx *= 0.9;
    ball.vy *= 0.9;
  }
  const back = L2 + GOAL.depth;
  if (ax + R > back) {
    const net = {
      restitution: NET.restitution,
      restitutionLoss: 0,
      restitutionMin: 0,
      friction: 0,
    };
    const speed = hitStatic(ball, -sx, 0, 0, ax + R - back, net, touch, events, 'wall', t);
    if (speed > REST_SPEED) {
      ball.vz -= speed * NET.downShare;
      ball.wx *= NET.spinKept;
      ball.wy *= NET.spinKept;
      ball.wz *= NET.spinKept;
    }
  }
}

/**
 * The ball against one part of a player on bar `i`. The surface moves with the slide and the swing,
 * and the bar, pushed back with its own mass and inertia, gives a little.
 */
/** Up to this upward part of a contact's direction, it is taken as nearly a flat face. */
const FLAT_BELOW = 0.6;

function hitPlayer(
  i: number,
  bar: Bar,
  ball: Ball,
  c: Closest,
  touch: Touch,
  events: SimEvent[] | undefined,
  t: number,
): boolean {
  const depth = R + c.radius - c.d;
  if (depth <= 0 || c.d < 1e-9) return false;
  const { side, role, x } = BARS[i]!;
  const spec = ROLES[role]!;
  const dir = forwardOf(side);
  let nx = (ball.x - c.x) / c.d;
  let ny = (ball.y - c.y) / c.d;
  let nz = (ball.z - c.z) / c.d;
  // The faces of a moulded player stand upright: one met a little low does not throw the ball up,
  // as the round shape it is reckoned with would.
  // A hanging player, which nobody is swinging, does so hardly at all.
  const hanging = bar.mode === 0;
  if (nz > 0 && nz < (hanging ? 0.9 : FLAT_BELOW)) {
    nz *= hanging ? 0.15 : nz / FLAT_BELOW;
    const len = Math.hypot(nx, ny, nz);
    nx /= len;
    ny /= len;
    nz /= len;
  }

  // The point of the player's surface, seen from the axis: forward and up.
  const ex = dir * (c.x + nx * c.radius - x);
  const ez = c.z + nz * c.radius - SWING.axisHeight;
  /** What a turn of the bar does to that point, per radian. */
  const tx = -dir * ez;
  const tz = ex;

  // A ball held by floor or wall cannot give way into it; the bar has to.
  let mx = nx;
  let my = ny;
  let mz = nz;
  for (const [sx, sy, sz] of touch) {
    const into = mx * sx + my * sy + mz * sz;
    if (into < 0) {
      mx -= into * sx;
      my -= into * sy;
      mz -= into * sz;
    }
  }

  // Wedged against it, the ball does not spurt out upwards: the bar takes the whole blow.
  if (mx * mx + my * my + mz * mz < 0.25) mx = my = mz = 0;

  const gn = nx * tx + nz * tz;
  const ballShare = (mx * mx + my * my + mz * mz) / M;
  const k = ballShare + (ny * ny) / spec.mass + (gn * gn) / spec.inertia;
  if (k < 1e-9) return false;

  const ux = tx * bar.w;
  const uy = bar.v;
  const uz = tz * bar.w;
  const vn = (ball.vx - ux) * nx + (ball.vy - uy) * ny + (ball.vz - uz) * nz;

  // Out of each other, each by its share.
  const out = depth / k;
  ball.x += (mx * out) / M;
  ball.y += (my * out) / M;
  ball.z += (mz * out) / M;
  bar.s -= (ny * out) / spec.mass;
  bar.a -= (gn * out) / spec.inertia;

  if (vn >= 0) return true;
  const speed = -vn;
  const m = PLAYER_CONTACT;
  const e =
    speed > REST_SPEED ? Math.max(m.restitutionMin, m.restitution - m.restitutionLoss * speed) : 0;
  const j = (speed * (1 + e)) / k;
  ball.vx += (mx * j) / M;
  ball.vy += (my * j) / M;
  ball.vz += (mz * j) / M;
  bar.v -= (ny * j) / spec.mass;
  bar.w -= (gn * j) / spec.inertia;

  // Friction between surface and ball: cuts, pulls and pushes put spin on it.
  const rx = ball.vx - R * (ball.wy * nz - ball.wz * ny) - tx * bar.w;
  const ry = ball.vy - R * (ball.wz * nx - ball.wx * nz) - bar.v;
  const rz = ball.vz - R * (ball.wx * ny - ball.wy * nx) - tz * bar.w;
  const along = rx * nx + ry * ny + rz * nz;
  const sx = rx - along * nx;
  const sy = ry - along * ny;
  const sz = rz - along * nz;
  const slip = Math.hypot(sx, sy, sz);
  if (slip > 1e-9) {
    const qx = sx / slip;
    const qy = sy / slip;
    const qz = sz / slip;
    const gt = qx * tx + qz * tz;
    const kt = 3.5 / M + (qy * qy) / spec.mass + (gt * gt) / spec.inertia;
    const jt = Math.min(m.friction * j, slip / kt);
    push(ball, nx, ny, nz, -qx * jt, -qy * jt, -qz * jt);
    bar.v += (qy * jt) / spec.mass;
    bar.w += (gt * jt) / spec.inertia;
  }
  if (events && speed > 0.08) {
    const swinging = bar.mode === 2 || bar.mode === 3;
    events.push({ type: swinging ? 'kick' : 'foot', strength: speed, t, bar: i });
  }
  return true;
}

/** Rolling resistance and the dying of spin while the ball lies on the floor. */
function resist(ball: Ball, h: number): void {
  const speed = Math.hypot(ball.vx, ball.vy);
  if (speed > 0) {
    const keep = Math.max(0, 1 - (FLOOR.rollingFriction * GRAVITY * h) / speed);
    ball.vx *= keep;
    ball.vy *= keep;
    ball.wx *= keep;
    ball.wy *= keep;
  }
  ball.wz -= Math.sign(ball.wz) * Math.min(Math.abs(ball.wz), FLOOR.spinDecay * h);
}

/** Notes which bars touched the ball in this step. */
export interface StepResult {
  touched: number;
}

/** One fixed step of everything. Bars near the ball are followed closely, so nothing tunnels. */
export function stepPhysics(state: SimState, events?: SimEvent[]): StepResult {
  const { ball, bars } = state;
  const t = state.tick * DT;
  const result: StepResult = { touched: 0 };
  for (let i = 0; i < bars.length; i++) tickControl(i, bars[i]!);

  const near: number[] = [];
  if (state.live) {
    const reach = PLAYER_LENGTH + R + (Math.hypot(ball.vx, ball.vz) + 10) * DT;
    for (let i = 0; i < bars.length; i++) {
      if (Math.abs(ball.x - BARS[i]!.x) < reach) near.push(i);
    }
  }
  for (let i = 0; i < bars.length; i++) {
    if (!near.includes(i)) stepBar(i, bars[i]!, DT, t, events);
  }
  if (!state.live) return result;

  // A bar that passed through the ball is solid again once they are apart.
  if (state.ghost) {
    for (let i = 0; i < bars.length; i++) {
      const bit = 1 << i;
      if (!(state.ghost & bit) || (state.protect >= 0 && BARS[i]!.side !== state.protect)) continue;
      if (gapTo(i, bars[i]!, ball) > 0) state.ghost &= ~bit;
    }
  }

  let left = DT;
  while (left > 1e-12) {
    let h = left;
    if (near.length) {
      for (const i of near) {
        const bar = bars[i]!;
        const ghost = state.ghost & (1 << i);
        const gap = ghost ? Infinity : gapTo(i, bar, ball);
        const speed =
          Math.hypot(ball.vx, ball.vy - bar.v, ball.vz) + Math.abs(bar.w) * PLAYER_LENGTH + 0.5;
        h = Math.min(h, Math.max(MIN_STEP, Math.max(gap, FINE_TRAVEL) / speed));
      }
      h = Math.min(h, left);
      for (const i of near) stepBar(i, bars[i]!, h, t, events);
    }
    ball.vz -= GRAVITY * h;
    ball.x += ball.vx * h;
    ball.y += ball.vy * h;
    ball.z += ball.vz * h;

    const touch: Touch = [];
    solveStatic(ball, touch, events, t);
    let hit = false;
    for (const i of near) {
      if (state.ghost & (1 << i)) continue;
      const bar = bars[i]!;
      nearestPart(i, bar, ball, (c) => {
        if (!hitPlayer(i, bar, ball, c, touch, events, t)) return;
        result.touched |= 1 << i;
        hit = true;
      });
    }
    if (hit) solveStatic(ball, [], undefined, t);
    if (touch.some((n) => n[2] > 0.7)) resist(ball, h);
    left -= h;
  }

  if (state.protect >= 0) {
    for (let i = 0; i < bars.length; i++) {
      if (result.touched & (1 << i) && BARS[i]!.side === state.protect) state.protect = -1;
    }
  }
  return result;
}
