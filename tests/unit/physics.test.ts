import { describe, expect, it } from 'vitest';
import { CUE, SURFACES } from '../../src/physics/config';
import { createRng, dcos, dexpNeg, dsin } from '../../src/physics/dmath';
import { cushionGap, isFrozen, ballGap } from '../../src/physics/geometry';
import { aimRay, predictPaths } from '../../src/physics/predict';
import { playShot } from '../../src/physics/shot';
import { Simulation, simulate } from '../../src/physics/sim';
import { miscueChance, powerFor, strike, strikeSpeed, wearChalk } from '../../src/physics/strike';
import { getTable, type Pocket, type Table } from '../../src/physics/table';
import { makeBall, type Ball, type Shot } from '../../src/physics/types';
import { rackBalls, tableFor, type RackKind } from '../../src/rules/racks';

const pool = getTable('pool');
const R = pool.spec.ballRadius;
const shot = (s: Partial<Shot>): Shot => ({
  angle: 0,
  power: 0.3,
  side: 0,
  top: 0,
  elevation: 0,
  ...s,
});
const play = (balls: Ball[], s: Partial<Shot>, chalk = 1, seed = 1) =>
  playShot(pool, balls, { shot: shot(s), chalk, seed });
const cueOf = (r: { balls: Ball[] }) => r.balls.find((b) => b.id === 0)!;

/** Cue ball position right before anything touches a cushion. */
function cueTravelAfterHit(top: number, power = 0.3): number {
  const gap = 0.12;
  const contactX = -0.3 + gap - 2 * R;
  const r = play([makeBall(0, -0.3, 0), makeBall(1, -0.3 + gap, 0)], { top, power });
  // Stop looking once a cushion, or the returning object ball, disturbs the cue ball.
  const hits = r.events.filter((e) => e.type === 'ball');
  const own = r.events.find((e) => e.type === 'cushion' && e.a === 0)?.t ?? Infinity;
  const cushion = Math.min(own, (hits[1]?.t ?? Infinity) - 0.02);
  let last = 0;
  for (const f of r.frames) if (f.t <= cushion) last = f.data[0]!;
  return last - contactX;
}

describe('deterministic maths', () => {
  it('matches Math.sin and Math.cos', () => {
    for (let a = -10; a < 10; a += 0.037) {
      expect(dsin(a)).toBeCloseTo(Math.sin(a), 13);
      expect(dcos(a)).toBeCloseTo(Math.cos(a), 13);
    }
  });
});

it('dexpNeg matches Math.exp', () => {
  for (let x = 0; x < 20; x += 0.037) expect(dexpNeg(x)).toBeCloseTo(Math.exp(-x), 10);
});

describe('cue ball after a straight hit', () => {
  it('stun stops it', () => {
    // A touch of draw cancels the roll picked up on the way.
    expect(Math.abs(cueTravelAfterHit(-0.03, 0.5))).toBeLessThan(2 * R);
  });
  it('follow rolls forward', () => expect(cueTravelAfterHit(0.4)).toBeGreaterThan(0.15));
  it('draw comes back', () => expect(cueTravelAfterHit(-0.45)).toBeLessThan(-0.15));
});

describe('spin', () => {
  const reboundY = (side: number) => {
    const r = play([makeBall(0, 0.6, 0)], { side, power: 0.25 });
    const hit = r.events.find((e) => e.type === 'cushion')!;
    const i = r.frames.findIndex((f) => f.t >= hit.t + 0.4);
    return r.frames[i]!.data[1]! - hit.y;
  };
  it('side changes the cushion angle, to the side it is on', () => {
    expect(reboundY(0)).toBeCloseTo(0, 6);
    expect(reboundY(0.5)).toBeLessThan(-0.03);
    expect(reboundY(-0.5)).toBeGreaterThan(0.03);
  });
  it('a raised cue with side curves the path a lot, a level cue only a little', () => {
    const bend = (elevation: number) => {
      const r = play([makeBall(0, -1, 0)], { side: 0.4, power: 0.3, elevation });
      const end = r.events.find((e) => e.type === 'cushion')?.t ?? r.duration;
      const f = r.frames.filter((q) => q.t < end);
      const [a, b] = [f[2]!.data, f[f.length - 1]!.data];
      const slope = (f[8]!.data[1]! - a[1]!) / (f[8]!.data[0]! - a[0]!);
      return b[1]! - (a[1]! + slope * (b[0]! - a[0]!));
    };
    // No cue is ever quite level (the butt clears the rail), so side always swerves slightly.
    expect(bend(0)).toBeLessThan(0);
    expect(bend(0)).toBeGreaterThan(-0.045);
    expect(bend(0) / bend(Math.PI / 6)).toBeLessThan(0.25);
    expect(bend(Math.PI / 6)).toBeLessThan(-0.02);
  });
  it('a steep massé makes the ball come back round', () => {
    const r = play([makeBall(0, 0, 0)], {
      side: 0.3,
      top: -0.45,
      power: 0.4,
      elevation: (75 * Math.PI) / 180,
    });
    const xs = r.frames.map((f) => f.data[0]!);
    expect(Math.max(...xs)).toBeGreaterThan(cueOf(r).x + 0.05);
    expect(Math.abs(cueOf(r).y)).toBeGreaterThan(0.02);
  });
});

