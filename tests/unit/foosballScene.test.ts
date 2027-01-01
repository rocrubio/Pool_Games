import { Matrix4, Mesh, PerspectiveCamera, Raycaster, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { BALL, BARS, SWING, TABLE } from '../../src/foosball/config';
import { floorHeight, nearestPart, OFFSETS, PLAYER } from '../../src/foosball/geometry';
import { createSim } from '../../src/foosball/sim';
import { figureParts } from '../../src/render/foosball/figure';
import {
  FOOSBALL_BLOCK,
  FOOSBALL_PLACE,
  handleAt,
  PLAY_Y,
  poseFor,
  stationOf,
  toRoom,
  type Holding,
} from '../../src/render/foosball/layout';
import { FoosballScene } from '../../src/render/foosball/scene';
import { floorGeometry, LAMP_HEIGHT } from '../../src/render/foosball/table';
import { LINE_X, THROWER } from '../../src/render/darts/layout';
import {
  bend,
  besideTable,
  BLOCKS,
  DARTS,
  FLOOR_Y,
  HOMES,
  POSES,
  ROOM,
  ROUNDS,
  sight,
  SLOTS,
  START,
} from '../../src/render/room/plan';

/** How far a point of a hanging player is outside (+) or inside the capsules of the physics. */
function outside(p: Vector3, names?: readonly string[]): number {
  let best = Infinity;
  for (const part of PLAYER) {
    if (names && !names.includes(part.name)) continue;
    const a = new Vector3(part.f0, -part.d0, -part.y0);
    const ab = new Vector3(part.f1, -part.d1, -part.y1).sub(a);
    const len = ab.lengthSq();
    const t = len ? Math.min(1, Math.max(0, p.clone().sub(a).dot(ab) / len)) : 0;
    best = Math.min(best, p.distanceTo(a.addScaledVector(ab, t)) - part.radius);
  }
  return best;
}

function vertices(team: 0 | 1, seed: number): Vector3[] {
  return figureParts(team, seed).flatMap((g) => {
    const pos = g.getAttribute('position');
    return Array.from({ length: pos.count }, (_, i) => new Vector3().fromBufferAttribute(pos, i));
  });
}

describe('foosball players', () => {
  it.each([0, 1] as const)('team %i keeps to the shape the ball hits', (team) => {
    for (const seed of [0, 1, 2, 3, 9]) {
      for (const p of vertices(team, seed)) {
        expect(outside(p)).toBeLessThan(0.0025);
        // Feet and legs, where the play is, closer still.
        if (p.y < -0.042) expect(outside(p)).toBeLessThan(0.001);
      }
    }
  });

  it('fills the feet and legs the ball can hit', () => {
    const all = vertices(0, 1);
    for (const part of PLAYER.filter((p) => p.name === 'boot' || p.name === 'leg')) {
      const mid = new Vector3(
        (part.f0 + part.f1) / 2,
        -(part.d0 + part.d1) / 2,
        -(part.y0 + part.y1) / 2,
      );
      for (const dir of [new Vector3(1, 0, 0), new Vector3(-1, 0, 0)]) {
        const along = part.name === 'boot' ? new Vector3(0, 0, dir.x) : dir;
        const on = mid.clone().addScaledVector(along, part.radius);
        expect(Math.min(...all.map((v) => v.distanceTo(on)))).toBeLessThan(0.0045);
      }
    }
  });

  it('has a near and a far figure within their budgets', () => {
    for (const team of [0, 1] as const) {
      for (let seed = 0; seed < 32; seed++) {
        const count = (detail: 'near' | 'far') =>
          figureParts(team, seed, detail).reduce(
            (n, g) => n + g.getAttribute('position').count / 3,
            0,
          );
        expect(count('near')).toBeLessThanOrEqual(2500);
        expect(count('far')).toBeLessThanOrEqual(450);
      }
    }
  });

  it('keeps the far figure to the same shape', () => {
    for (const g of figureParts(0, 2, 'far')) {
      const pos = g.getAttribute('position');
      for (let i = 0; i < pos.count; i++) {
        const p = new Vector3().fromBufferAttribute(pos, i);
        expect(outside(p)).toBeLessThan(p.y < -0.042 ? 0.001 : 0.0025);
      }
    }
  });

  it('moves them as the physics moves the bars', () => {
    const scene = new FoosballScene();
    const a = createSim();
    const b = createSim();
    b.bars.forEach((bar, i) => {
      bar.s = i % 2 ? 0.07 : -0.06;
      bar.a = (i - 3.5) * 0.25;
    });
    scene.update(a, b, 1);
    scene.group.updateMatrixWorld(true);
    const inverse = new Matrix4().copy(scene.group.matrixWorld).invert();
    BARS.forEach((bar, i) => {
      const group = scene.group.children.filter((c) => c.type === 'Group')[i]!;
      const painted = group.children[0] as Mesh;
      const pos = painted.geometry.getAttribute('position');
      const local = inverse.clone().multiply(painted.matrixWorld);
      let low = 0;
      for (let k = 0; k < pos.count; k += 7) {
        const p = new Vector3().fromBufferAttribute(pos, k);
        // Leave the handle out.
        if (Math.abs(p.z) > TABLE.width / 2 || p.y > -0.045) continue;
        p.applyMatrix4(local);
        const ball = { x: p.x, y: -p.z, z: p.y, vx: 0, vy: 0, vz: 0, wx: 0, wy: 0, wz: 0 };
        const near = nearestPart(i, b.bars[i]!, ball);
        expect(near.d - near.radius).toBeLessThan(0.001);
        low++;
      }
      expect(low, `bar ${i} (${bar.role})`).toBeGreaterThan(20 * OFFSETS[bar.role]!.length);
    });
    scene.dispose();
  });
});

describe('foosball table', () => {
  it('draws the floor the ball runs on', () => {
    const pos = floorGeometry().getAttribute('position');
    for (let i = 0; i < pos.count; i++) {
      expect(pos.getY(i)).toBeCloseTo(floorHeight(pos.getX(i), -pos.getZ(i)), 6);
    }
    const ray = new Raycaster();
    const floor = new Mesh(floorGeometry());
    for (let x = -0.59; x < 0.6; x += 0.083) {
      for (let y = -0.34; y < 0.35; y += 0.061) {
        ray.set(new Vector3(x, 1, -y), new Vector3(0, -1, 0));
        const hit = ray.intersectObject(floor)[0]!;
        expect(Math.abs(hit.point.y - floorHeight(x, y))).toBeLessThan(0.0008);
      }
    }
  });

  it('shows the ball where it is, turns it as it spins and reports movement', () => {
    const scene = new FoosballScene();
    const a = createSim();
    const b = createSim();
    Object.assign(a.ball, { x: 0.1, y: 0.05, wy: 20 });
    Object.assign(b.ball, { x: 0.12, y: 0.05, wy: 20 });
    b.tick = 100;
    expect(scene.update(a, a, 1)).toBe(true);
    expect(scene.update(a, a, 1)).toBe(false);
    expect(scene.update(a, b, 0.5)).toBe(true);
    const ball = scene.group.children.find(
      (c) => Math.abs(c.position.x - 0.11) < 1e-6 && (c as Mesh).isMesh,
    )!;
    expect(ball.position.y).toBeCloseTo(BALL.radius);
    expect(ball.position.z).toBeCloseTo(-0.05);
    // Rolling towards +x turns the top of the ball towards +x.
    expect(new Vector3(0, 1, 0).applyQuaternion(ball.quaternion).x).toBeGreaterThan(0.5);
    scene.setScore([3, 1], [1, 0]);
    expect(scene.update(b, b, 1, 0.1)).toBe(true);
    scene.dispose();
  });

  it.each([0, 1] as const)('is all in the picture of side %i at 16:9', (side) => {
    const pose = poseFor(side);
    const camera = new PerspectiveCamera(pose.fov, 16 / 9, 0.05, 20);
    camera.position.set(...pose.at);
    camera.lookAt(...pose.look);
    camera.updateMatrixWorld();
    for (const x of [-0.75, 0.75])
      for (const z of [-0.45, 0.45])
        for (const y of [0, TABLE.wallHeight]) {
          const p = new Vector3(...toRoom([x, y, z])).project(camera);
          expect(Math.abs(p.x)).toBeLessThan(0.98);
          expect(Math.abs(p.y)).toBeLessThan(0.98);
        }
    // Own goal on the left, and the lamp out of the way.
    const own = new Vector3(...toRoom([side === 0 ? -0.6 : 0.6, 0, 0])).project(camera);
    expect(own.x).toBeLessThan(-0.3);
    const lamp = new Vector3(...toRoom([0, LAMP_HEIGHT, 0])).project(camera);
    expect(lamp.y > 1 || lamp.z > 1).toBe(true);
  });
});

describe('the view from a side', () => {
  it.each([0, 1] as const)('sees a ball lying against the near wall, side %i', (side) => {
    const eye = new Vector3(...poseFor(side).at);
    const ball = new Vector3(
      ...toRoom([0.2, BALL.radius, (side === 0 ? 1 : -1) * (TABLE.width / 2 - BALL.radius)]),
    );
    // Where the sight line crosses the plane of the wall's inner face it is above the wall.
    const wall = new Vector3(...toRoom([0, 0, (side === 0 ? 1 : -1) * (TABLE.width / 2)]));
    const t = (wall.x - eye.x) / (ball.x - eye.x);
    expect(eye.y + (ball.y - eye.y) * t).toBeGreaterThan(PLAY_Y + TABLE.wallHeight);
  });
});

/** Free floor between two rectangles, given as centre and half sizes. */
const gap = (
  a: { x: number; z: number; hx: number; hz: number },
  b: { x: number; z: number; hx: number; hz: number },
): number =>
  Math.hypot(
    Math.max(0, Math.abs(a.x - b.x) - a.hx - b.hx),
    Math.max(0, Math.abs(a.z - b.z) - a.hz - b.hz),
  );
const point = (p: { x: number; z: number }, r = 0) => ({ ...p, hx: r, hz: r });

describe('the place of the foosball table', () => {
  const table = FOOSBALL_BLOCK;

  it('agrees with where the scene stands', () => {
    expect([table.x, table.z]).toEqual([FOOSBALL_PLACE.x, FOOSBALL_PLACE.z]);
    expect(PLAY_Y).toBeCloseTo(FLOOR_Y + TABLE.playHeight);
    expect(table.x).toBeLessThan(0);
  });

  it('leaves walkways of 0.8 m to walls, furniture and stools', () => {
    for (const b of BLOCKS.filter((o) => o !== table))
      expect(gap(table, b), `${b.x} ${b.z}`).toBeGreaterThanOrEqual(0.8);
    for (const r of ROUNDS) expect(gap(table, point(r, r.r))).toBeGreaterThanOrEqual(0.8);
    expect(table.x - table.hx - ROOM.west).toBeGreaterThanOrEqual(0.8);
    expect(ROOM.south - table.z - table.hz).toBeGreaterThanOrEqual(0.8);
  });

  it('keeps off the darts line and out of the way of people', () => {
    const lane = {
      x: (ROOM.west + THROWER.x + 0.4) / 2,
      z: DARTS.z,
      hx: (THROWER.x + 0.4 - ROOM.west) / 2,
      hz: 0.6,
    };
    expect(LINE_X).toBeLessThan(THROWER.x);
    expect(gap(table, lane)).toBeGreaterThanOrEqual(0.8);
    for (const home of Object.values(HOMES))
      expect(gap(table, point(home, 0.25))).toBeGreaterThan(0.8);
    for (const slot of SLOTS) {
      for (const at of besideTable(slot)) expect(gap(table, point(at, 0.25))).toBeGreaterThan(0.5);
    }
  });

  it.each(['all', 'defence', 'attack'] as const)('has room to stand for %s', (holding: Holding) => {
    const sim = createSim();
    for (const side of [0, 1] as const) {
      for (const s of [-1, 1]) {
        sim.bars.forEach((bar, i) => {
          bar.s = (s * [0.655, 0.2, 0.2, 0.16][BARS[i]!.role]!) / 2;
        });
        const at = stationOf(side, holding, sim.bars);
        for (const b of BLOCKS.filter((o) => o !== table))
          expect(gap(point(at.stand, 0.22), b)).toBeGreaterThan(0);
        for (const hand of [at.left, at.right]) {
          expect(hand[1]).toBeCloseTo(PLAY_Y + SWING.axisHeight);
          expect(Math.hypot(hand[0] - at.stand.x, hand[2] - at.stand.z)).toBeLessThan(0.75);
        }
        expect(at.bars.every((i) => BARS[i]!.side === side)).toBe(true);
      }
    }
    // Two partners do not stand in each other.
    const [d, a] = [stationOf(0, 'defence', undefined), stationOf(0, 'attack', undefined)];
    expect(Math.hypot(d.stand.x - a.stand.x, d.stand.z - a.stand.z)).toBeGreaterThan(0.45);
  });

  it('has handles that follow the bars', () => {
    expect(handleAt(0, 0.1)[2]).toBeCloseTo(handleAt(0, 0)[2] - 0.1);
    expect(handleAt(0, 0)[2]).toBeGreaterThan(0.45);
    expect(handleAt(7, 0)[2]).toBeLessThan(-0.45);
  });

  it('is not crossed by the camera glides', () => {
    const poses = [...Object.values(POSES), sight(START)];
    const top = FLOOR_Y + table.h + 0.06;
    for (const a of poses) {
      for (const b of poses) {
        const m = bend(a.at, b.at);
        for (let i = 0; i <= 40; i++) {
          const t = i / 40;
          const [x, y, z] = [0, 1, 2].map(
            (k) => (1 - t) ** 2 * a.at[k]! + 2 * t * (1 - t) * m[k]! + t * t * b.at[k]!,
          ) as [number, number, number];
          const over = Math.abs(x - table.x) < table.hx && Math.abs(z - table.z) < table.hz;
          if (!over) continue;
          expect(y).toBeGreaterThan(top);
          // Under the lamp or beside it.
          const lamp = PLAY_Y + LAMP_HEIGHT;
          if (Math.hypot(x - table.x, z - table.z) < 0.35) expect(y).toBeLessThan(lamp - 0.05);
        }
      }
    }
  });
});
