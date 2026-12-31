import { describe, expect, it } from 'vitest';
import { PracticeSession } from '../../src/game/practice';
import { Playback } from '../../src/game/playback';
import { PULL_TIME, PUSH_TIME, STRIKE_TIME, strokePull } from '../../src/game/timing';
import { DEFAULTS, parseSettings } from '../../src/game/settings';
import { AimState } from '../../src/input/aim';
import { CUE } from '../../src/physics/config';
import { simulate } from '../../src/physics/sim';
import { getTable } from '../../src/physics/table';
import { makeBall } from '../../src/physics/types';
import { rackBalls, snookerSpots, SNOOKER_COLOURS } from '../../src/rules/racks';

const pool = getTable('pool');
const hit = { angle: 0, power: 0.5, side: 0, top: 0, elevation: 0 };

describe('aim', () => {
  it('turns 8 times slower with Shift and never jumps when it changes', () => {
    const normal = new AimState();
    const fine = new AimState();
    normal.angle = fine.angle = 1;
    normal.turn(80, 0.12, false, 8);
    fine.turn(80, 0.12, true, 8);
    expect((1 - normal.angle) / (1 - fine.angle)).toBeCloseTo(8, 9);
    const before = fine.angle;
    fine.turn(0, 0.12, false, 8);
    expect(fine.angle).toBe(before);
  });
  it('keeps power, tip and elevation inside their limits', () => {
    const a = new AimState();
    a.addPower(5);
    a.setTip(2, 2);
    a.raise(500);
    expect(a.power).toBe(1);
    expect(Math.hypot(a.side, a.top)).toBeCloseTo(CUE.maxOffset, 9);
    expect(a.elevation).toBe(CUE.maxElevation);
    a.addPower(-9);
    a.reset();
    expect(a.shot()).toMatchObject({ power: 0, side: 0, top: 0, elevation: 0 });
  });
});

describe('practice', () => {
  it('undoes and redoes shots, moves and removals', () => {
    const s = new PracticeSession('8-ball', 1);
    const start = structuredClone(s.balls);
    s.shoot(hit, 1);
    const after = structuredClone(s.balls);
    expect(s.chalk).toBeLessThan(1);
    expect(s.move(0, -0.5, 0.55)).toBe(true);
    const gone = s.balls.find((b) => b.id > 0 && b.state === 'on')!.id;
    expect(s.remove(gone)).toBe(true);
    expect(s.ball(gone)).toBeUndefined();
    s.undo();
    s.undo();
    expect(s.balls).toEqual(after);
    s.undo();
    expect(s.balls).toEqual(start);
    expect(s.chalk).toBe(1);
    expect(s.canUndo).toBe(false);
    s.redo();
    expect(s.balls).toEqual(after);
    s.shoot(hit, 2);
    expect(s.canRedo).toBe(false);
  });
  it('rejects overlapping and off-table placement, and keeps the cue ball', () => {
    const s = new PracticeSession('9-ball', 1);
    const one = s.ball(1)!;
    expect(s.move(0, one.x + 0.01, one.y)).toBe(false);
    expect(s.move(0, 5, 0)).toBe(false);
    expect(s.remove(0)).toBe(false);
    expect(s.canUndo).toBe(false);
  });
  it('puts a removed ball back next to an occupied spot', () => {
    const s = new PracticeSession('snooker', 1);
    s.remove(1);
    expect(s.add(1, 0, 0)).toBe(true);
    const [red, blue] = [s.ball(1)!, s.ball(SNOOKER_COLOURS.blue)!];
    expect(Math.hypot(red.x - blue.x, red.y - blue.y)).toBeGreaterThanOrEqual(0.0525 - 1e-9);
  });
  it('spots the cue ball again after a scratch', () => {
    const s = new PracticeSession('8-ball', 1);
    const p = s.table.pockets[0]!;
    s.move(0, -1.1, 0.45);
    s.shoot({ ...hit, angle: Math.atan2(p.y - 0.45, p.x + 1.1), power: 0.2 }, 1);
    expect(s.ball(0)).toMatchObject({ x: -0.635, y: 0 });
  });
});