describe('collisions', () => {
  it('throws the object ball on a stunned cut shot', () => {
    const cut = Math.PI / 6;
    const obj = makeBall(1, 0.1, 0);
    const cue = makeBall(0, 0.1 - 2 * R * Math.cos(cut), -2 * R * Math.sin(cut));
    cue.x -= 0.001;
    const r = play([cue, obj], { power: 0.3 });
    const f = r.frames.find((q) => q.t > 0.05)!;
    const dir = Math.atan2(f.data[7]! - obj.y, f.data[6]! - obj.x);
    expect(dir).toBeLessThan(cut - 0.01);
    expect(dir).toBeGreaterThan(cut - 0.12);
  });
  it('never gains energy', () => {
    const r = play(rackBalls('8-ball', 3), { power: 1 });
    const speeds = r.events.map((e) => e.speed);
    expect(Math.max(...speeds)).toBeLessThan(12);
  });
  it('loses more speed on harder cushion hits', () => {
    const ratio = (power: number) => {
      const r = play([makeBall(0, 1.1, 0)], { power });
      const [a, b] = r.events.filter((e) => e.type === 'cushion');
      return b ? b.speed / a!.speed : 0;
    };
    const early = (power: number) => {
      const r = play([makeBall(0, 1.1, 0)], { power });
      const e = r.events.find((q) => q.type === 'cushion')!;
      const i = r.frames.findIndex((f) => f.t > e.t);
      const [f, g] = [r.frames[i]!, r.frames[i + 1]!];
      return Math.abs((g.data[0]! - f.data[0]!) / (g.t - f.t)) / e.speed;
    };
    expect(early(0.9)).toBeLessThan(early(0.2));
    expect(ratio(0.9)).toBeLessThan(1);
  });
});

describe('jumping and pockets', () => {
  it('a hard elevated shot jumps a ball', () => {
    const r = play([makeBall(0, -0.6, 0), makeBall(1, -0.3, 0)], {
      power: 0.65,
      elevation: Math.PI / 4,
    });
    const passed = r.frames.find((f) => f.data[0]! > -0.2)!;
    const hit = r.events.find((e) => e.type === 'ball');
    expect(hit === undefined || hit.t > passed.t).toBe(true);
    expect(Math.max(...r.frames.map((f) => f.data[2]!))).toBeGreaterThan(R);
  });
  it('a ball can leave the table', () => {
    const r = play([makeBall(0, 0.7, 0.3)], { power: 1, elevation: 0.5 });
    expect(cueOf(r).state).toBe('off');
  });
  it('pots straight into all six pockets at several speeds, on both tables', () => {
    for (const kind of ['pool', 'snooker'] as const) {
      const t = getTable(kind);
      for (const p of t.pockets) {
        for (const power of [0.15, 0.3, 0.6]) {
          const from = makeBall(0, p.x - p.ox * 0.5, p.y - p.oy * 0.5);
          const angle = Math.atan2(p.oy, p.ox);
          const r = playShot(t, [from], { shot: shot({ angle, power }), chalk: 1, seed: 1 });
          expect(r.events.at(-1)).toMatchObject({ type: 'pocket', pocket: p.id });
        }
      }
    }
  });
  it('can rattle in the jaws and stay up', () => {
    let missed = 0;
    let dropped = 0;
    const p = pool.pockets[2]!;
    for (let i = -20; i <= 20; i++) {
      const angle = Math.atan2(p.y - 0, p.x - 0.6) + i * 0.004;
      const r = play([makeBall(0, 0.6, 0)], { angle, power: 0.55 });
      const c = r.events.filter((e) => e.type === 'cushion');
      if (r.events.some((e) => e.type === 'pocket' && e.pocket === 2)) dropped++;
      else if (c.length > 1 && c[1]!.t - c[0]!.t < 0.05) missed++;
    }
    expect(dropped).toBeGreaterThan(5);
    expect(missed).toBeGreaterThan(0);
  });
  it('a ball can hang on the lip', () => {
    const p = pool.pockets[1]!;
    const ball = makeBall(0, 0, p.y - p.r - 0.001);
    const other = makeBall(1, -0.5, 0);
    const r = playShot(pool, [other, ball], {
      shot: shot({ power: 0 }),
      chalk: 1,
      seed: 1,
    });
    expect(cueOf(r).state).toBe('on');
    ball.y += 0.002;
    expect(
      cueOf(playShot(pool, [ball], { shot: shot({ power: 0 }), chalk: 1, seed: 1 })).state,
    ).toBe('pocketed');
  });
});

