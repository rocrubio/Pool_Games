import { describe, expect, it } from 'vitest';
import { FoosballMatch, type FoosInput } from '../../src/foosball/match';
import { simTime } from '../../src/foosball/sim';
import type { SimState } from '../../src/foosball/types';
import { FoosPredictor, fromBase64 } from '../../src/game/side/foosPredict';
import { FoosMatch } from '../../src/net/foosMatch';
import { createRng } from '../../src/physics/dmath';

interface Frame {
  t: number;
  sim: SimState;
}

/** A match against a strong regular, seen by a guest 100 ms away, with jitter and lost pictures. */
function play(seed: number, seconds: number, lost: number) {
  const rng = createRng(seed);
  let now = 10_000;
  const wire: { at: number; run: () => void }[] = [];
  const later = (run: () => void): number => wire.push({ at: now + 40 + rng() * 25, run });
  const guest = new FoosPredictor();
  const events = new Set<string>();
  const match = new FoosMatch(
    FoosballMatch.start({ mode: '1v1', goals: 7, games: 3, computer: [true, false] }, seed),
    {
      send: (m) => {
        if (m.t === 'fev') for (const e of m.events) events.add(e.type);
        if (m.t !== 'fsnap' || rng() < lost) return;
        const text = JSON.stringify(m);
        later(() => {
          const p = JSON.parse(text) as typeof m;
          guest.picture(p.state, fromBase64(p.sim), p.ack[1]!, 0.105, now / 1000);
        });
      },
      to: () => undefined,
      others: () => undefined,
      save: () => undefined,
      seed: () => seed,
      clock: () => now,
      level: (seat) => (seat === 0 ? 'strong' : undefined),
      away: () => false,
    },
  );
  const host: SimState[] = [];
  const shown: Frame[] = [];
  const press = (input: FoosInput): void => {
    const { n, t } = guest.input(1, input, now / 1000);
    later(() => match.message(1, { t: 'fin', n, input: { ...input, t } }));
  };
  const held = new Map<string, FoosInput>();
  for (let frame = 0; frame < (seconds * 1000) / 16; frame++) {
    now += 16;
    wire.sort((a, b) => a.at - b.at);
    while (wire.length && wire[0]!.at <= now) wire.shift()!.run();
    match.tick();
    // The guest works its bars all the time: slides, and shots of every strength.
    if (frame % 7 === 0) {
      const role = Math.floor(rng() * 4) as 0 | 1 | 2 | 3;
      const key = (['up', 'down', 'shoot'] as const)[Math.floor(rng() * 3)]!;
      const id = `${role}${key}`;
      const down = !held.has(id);
      const input = { role, key, down };
      if (down) held.set(id, input);
      else held.delete(id);
      press(input);
    }
    host[match.state.sim.tick] = structuredClone(match.state.sim);
    if (guest.state) {
      const sim = guest.view(now / 1000);
      shown.push({ t: now / 1000, sim });
    }
  }
  return { host, shown, events };
}

/** The host's table at a tick, or the next one it was looked at. */
function at(host: SimState[], tick: number): SimState | undefined {
  for (let i = tick; i < tick + 40; i++) if (host[i]) return host[i];
  return undefined;
}

function measure(seed: number, lost: number) {
  const { host, shown, events } = play(seed, 60, lost);
  const ball: number[] = [];
  const off: number[] = [];
  const bars: number[] = [];
  const swing: number[] = [];
  const barsOff: number[] = [];
  const own: number[] = [];
  const ownOff: number[] = [];
  for (let i = 1; i < shown.length; i++) {
    const a = shown[i - 1]!.sim;
    const b = shown[i]!.sim;
    const dt = Math.max(0, simTime(b) - simTime(a), 0.016);
    const speed = (s: SimState): number => Math.hypot(s.ball.vx, s.ball.vy, s.ball.vz);
    const moved = Math.hypot(b.ball.x - a.ball.x, b.ball.y - a.ball.y, b.ball.z - a.ball.z);
    const truth = at(host, b.tick);
    const before = at(host, a.tick);
    if (!truth || !before || !truth.live || !before.live || !b.live || !a.live) continue;
    ball.push(Math.max(0, moved - Math.max(speed(a), speed(b)) * dt));
    off.push(Math.hypot(b.ball.x - truth.ball.x, b.ball.y - truth.ball.y, b.ball.z - truth.ball.z));
    b.bars.forEach((bar, n) => {
      const was = a.bars[n]!;
      bars.push(
        Math.max(0, Math.abs(bar.s - was.s) - Math.max(Math.abs(bar.v), Math.abs(was.v)) * dt),
      );
      swing.push(
        Math.max(0, Math.abs(bar.a - was.a) - Math.max(Math.abs(bar.w), Math.abs(was.w)) * dt),
      );
      barsOff.push(Math.abs(bar.s - truth.bars[n]!.s));
      if ([2, 4, 6, 7].includes(n)) {
        own.push(bars.at(-1)!);
        ownOff.push(barsOff.at(-1)!);
      }
    });
  }
  const q = (list: number[], p: number): number =>
    [...list].sort((x, y) => x - y)[Math.floor(p * (list.length - 1))]!;
  return {
    events,
    frames: ball.length,
    worst: { ball: q(ball, 1), bar: q(bars, 1), swing: q(swing, 1), own: q(own, 1) },
    most: { ball: q(off, 0.9), bar: q(barsOff, 0.9), own: q(ownOff, 0.9) },
    nearly: q(off, 0.99),
  };
}

describe('what a guest is shown, 100 ms away with jitter', () => {
  it.each([
    [1, 0],
    [3, 0.15],
    [4, 0.3],
  ])(
    'does not jump and stays with the host (match %i, %f of pictures lost)',
    (seed, lost) => {
      const m = measure(seed, lost);
      // The play covers what is hard to follow.
      for (const e of ['kick', 'wall', 'swing', 'goal']) expect(m.events).toContain(e);
      expect(m.frames).toBeGreaterThan(2500);
      // Beyond what its speed explains, nothing moves further in one picture than a correction may:
      // metres for the ball and the slide of a bar, radians for its swing.
      expect(m.worst.ball).toBeLessThan(0.07);
      expect(m.worst.bar).toBeLessThan(0.04);
      expect(m.worst.swing).toBeLessThan(0.25);
      expect(m.worst.own).toBeLessThan(0.02);
      // Nine pictures in ten are close to what the host has at that moment. The rest follow what the
      // other player did, which nobody could have known.
      expect(m.most.ball).toBeLessThan(0.05);
      expect(m.most.bar).toBeLessThan(0.05);
      expect(m.most.own).toBeLessThan(0.005);
      expect(m.nearly).toBeLessThan(0.4);
    },
    60_000,
  );
});
