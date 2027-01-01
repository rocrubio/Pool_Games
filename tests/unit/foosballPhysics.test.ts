import { describe, expect, it } from 'vitest';
import {
  BALL,
  barIndex,
  BARS,
  floorHeight,
  GOAL,
  GRAVITY,
  OFFSETS,
  PLAYER,
  ROLES,
  SWING,
  TABLE,
  type SimState,
} from '../../src/foosball';
import { gapTo } from '../../src/foosball/geometry';
import { createRng } from '../../src/physics/dmath';
import { key, run, speed, table } from './foosballHelp';

const R = BALL.radius;
const mid = barIndex(0, 2);
const midX = BARS[mid]!.x;

/** Furthest any part of a player reaches from the axis. */
const radius = Math.max(...PLAYER.map((p) => Math.hypot(p.f1, p.d1) + p.radius));

describe('the table', () => {
  it("every bar's players together cover the width", () => {
    const halfFoot = 0.015 + 0.0075;
    ROLES.forEach((spec, role) => {
      const outer = Math.max(...OFFSETS[role]!);
      expect(outer + spec.travel / 2 + halfFoot).toBeCloseTo(TABLE.width / 2, 3);
      // No strip between two players that neither can get to.
      expect(spec.spacing).toBeLessThan(spec.travel + 2 * (halfFoot + R));
    });
    expect(ROLES.map((r) => r.players)).toEqual([1, 3, 3, 4]);
  });

  it('neighbouring bars do not hit each other, and a raised player clears the ball', () => {
    for (let i = 1; i < BARS.length; i++) {
      expect(BARS[i]!.x - BARS[i - 1]!.x).toBeGreaterThan(2 * Math.min(radius, 0.075));
    }
    expect(radius).toBeLessThan(0.076);
    // The lowest point of a boot wound up to 70 degrees is above the ball.
    const boot = PLAYER[0]!;
    const a = (-70 * Math.PI) / 180;
    for (const [f, d] of [
      [boot.f0, boot.d0],
      [boot.f1, boot.d1],
    ] as const) {
      const low = SWING.axisHeight - (d * Math.cos(a) - f * Math.sin(a)) - boot.radius;
      expect(low).toBeGreaterThan(2 * R);
    }
  });

  it('is flat, rises into the corners, and the goals are wide and high enough', () => {
    expect(floorHeight(0.075, 0)).toBe(0);
    expect(floorHeight(0.6, 0.35)).toBeGreaterThan(0.01);
    expect(GOAL.width).toBeGreaterThan(4 * R);
    expect(GOAL.height).toBeGreaterThan(3 * R);
  });

  it('a ball does not die in a corner or midway between two bars', () => {
    for (const [x, y] of [
      [0.57, 0.32],
      [-0.57, -0.32],
      [0.155, 0.1],
    ] as const) {
      const s = table(x, y);
      s.ball.z = R + floorHeight(x, y);
      run(s, 1);
      expect(Math.hypot(s.ball.x - x, s.ball.y - y)).toBeGreaterThan(0.008);
    }
  });
});

/** Movement, turning and height energy, joules. */
const energy = (s: SimState): number => {
  const b = s.ball;
  const spin = 0.4 * BALL.mass * R * R * (b.wx ** 2 + b.wy ** 2 + b.wz ** 2);
  return (BALL.mass * speed(s) ** 2) / 2 + spin / 2 + BALL.mass * GRAVITY * b.z;
};