describe('robustness', () => {
  const breaks: [RackKind, number][] = [
    ['8-ball', 60],
    ['9-ball', 60],
    ['snooker', 25],
  ];
  it.each(breaks)('%s: random full-power breaks never tunnel and always end', (kind, count) => {
    const table = getTable(tableFor(kind));
    const r = table.spec.ballRadius;
    const rng = createRng(99);
    for (let n = 0; n < count; n++) {
      const balls = rackBalls(kind, n);
      const target = balls[1]!;
      const cue = balls[0]!;
      const angle = Math.atan2(target.y - cue.y, target.x - cue.x) + (rng() - 0.5) * 0.06;
      const s = shot({
        angle,
        power: 1,
        side: (rng() - 0.5) * 0.7,
        top: (rng() - 0.5) * 0.7,
        elevation: rng() < 0.3 ? rng() * 0.6 : 0,
      });
      const out = playShot(table, balls, { shot: s, chalk: 1, seed: n });
      expect(out.timedOut).toBe(false);
      for (const f of out.frames) {
        for (let i = 0; i < balls.length; i++) {
          const [x, y, z] = [f.data[i * 6]!, f.data[i * 6 + 1]!, f.data[i * 6 + 2]!];
          expect(Number.isFinite(x + y + z)).toBe(true);
          if (z < -r) continue;
          for (let j = i + 1; j < balls.length; j++) {
            const zj = f.data[j * 6 + 2]!;
            if (zj < -r) continue;
            const d = Math.hypot(x - f.data[j * 6]!, y - f.data[j * 6 + 1]!, z - zj);
            if (d < 2 * r - 5e-4) throw new Error(`overlap ${2 * r - d} at ${f.t} seed ${n}`);
          }
        }
      }
      for (const b of out.balls) {
        if (b.state !== 'on') continue;
        expect(b.z).toBe(0);
        if (cushionGap(table, b) < -1e-5) throw new Error(`in cushion: ${JSON.stringify(b)}`);
        const inPlay = Math.abs(b.x) <= table.halfL && Math.abs(b.y) <= table.halfW;
        const nearPocket = table.pockets.some((p) => Math.hypot(p.x - b.x, p.y - b.y) < 0.15);
        expect(inPlay || nearPocket).toBe(true);
      }
    }
  });
  it('gives identical results for the same input and seed', () => {
    const run = () => play(rackBalls('8-ball', 7), { power: 1, side: 0.6, angle: 0.01 }, 0.1, 42);
    expect(run()).toEqual(run());
  });
  it('spreads the rack on the break', () => {
    const r = play(rackBalls('8-ball', 1), { power: 1, angle: 0.002 });
    const railed = new Set(r.events.flatMap((e) => (e.type === 'cushion' && e.a ? [e.a] : [])));
    expect(railed.size).toBeGreaterThanOrEqual(8);
  });
  it('is fast enough to search with', () => {
    const t0 = performance.now();
    for (let i = 0; i < 10; i++) play(rackBalls('8-ball', i), { power: 1 });
    expect((performance.now() - t0) / 10).toBeLessThan(250);
  });
});