describe('racks', () => {
  it('8-ball: 8 in the middle, one solid and one stripe in the back corners', () => {
    for (let seed = 0; seed < 50; seed++) {
      const b = rackBalls('8-ball', seed);
      const row = (n: number) =>
        b
          .filter((q) => q.id > 0)
          .sort((p, q) => p.x - q.x || p.y - q.y)
          .slice((n * (n + 1)) / 2, ((n + 1) * (n + 2)) / 2)
          .sort((p, q) => p.y - q.y);
      expect(row(2)[1]!.id).toBe(8);
      expect(row(0)[0]!.x).toBeCloseTo(0.635, 9);
      const corners = [row(4)[0]!.id, row(4)[4]!.id];
      expect(corners.filter((id) => id < 8)).toHaveLength(1);
      expect(new Set(b.map((q) => q.id)).size).toBe(16);
    }
  });
  it('9-ball: 9 on the foot spot, 1 at the apex', () => {
    const b = rackBalls('9-ball', 4);
    expect(b.find((q) => q.id === 9)!.x).toBeCloseTo(0.635, 6);
    const apex = b.filter((q) => q.id > 0).sort((p, q) => p.x - q.x)[0]!;
    expect(apex.id).toBe(1);
  });
  it('snooker: spots measured from the cushions, apex red close to the pink', () => {
    const s = snookerSpots();
    expect(s.yellow.x).toBeCloseTo(-3.569 / 2 + 0.737, 9);
    expect(s.black.x).toBeCloseTo(3.569 / 2 - 0.324, 9);
    const b = rackBalls('snooker', 1);
    const gap = b.find((q) => q.id === 1)!.x - s.pink.x - 0.0525;
    expect(gap).toBeGreaterThan(0);
    expect(gap).toBeLessThan(0.002);
    expect(b).toHaveLength(22);
  });
});

describe('playback', () => {
  it('ends exactly on the final state whatever the frame rate', () => {
    const s = new PracticeSession('8-ball', 3);
    const r = s.shoot(hit, 1);
    for (const dt of [1 / 30, 1 / 144]) {
      const p = new Playback(r.frames, r.duration);
      let data = p.advance(0);
      while (!p.done) data = p.advance(dt);
      r.balls.forEach((b, i) => expect(data[i * 6]).toBe(b.x));
    }
  });
  it('playback moves evenly at any frame rate, and the balls turn as far as they roll', () => {
    const balls = [makeBall(0, -1, 0)];
    const speed = 1.2;
    balls[0]!.vx = speed;
    balls[0]!.wy = speed / pool.spec.ballRadius;
    const r = simulate(pool, balls);
    for (const dt of [1 / 30, 1 / 60, 1 / 144]) {
      const p = new Playback(r.frames, r.duration);
      let x = p.advance(0)[0]!;
      let step = speed * dt;
      while (p.time < 1.2) {
        const d = p.advance(dt);
        const next = d[0]! - x;
        // Rolling friction is the only thing that may change the step.
        expect(Math.abs(step - next)).toBeLessThan(0.11 * dt * dt + 1e-9);
        expect(d[4]! * pool.spec.ballRadius * dt).toBeCloseTo(next, 5);
        x = d[0]!;
        step = next;
      }
    }
  });
  it('playback loses no time: many small steps end where one big step ends', () => {
    const r = new PracticeSession('9-ball', 2).shoot(hit, 1);
    const [a, b] = [new Playback(r.frames, r.duration), new Playback(r.frames, r.duration)];
    let small = a.advance(0);
    for (let i = 0; i < 300; i++) small = a.advance(0.005);
    const big = b.advance(1.5);
    for (let i = 0; i < big.length; i += 6) expect(small[i]).toBeCloseTo(big[i]!, 9);
  });
});

describe('stroke', () => {
  it('draws back, waits, speeds up into the ball and follows through', () => {
    for (const power of [0.1, 0.5, 1]) {
      const at = (t: number) => strokePull(t, power);
      expect(at(0)).toBe(0);
      expect(at(PULL_TIME)).toBeGreaterThan(0.04);
      expect(at(STRIKE_TIME)).toBeCloseTo(0, 9);
      expect(at(STRIKE_TIME + 0.1)).toBeLessThan(0);
      const early = at(STRIKE_TIME - PUSH_TIME) - at(STRIKE_TIME - PUSH_TIME * 0.8);
      const late = at(STRIKE_TIME - PUSH_TIME * 0.2) - at(STRIKE_TIME);
      expect(late).toBeGreaterThan(early * 3);
    }
    expect(strokePull(PULL_TIME, 1)).toBeGreaterThan(strokePull(PULL_TIME, 0.2));
    expect(STRIKE_TIME).toBeGreaterThanOrEqual(0.45);
    expect(STRIKE_TIME).toBeLessThanOrEqual(0.6);
  });
});

describe('settings', () => {
  it('survive corrupt or old data', () => {
    for (const bad of [null, '', '{', '[]', 'null', '7', '{"cloth":"toString","aimHelp":9}']) {
      expect(parseSettings(bad)).toEqual(DEFAULTS);
    }
    expect(parseSettings('{"aimHelp":5,"sensitivity":99}')).toEqual({ ...DEFAULTS, aimHelp: 5 });
  });
});