describe('walls and goals', () => {
  it('no wall ever gives energy', () => {
    const rng = createRng(5);
    for (let n = 0; n < 150; n++) {
      // Between the end wall and the keeper, and between the side wall and nothing.
      const end = n % 2 ? 1 : -1;
      const s = table(end * 0.575, (rng() - 0.5) * 0.6);
      Object.assign(s.ball, {
        z: R + rng() * 0.05,
        vx: end * rng() * 12,
        vy: (rng() - 0.5) * 12,
        vz: (rng() - 0.5) * 2,
        wx: (rng() - 0.5) * 600,
        wy: (rng() - 0.5) * 600,
        wz: (rng() - 0.5) * 600,
      });
      let before = energy(s);
      for (let i = 0; i < 25 && Math.abs(s.ball.x) > 0.57; i++) {
        run(s, 0.001);
        const now = energy(s);
        expect(now).toBeLessThan(before * 1.01 + 1e-4);
        before = now;
      }
    }
  });

  it('a wall sends a ball back slower', () => {
    const s = table(0, 0.3, 0, 6);
    const events = run(s, 0.03);
    expect(events.some((e) => e.type === 'wall')).toBe(true);
    expect(s.ball.vy).toBeLessThan(-2);
    expect(s.ball.vy).toBeGreaterThan(-5);
  });

  it('a shot into the mouth drops into the box and stays', () => {
    for (const v of [0.5, 4, 11]) {
      const s = table(0.575, 0.05, v, 0);
      run(s, 1);
      expect(s.ball.x).toBeGreaterThan(TABLE.length / 2);
      expect(s.ball.z).toBeLessThan(GOAL.scoredBelow);
    }
  });

  it('a post turns the ball away', () => {
    const s = table(0.565, GOAL.width / 2 + 0.005, 4, 0);
    run(s, 0.03);
    expect(s.ball.vx).toBeLessThan(0);
  });

  it('a ball that comes high off the back of the box can come out again', () => {
    const s = table(0.64, 0.07, 9, 0);
    Object.assign(s.ball, { z: 0.035, vz: 1.2, wy: 0 });
    run(s, 0.4);
    expect(s.ball.x).toBeLessThan(TABLE.length / 2);
    expect(s.ball.z).toBeGreaterThanOrEqual(0);
  });
});

/** Whether the ball is still where a ball can be: on the table, in a box, or flown over a wall. */
function inBounds(s: SimState): boolean {
  const { x, y, z } = s.ball;
  if (z > TABLE.wallHeight - 0.002) return true;
  const deep = Math.abs(x) > TABLE.length / 2 - R + 0.002;
  const inGoal = Math.abs(y) < GOAL.width / 2 && z < GOAL.height;
  return Math.abs(y) <= TABLE.width / 2 - R + 0.004 && (!deep || inGoal);
}

describe('fast play', () => {
  it('nothing tunnels and everything stays finite over many wild runs', () => {
    const rng = createRng(11);
    const keys = ['up', 'down', 'shoot'] as const;
    let hits = 0;
    let worst = 0;
    for (let n = 0; n < 250; n++) {
      const s = table((rng() - 0.5) * 1.1, (rng() - 0.5) * 0.6);
      const angle = rng() * 2 * Math.PI;
      s.ball.vx = Math.cos(angle) * 12 * rng();
      s.ball.vy = Math.sin(angle) * 12 * rng();
      for (let i = 0; i < 8; i++) {
        for (let t = rng() * 0.1; t < 0.5; t += 0.05 + rng() * 0.2) {
          const k = keys[Math.floor(rng() * 3)]!;
          key(s, i, k, true, t);
          key(s, i, k, false, t + 0.04 + rng() * 0.6);
        }
      }
      // Do not start inside a player.
      if (s.bars.some((b, i) => gapTo(i, b, s.ball) < 0.002)) continue;
      // A ball that flies over a wall is gone: the rules take it from there.
      for (let tick = 0; tick < 500 && s.ball.z <= TABLE.wallHeight; tick++) {
        hits += run(s, 0.001).filter((e) => e.type === 'kick' || e.type === 'foot').length;
        const b = s.ball;
        expect(Number.isFinite(b.x + b.y + b.z + b.vx + b.vy + b.vz + b.wx + b.wy + b.wz)).toBe(
          true,
        );
        expect(speed(s)).toBeLessThan(25);
        expect(inBounds(s)).toBe(true);
        s.bars.forEach((bar, i) => (worst = Math.min(worst, gapTo(i, bar, b))));
      }
    }
    expect(hits).toBeGreaterThan(200);
    // The ball is never far into a player: it cannot come out the other side of a foot.
    expect(worst).toBeGreaterThan(-0.006);
  });

  it('a full shot into a hanging player at 12 m/s does not pass through it', () => {
    for (let dy = -0.03; dy <= 0.03; dy += 0.002) {
      const s = table(midX - 0.07, dy, 12, 0);
      run(s, 0.008);
      // Straight on the feet it comes back; it is never found beyond them going straight on.
      if (Math.abs(dy) < 0.022) expect(s.ball.vx).toBeLessThan(6);
      expect(gapTo(mid, s.bars[mid]!, s.ball)).toBeGreaterThan(-0.004);
    }
  });

  it('the same start and keys give the same result', () => {
    const play = () => {
      const s = table(midX + 0.03, 0.02, 0.4, -0.3);
      key(s, mid, 'shoot', true, 0);
      key(s, mid, 'up', true, 0.2);
      key(s, mid, 'shoot', false, 0.45);
      run(s, 2);
      return s;
    };
    expect(play()).toEqual(play());
  });

  it('one second of play costs well under 100 ms', () => {
    const s = table(midX + 0.03, 0, 5, 3);
    for (let i = 0; i < 8; i++) key(s, i, 'up', true, 0);
    run(s, 0.5);
    const from = performance.now();
    run(s, 2);
    expect((performance.now() - from) / 2).toBeLessThan(100);
  });
});