describe('frozen balls', () => {
  it('are detected exactly', () => {
    const at = (x: number) => makeBall(1, x, 0);
    expect(isFrozen(ballGap(pool, at(0), at(2 * R)))).toBe(true);
    expect(isFrozen(ballGap(pool, at(0), at(2 * R + 1e-9)))).toBe(true);
    expect(isFrozen(ballGap(pool, at(0), at(2 * R + 0.0001)))).toBe(false);
    expect(isFrozen(cushionGap(pool, { x: 0.5, y: pool.halfW - R }))).toBe(true);
    expect(isFrozen(cushionGap(pool, { x: 0.5, y: pool.halfW - R - 0.0001 }))).toBe(false);
  });
});

describe('chalk and miscue', () => {
  it('full chalk inside the safe limit never miscues', () => {
    for (let seed = 0; seed < 500; seed++) {
      expect(play([makeBall(0, 0, 0)], { side: 0.5, power: 0.05 }, 1, seed).miscue).toBe(false);
    }
  });
  it('low chalk off centre can miscue, and the ball goes off line and weak', () => {
    const s = { side: 0.4, power: 0.4 };
    const all = Array.from({ length: 60 }, (_, seed) => play([makeBall(0, -1, 0)], s, 0.05, seed));
    const bad = all.filter((r) => r.miscue);
    const good = all.filter((r) => !r.miscue);
    expect(bad.length).toBeGreaterThan(0);
    expect(good.length).toBeGreaterThan(0);
    const speed = (r: (typeof all)[number]) =>
      Math.hypot(r.frames[1]!.data[0]! + 1, r.frames[1]!.data[1]!) / r.frames[1]!.t;
    expect(speed(bad[0]!)).toBeLessThan(speed(good[0]!) * 0.5);
  });
  it('wears more for harder and more off-centre hits', () => {
    const soft = wearChalk(1, shot({ power: 0.1 }));
    expect(wearChalk(1, shot({ power: 1 }))).toBeLessThan(soft);
    expect(wearChalk(1, shot({ power: 0.1, side: 0.5 }))).toBeLessThan(soft);
    expect(miscueChance({ side: CUE.maxOffset, top: 0 }, 0)).toBe(1);
  });
});

describe('aim help', () => {
  it('finds the ghost ball', () => {
    const ray = aimRay(pool, [makeBall(0, -0.5, 0), makeBall(1, 0, R)], 0)!;
    expect(ray.target).toBe(1);
    expect(Math.hypot(ray.ghost.x, ray.ghost.y - R)).toBeCloseTo(2 * R, 9);
    expect(ray.objectDir!.y).toBeGreaterThan(0);
    expect(ray.cueDir!.y).toBeLessThan(0);
  });
  it('predicted paths end where the real shot ends', () => {
    const balls = rackBalls('9-ball', 5);
    const s = shot({ power: 0.8, side: 0.2, top: 0.2, angle: 0.01 });
    const paths = predictPaths(pool, balls, s, 'full');
    const real = playShot(pool, balls, { shot: s, chalk: 1, seed: 1 });
    for (const p of paths) {
      const b = real.balls.find((q) => q.id === p.ball)!;
      const [x, y] = p.points.slice(-2);
      expect(Math.hypot(x! - b.x, y! - b.y)).toBeLessThan(2 * R);
    }
    expect(paths.length).toBeGreaterThan(3);
  });
  it('near mode shows two balls up to their first cushion', () => {
    const balls = [makeBall(0, -0.5, 0), makeBall(1, 0, 0.01), makeBall(2, 0.5, 0.3)];
    const paths = predictPaths(pool, balls, shot({ power: 0.7 }), 'near');
    expect(paths.map((p) => p.ball)).toEqual([0, 1]);
    const end = paths[1]!.points.slice(-2);
    expect(cushionGap(pool, { x: end[0]!, y: end[1]! })).toBeLessThan(0.002);
  });
});

describe('racks', () => {
  it('are tight, never overlap, and no two are the same', () => {
    for (let seed = 0; seed < 30; seed++) {
      for (const kind of ['8-ball', '9-ball', 'snooker'] as const) {
        const table = getTable(tableFor(kind));
        const balls = rackBalls(kind, seed);
        const gaps = balls.map((a) =>
          Math.min(...balls.filter((b) => b !== a).map((b) => ballGap(table, a, b))),
        );
        expect(Math.min(...gaps)).toBeGreaterThanOrEqual(-1e-12);
        const packed = gaps.filter((g) => g < 9e-4);
        expect(packed.length).toBeGreaterThanOrEqual(kind === '9-ball' ? 9 : 15);
        expect(Math.max(...packed)).toBeLessThan(1.5e-4);
      }
    }
    const xs = (seed: number) => rackBalls('8-ball', seed).map((b) => b.x);
    expect(xs(1)).not.toEqual(xs(2));
  });
});

