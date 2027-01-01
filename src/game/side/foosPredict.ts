/*
 * What a guest sees at foosball. The host's pictures of the table are a little old; the guest
 * carries them on with the same physics to the moment at which a key pressed now would reach the
 * host, with its own keys already applied, and takes up the difference gently.
 */
import { BARS, barIndex, type Role } from '../../foosball/config';
import { unpackSim } from '../../foosball/pack';
import { advanceSim, copySim, createSim, queueInput, simTime } from '../../foosball/sim';
import type { FoosInput, FoosState } from '../../foosball/match';
import type { SimState } from '../../foosball/types';

/** How fast a difference between prediction and host dies out. */
const SMOOTH = 0.09;
/** The fastest a correction may move things on screen: m/s, m/s and rad/s. */
const BALL_RATE = 4;
const SLIDE_RATE = 1.5;
const SWING_RATE = 12;
/** Further off than this the ball is simply put there: no correction is that large. */
const JUMP = 0.8;
/** Longest stretch the table is carried forward. */
const AHEAD = 0.5;

interface Pending {
  n: number;
  /** Table time at which it was pressed, as far as we know the host's. */
  t: number;
  bars: number[];
  input: FoosInput;
}

export function fromBase64(text: string): Uint8Array {
  return Uint8Array.from(atob(text), (c) => c.charCodeAt(0));
}

const HALF: Record<string, readonly Role[]> = {
  all: [0, 1, 2, 3],
  defence: [0, 1],
  attack: [2, 3],
};

export class FoosPredictor {
  state: Omit<FoosState, 'sim'> | undefined;
  private sim = createSim();
  private pending: Pending[] = [];
  private n = 0;
  /** Seconds to add to our clock to get the host's table time at which a key would arrive. */
  private offset: number | undefined;
  private readonly ball = { x: 0, y: 0, z: 0 };
  private readonly bars = BARS.map(() => ({ s: 0, a: 0 }));
  private drawn = 0;

  /** Takes a key of ours at `now` (seconds) and returns the message number and table time. */
  input(seat: number, input: FoosInput, now: number): { n: number; t: number } {
    const n = ++this.n;
    const t = Math.max(0, now + (this.offset ?? 0));
    const at = this.state?.seats[seat];
    if (!at || !this.state || this.state.pausedBy >= 0) return { n, t };
    // The press that kicks off only sends the ball on its way.
    const { phase, rolling, kickoff } = this.state;
    const kicks = phase === 'kickoff' && !rolling && at.side === kickoff && input.role === 2;
    if (kicks && input.key === 'shoot' && input.down) return { n, t };
    const roles = input.role === undefined ? HALF[at.half]! : [input.role];
    const bars = roles.map((role) => barIndex(at.side, role));
    const p = { n, t, bars, input };
    this.pending.push(p);
    this.queue(this.sim, p);
    return { n, t };
  }

  private queue(sim: SimState, p: Pending): void {
    for (const bar of p.bars) {
      const { key, down, fine } = p.input;
      queueInput(sim, { t: p.t, bar, key, down, fine: !!fine });
    }
  }

  /** A picture of the host's table, with the last key of ours it has seen. */
  picture(
    state: Omit<FoosState, 'sim'>,
    bytes: Uint8Array,
    ack: number,
    rtt: number,
    now: number,
  ): boolean {
    const sim = unpackSim(bytes);
    if (!sim) return false;
    const at = simTime(sim);
    const sample = at + rtt - now;
    const off = this.offset;
    const first = off === undefined || Math.abs(sample - off) > 0.25;
    this.offset = first ? sample : off + (sample - off) * 0.08;
    // A new match counts its time from the start again.
    if (first) this.pending = [];
    const before = this.state && !first ? this.view(now) : undefined;
    // A ball brought in afresh is put where it is, not slid there.
    const fresh =
      state.phase !== this.state?.phase && (state.phase === 'rollin' || state.phase === 'kickoff');
    const paused = state.pausedBy >= 0;
    // What the host has seen and what lies before this picture is in it already.
    this.pending = paused ? [] : this.pending.filter((p) => p.n > ack || p.t > at);
    this.state = state;
    this.pending.forEach((p) => this.queue(sim, p));
    this.sim = sim;
    if (!paused) advanceSim(sim, Math.min(now + this.offset, at + AHEAD));
    if (before) this.keep(before, sim, fresh);
    else this.forget();
    return true;
  }

  private forget(): void {
    Object.assign(this.ball, { x: 0, y: 0, z: 0 });
    for (const o of this.bars) o.s = o.a = 0;
  }

  /** Remembers how far what was shown is from what is true now. */
  private keep(shown: SimState, sim: SimState, fresh: boolean): void {
    const { ball } = sim;
    const gap = { x: shown.ball.x - ball.x, y: shown.ball.y - ball.y, z: shown.ball.z - ball.z };
    const put = fresh || shown.live !== sim.live || Math.hypot(gap.x, gap.y, gap.z) > JUMP;
    Object.assign(this.ball, put ? { x: 0, y: 0, z: 0 } : gap);
    sim.bars.forEach((b, i) => {
      const o = this.bars[i]!;
      o.s = shown.bars[i]!.s - b.s;
      o.a = shown.bars[i]!.a - b.a;
    });
  }

  /**
   * Runs the prediction on. A bar the physics moves further than its speed (a ball found inside a
   * player pushes it out of the way at once) is brought there gently too.
   */
  private carry(until: number): void {
    const { sim } = this;
    const before = sim.bars.map((b) => ({ ...b }));
    const from = simTime(sim);
    advanceSim(sim, until);
    const dt = simTime(sim) - from;
    const beyond = (moved: number, reach: number): number =>
      moved - Math.max(-reach, Math.min(reach, moved));
    sim.bars.forEach((b, i) => {
      const was = before[i]!;
      const o = this.bars[i]!;
      o.s -= beyond(b.s - was.s, Math.max(Math.abs(b.v), Math.abs(was.v)) * dt);
      o.a -= beyond(b.a - was.a, Math.max(Math.abs(b.w), Math.abs(was.w)) * dt);
    });
  }

  /** The table as to be shown at `now` (seconds). */
  view(now: number): SimState {
    const { sim, state } = this;
    if (state && state.pausedBy < 0 && this.offset !== undefined) {
      const until = now + this.offset;
      if (until - simTime(sim) < AHEAD) this.carry(until);
    }
    const passed = Math.min(0.1, Math.max(0, now - this.drawn));
    this.drawn = Math.max(this.drawn, now);
    const k = Math.exp(-passed / SMOOTH);
    // The share of a difference that stays: it dies out, but never faster than `rate`.
    const left = (size: number, rate: number): number =>
      size ? 1 - Math.min(1 - k, (rate * passed) / size) : 0;
    const out = copySim(sim);
    const ball = left(Math.hypot(this.ball.x, this.ball.y, this.ball.z), BALL_RATE);
    this.ball.x *= ball;
    this.ball.y *= ball;
    this.ball.z *= ball;
    out.ball.x += this.ball.x;
    out.ball.y += this.ball.y;
    out.ball.z += this.ball.z;
    out.bars.forEach((b, i) => {
      const o = this.bars[i]!;
      o.s *= left(Math.abs(o.s), SLIDE_RATE);
      o.a *= left(Math.abs(o.a), SWING_RATE);
      b.s += o.s;
      b.a += o.a;
    });
    return out;
  }
}
