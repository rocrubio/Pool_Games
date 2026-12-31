import { describe, expect, it } from 'vitest';
import { CUE } from '../../src/physics/config';
import { createRng, dcos, dsin } from '../../src/physics/dmath';
import { cushionGap, isFrozen, ballGap } from '../../src/physics/geometry';
import { aimRay, predictPaths } from '../../src/physics/predict';
import { playShot } from '../../src/physics/shot';
import { miscueChance, wearChalk } from '../../src/physics/strike';
import { getTable } from '../../src/physics/table';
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
  it('a raised cue with side curves the path, a level cue does not', () => {
    const bend = (elevation: number) => {
      const r = play([makeBall(0, -1, 0)], { side: 0.4, power: 0.3, elevation });
      const end = r.events.find((e) => e.type === 'cushion')?.t ?? r.duration;
      const f = r.frames.filter((q) => q.t < end);
      const [a, b] = [f[2]!.data, f[f.length - 1]!.data];
      const slope = (f[8]!.data[1]! - a[1]!) / (f[8]!.data[0]! - a[0]!);
      return b[1]! - (a[1]! + slope * (b[0]! - a[0]!));
    };
    expect(Math.abs(bend(0))).toBeLessThan(0.002);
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
    const balls = rackBalls('8-ball', 1);
    const at = (row: number) => balls.filter((b) => b.id > 0).sort((a, b) => a.x - b.x)[row]!;
    expect(isFrozen(ballGap(pool, at(0), at(1)))).toBe(true);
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