// --- Published numbers ----------------------------------------------------------------
// "TP" is a technical proof by D. Alciatore, drdavepoolinfo.com/technical_proofs.

const DEG = 180 / Math.PI;
const rolling = (
  ball: Ball,
  speed: number,
  angle: number,
  r: number,
  roll = 1,
  side = 0,
): Ball => ({
  ...ball,
  vx: speed * Math.cos(angle),
  vy: speed * Math.sin(angle),
  wx: (-roll * speed * Math.sin(angle)) / r,
  wy: (roll * speed * Math.cos(angle)) / r,
  wz: (side * speed) / r,
});
const slip = (b: Ball, r: number) => Math.hypot(b.vx - r * b.wy, b.vy + r * b.wx);
const heading = (b: Ball) => Math.atan2(b.vy, b.vx) * DEG;

/** Runs until the first event, then on until ball 0 rolls again. */
function afterFirstEvent(table: Table, balls: Ball[]): { at: Ball[]; settled: Ball } {
  const sim = new Simulation(table, balls);
  let at: Ball[] | undefined;
  while (sim.step()) {
    if (sim.events.length && !at) at = sim.balls.map((b) => ({ ...b }));
    if (at && slip(sim.balls[0]!, table.spec.ballRadius) < 1e-6) break;
  }
  return { at: at!, settled: { ...sim.balls[0]! } };
}

describe('published numbers: cue strike', () => {
  it('gives the chosen speeds over the power scale', () => {
    const wanted: [number, number][] = [
      [0.1, 0.4],
      [0.25, 1.3],
      [0.5, 3.4],
      [0.75, 6.2],
      [1, 9.6],
    ];
    for (const [power, speed] of wanted) {
      expect(Math.abs(strikeSpeed(power) - speed)).toBeLessThan(0.2);
      expect(strikeSpeed(powerFor(speed))).toBeCloseTo(speed, 4);
    }
  });
  it('loses about 40% at the edge and squirts about 2 degrees (TP A.30, Platinum robot)', () => {
    const hit = (side: number) => {
      const b = makeBall(0, 0, 0);
      strike(b, shot({ side, power: 0.5 }), pool.spec);
      return b;
    };
    const ratio = Math.hypot(hit(0.5).vx, hit(0.5).vy) / hit(0).vx;
    expect(ratio).toBeGreaterThan(0.54);
    expect(ratio).toBeLessThan(0.64);
    // Right side sends the ball to the left.
    expect(heading(hit(0.5))).toBeGreaterThan(1.5);
    expect(heading(hit(0.5))).toBeLessThan(2.5);
  });
});