describe('what the players can do', () => {
  it('cutting the ball puts spin on it and turns it', () => {
    const strike = (slide: boolean) => {
      const s = table(midX + 0.025, 0.012);
      if (slide) key(s, mid, 'up', true, 0.19);
      key(s, mid, 'shoot', true, 0);
      key(s, mid, 'shoot', false, 0.3);
      run(s, 0.33);
      return s.ball;
    };
    const straight = strike(false);
    const cut = strike(true);
    expect(Math.abs(cut.wz - straight.wz)).toBeGreaterThan(5);
    expect(Math.abs(cut.vy - straight.vy)).toBeGreaterThan(0.1);
  });

  it('a foot coming down on the ball moves it along the floor, never into it', () => {
    const s = table(midX + 0.035, 0);
    s.bars[mid]!.a = 1.2;
    for (let i = 0; i < 600; i++) {
      run(s, 0.001);
      expect(s.ball.z).toBeGreaterThan(R - 0.001);
      expect(gapTo(mid, s.bars[mid]!, s.ball)).toBeGreaterThan(-0.004);
    }
    expect(speed(s)).toBeLessThan(2);
  });

  it('winding up over a ball just behind knocks it back along the floor', () => {
    const s = table(midX - 0.03, 0.015);
    key(s, mid, 'shoot', true, 0);
    let touching = 0;
    for (let i = 0; i < 120; i++) {
      run(s, 0.001);
      expect(s.ball.z).toBeGreaterThan(R - 0.001);
      if (gapTo(mid, s.bars[mid]!, s.ball) < 0.001) touching++;
    }
    expect(touching).toBeGreaterThan(3);
    expect(s.ball.x).toBeLessThan(midX - 0.07);
  });

  it('a player can pass the ball across to another player of its bar', () => {
    const s = table(midX, 0.035);
    key(s, mid, 'down', true, 0);
    run(s, 0.5);
    // Bar against the near stop: the middle player is at -0.1, the ball beyond its reach.
    key(s, mid, 'down', false);
    key(s, mid, 'up', true, 0.55);
    key(s, mid, 'up', false, 0.75);
    Object.assign(s.ball, { x: midX, y: -0.065, vx: 0, vy: 0, wx: 0, wy: 0 });
    const first = run(s, 0.5).filter((e) => e.type === 'foot' || e.type === 'kick');
    expect(first.length).toBeGreaterThan(0);
    const after = run(s, 1.5);
    // It ran across and the next player over, at +0.33, stopped it.
    expect(s.ball.y).toBeGreaterThan(0.1);
    expect(s.ball.y).toBeLessThan(0.34);
    expect(Math.abs(s.ball.x - midX)).toBeLessThan(0.08);
    expect(after.length).toBeGreaterThan(0);
  });
});

describe('the bank shot', () => {
  /** Angle from the side wall's normal and speed, after a ball meets it at `deg` and `v` m/s. */
  function bank(deg: number, v: number): { angle: number; speed: number } {
    const a = (deg * Math.PI) / 180;
    const s = table(0, 0.2, v * Math.sin(a), v * Math.cos(a));
    // The players are held level, out of the way.
    const step = (): void => {
      for (const bar of s.bars) Object.assign(bar, { a: 1.6, w: 0 });
      run(s, 0.001);
    };
    for (let i = 0; i < 400 && s.ball.vy >= 0; i++) step();
    for (let i = 0; i < 30; i++) step();
    return {
      angle: (Math.atan2(s.ball.vx, -s.ball.vy) * 180) / Math.PI,
      speed: Math.hypot(s.ball.vx, s.ball.vy),
    };
  }

  it.each([30, 45, 53, 60])('comes off the side wall a little wider than %i degrees in', (deg) => {
    for (const v of [2, 4, 7]) {
      const out = bank(deg, v);
      expect(out.angle).toBeGreaterThan(deg);
      expect(out.angle).toBeLessThan(deg + 12);
      expect(out.speed).toBeGreaterThan(0.65 * v);
      expect(out.speed).toBeLessThan(0.9 * v);
    }
  });
});