describe('published numbers: cushions', () => {
  // TP B.11, measured with high-speed video on a pool table; angles from the cushion.
  it.each([
    [20, 10.5, 8.4],
    [30, 23, 16.9],
    [40, 37, 25.2],
    [50, 46, 35.7],
    [60, 56, 48.7],
    [70, 70, 64.1],
  ])('pool: a rolling ball in at %i degrees leaves as measured', (angle, leaving, final) => {
    const b = rolling(makeBall(0, 0.35, pool.halfW - R - 0.02), 1, angle / DEG, R);
    const { at, settled } = afterFirstEvent(pool, [b]);
    expect(Math.abs(-heading(at[0]!) - leaving)).toBeLessThan(8);
    expect(Math.abs(-heading(settled) - final)).toBeLessThan(2.5);
  });
  it('pool: a rolling ball straight in loses about half its speed (Alciatore, HSV B.15)', () => {
    for (const v of [0.5, 1, 2, 4]) {
      const b = rolling(makeBall(0, pool.halfL - R - 0.004, 0.1), v, 0, R);
      const { settled } = afterFirstEvent(pool, [b]);
      expect(Math.abs(settled.vx / v)).toBeGreaterThan(0.43);
      expect(Math.abs(settled.vx / v)).toBeLessThan(0.55);
    }
  });
  it('snooker: speed kept straight in matches Mathavan et al. (2010), figure 7', () => {
    const table = getTable('snooker');
    const r = table.spec.ballRadius;
    for (const [v, out] of [
      [0.55, 0.47],
      [0.95, 0.8],
      [1.95, 1.84],
      [2.9, 2.41],
      [3.45, 2.75],
    ] as const) {
      const { at } = afterFirstEvent(table, [
        rolling(makeBall(0, table.halfL - r - 0.004, 0.1), v, 0, r),
      ]);
      expect(Math.abs(-at[0]!.vx / v - out / v)).toBeLessThan(0.08);
    }
  });
  it('running side widens the angle, reverse side closes it', () => {
    const out = (side: number) => {
      const b = rolling(makeBall(0, 0.35, pool.halfW - R - 0.02), 1.5, 60 / DEG, R, 1, side);
      return -heading(afterFirstEvent(pool, [b]).settled);
    };
    expect(out(1)).toBeLessThan(out(0) - 5);
    expect(out(-1)).toBeGreaterThan(out(0));
  });
  it('rolls the table lengths of TP B.6', () => {
    for (const [v, lengths] of [
      [0.67, 0.9],
      [1.34, 1.68],
      [1.55, 2],
      [2.24, 2.4],
      [3.13, 3],
      [5.36, 3.69],
    ] as const) {
      const sim = new Simulation(pool, [rolling(makeBall(0, -pool.halfL + R, 0.1), v, 0, R)]);
      let way = 0;
      let x = sim.balls[0]!.x;
      while (sim.step()) {
        way += Math.abs(sim.balls[0]!.x - x);
        x = sim.balls[0]!.x;
      }
      expect(Math.abs(way / (2 * pool.halfL - 2 * R) / lengths - 1)).toBeLessThan(0.1);
    }
  });
});

describe('published numbers: ball on ball', () => {
  const collide = (cut: number, v: number, roll: number, side = 0) => {
    const a = cut / DEG;
    const cue = makeBall(0, -2 * R * Math.cos(a) - 1e-6, -2 * R * Math.sin(a));
    return afterFirstEvent(pool, [rolling(cue, v, 0, R, roll, side), makeBall(1, 0, 0)]);
  };
  const thrown = (cut: number, v: number, roll: number, side = 0) =>
    cut - heading(collide(cut, v, roll, side).at[1]!);

  // TP 3.3: quarter, half and three-quarter ball hits.
  it.each([
    [48.59, 27.3],
    [30, 33.7],
    [14.48, 27.6],
  ])('a rolling cue ball cutting at %f degrees turns %f degrees', (cut, turn) => {
    expect(Math.abs(Math.abs(heading(collide(cut, 2, 1).settled)) - turn)).toBeLessThan(1.5);
  });
  it('a stunned cue ball leaves close to the tangent line', () => {
    for (const cut of [30, 48.59]) {
      const turn = Math.abs(heading(collide(cut, 2, 0).settled));
      expect(turn).toBeGreaterThan(90 - cut - 4);
      expect(turn).toBeLessThan(90 - cut + 0.5);
    }
  });
  // TP A.14, from Marlow's measurements: slow, medium and fast.
  it.each([
    [0.447, 0, 20, 2.6],
    [0.447, 0, 40, 5.1],
    [0.447, 0, 60, 4.6],
    [1.341, 0, 40, 3],
    [1.341, 0, 60, 2.3],
    [3.129, 0, 40, 1.3],
    [3.129, 0, 60, 0.9],
    [0.447, 1, 40, 2.85],
    [0.447, 1, 60, 3.85],
    [1.341, 1, 40, 1.3],
    [1.341, 1, 60, 1.77],
    [3.129, 1, 60, 0.7],
  ])('at %f m/s (roll %i) a %i degree cut throws %f degrees', (v, roll, cut, degrees) => {
    expect(Math.abs(thrown(cut, v, roll) - degrees)).toBeLessThan(0.5);
  });
  it('side throws a straight shot, and gearing side throws nothing', () => {
    expect(thrown(0, 0.447, 0, 0.625)).toBeLessThan(-4);
    expect(thrown(0, 1.341, 0, 0.5)).toBeLessThan(-2);
    expect(Math.abs(thrown(30, 1.341, 0, 0.5))).toBeLessThan(0.05);
  });
  it('draw and follow travel as the skid and roll formulas say (TP B.8)', () => {
    // A ball sent off with speed u and spin w settles at (5u + 2w) / 7 and then rolls v² / 2μg.
    const wide: Table = { ...pool, halfL: 50, halfW: 50, segments: [], arcs: [], pockets: [] };
    for (const [v, spin] of [
      [2, -1],
      [3, -0.8],
      [2, 1],
    ] as const) {
      const balls = [rolling(makeBall(0, 0, 0), v, 0, R, spin), makeBall(1, 2 * R + 1e-6, 0)];
      const { balls: end } = simulate(wide, balls);
      const { slidingFriction: ms, rollingFriction: mr } = SURFACES.pool;
      const u = v * 0.022;
      const final = (5 * u + 2 * spin * v) / 7;
      const skid = Math.abs(final * final - u * u) / (2 * ms * 9.81);
      const way = Math.sign(spin) * (skid + (final * final) / (2 * mr * 9.81));
      expect(Math.abs(end[0]!.x / way - 1)).toBeLessThan(0.15);
    }
  });
});

describe('published numbers: pockets and the break', () => {
  /** Width in millimetres, across the line of the shot, from which a ball still drops. */
  const width = (p: Pocket, v: number, turn: number) => {
    const back = p.side ? pool.spec.side : pool.spec.corner;
    const depth = back.shelf + back.hole;
    const a = Math.atan2(p.oy, p.ox) + turn / DEG;
    const [c, s] = [Math.cos(a), Math.sin(a)];
    let n = 0;
    for (let off = -0.08; off <= 0.08; off += 0.002) {
      const x = p.x - p.ox * depth - c * 0.4 - s * off;
      const y = p.y - p.oy * depth - s * 0.4 + c * off;
      const end = simulate(pool, [rolling(makeBall(1, x, y), v, a, R)]);
      if (end.events.at(-1)?.type === 'pocket') n++;
    }
    return n * 2;
  };
  it('accepts the widths of Alciatore (Billiards Digest, December 2004)', () => {
    const [side, corner] = [pool.pockets[1]!, pool.pockets[2]!];
    expect(Math.abs(width(corner, 0.8, 0) - 77)).toBeLessThan(10);
    expect(Math.abs(width(corner, 4, 0) - 70)).toBeLessThan(10);
    expect(Math.abs(width(side, 0.8, 0) - 95)).toBeLessThan(10);
    expect(Math.abs(width(side, 4, 20) - 79)).toBeLessThan(10);
    expect(width(side, 0.8, 55)).toBeLessThan(width(side, 0.8, 0) * 0.5);
  });
  it('a potted ball falls to the bottom without stopping on the way', () => {
    const p = pool.pockets[2]!;
    const b = makeBall(1, p.x - p.ox * 0.4, p.y - p.oy * 0.4);
    const r = simulate(pool, [rolling(b, 1, Math.atan2(p.oy, p.ox), R)]);
    const zs = r.frames.map((f) => f.data[2]!);
    const start = zs.findIndex((z) => z < -0.002);
    for (let i = start + 1; i < zs.length; i++) {
      expect(zs[i]! < zs[i - 1]! || zs[i]! <= -0.139).toBe(true);
    }
    expect(zs.at(-1)).toBeLessThan(-0.139);
    const e = r.events.find((q) => q.type === 'pocket')!;
    expect(r.duration - e.t).toBeLessThan(0.2);
  });
  it('breaks pot about one ball and never play out the same', () => {
    // Tournament records (AzBilliards, 2016-2026): 46-78% of breaks pot, 1.0-1.2 balls each.
    const rng = createRng(5);
    let potted = 0;
    let made = 0;
    const count = 120;
    for (let n = 0; n < count; n++) {
      const balls = rackBalls('8-ball', n);
      balls[0]!.y = (rng() - 0.5) * 0.4;
      const angle = Math.atan2(-balls[0]!.y, 2 * pool.halfL * 0.5) + (rng() - 0.5) * 0.008;
      const r = play(balls, { power: 0.95, angle, top: 0.1 });
      const k = r.balls.filter((b) => b.id && b.state === 'pocketed').length;
      potted += k;
      if (k) made++;
    }
    expect(potted / count).toBeGreaterThan(0.6);
    expect(potted / count).toBeLessThan(1.8);
    expect(made / count).toBeGreaterThan(0.45);
    expect(made / count).toBeLessThan(0.85);
  });
});
