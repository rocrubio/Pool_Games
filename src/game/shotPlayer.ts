import type { Sound } from '../audio/sound';
import type { ShotOutcome } from '../physics/shot';
import type { Ball, Shot } from '../physics/types';
import type { View } from '../render/view';
import { Playback } from './playback';
import { PULL_TIME, PUSH_TIME, STRIKE_TIME } from './timing';

/** Metres per second from which a ball counts as rolling. */
const MOVING = 0.02;

export interface Point {
  x: number;
  y: number;
}

/** A shot being shown. The result is known from the start; this only plays it back. */
export interface Motion {
  before: Ball[];
  shot: Shot;
  outcome: ShotOutcome;
  from: Point;
  done(): void;
}

type Phase =
  | { name: 'aim' }
  | { name: 'strike'; t: number; pull: number; m: Motion }
  | { name: 'roll'; play: Playback; m: Motion; heard: number; last: Float64Array | undefined };

/** How far the cue is behind the ball `t` seconds into the stroke. */
function pullAt(t: number, power: number): number {
  const reach = 0.05 + 0.22 * power;
  return t < PULL_TIME
    ? reach * Math.sin((t / PULL_TIME) * (Math.PI / 2))
    : reach * Math.max(0, 1 - (t - PULL_TIME) / PUSH_TIME);
}

/** Plays a shot: the stroke of the cue, then the balls with everything there is to hear. */
export class ShotPlayer {
  phase: Phase = { name: 'aim' };

  constructor(
    private readonly view: View,
    private readonly sound: Sound,
    private readonly on: { struck(m: Motion): void; still(): void },
  ) {}

  get resting(): boolean {
    return this.phase.name === 'aim';
  }

  start(m: Motion): void {
    this.phase = { name: 'strike', t: 0, pull: 0, m };
  }

  stop(): void {
    this.sound.roll(0);
    this.phase = { name: 'aim' };
  }

  /** Moves on by `dt` seconds. Returns where the cue ball is while a shot is shown. */
  step(dt: number): Point | undefined {
    const p = this.phase;
    if (p.name === 'aim') return undefined;
    if (p.name === 'roll') return this.roll(p, dt);
    p.t += dt;
    p.pull = pullAt(p.t, p.m.shot.power);
    if (p.t >= STRIKE_TIME) this.strike(p.m, p.t - STRIKE_TIME);
    return p.m.from;
  }

  /** `late` is how much of this picture's time already belongs to the rolling balls. */
  private strike(m: Motion, late: number): void {
    const { outcome } = m;
    const play = new Playback(outcome.frames, outcome.duration);
    play.time = late;
    this.phase = { name: 'roll', play, m, heard: 0, last: undefined };
    const { power, side, top } = m.shot;
    if (outcome.miscue) this.sound.play('miscue', 0.4 + 0.6 * power);
    else this.sound.strike(power, Math.hypot(side, top));
    this.on.struck(m);
  }

  private roll(p: Phase & { name: 'roll' }, dt: number): Point {
    const data = p.play.advance(dt);
    this.hear(p, data, dt);
    this.view.balls.animate(p.m.before, data, dt);
    const i = p.m.before.findIndex((b) => b.id === 0) * 6;
    if (p.play.done) {
      this.phase = { name: 'aim' };
      this.on.still();
      p.m.done();
    }
    return { x: data[i]!, y: data[i + 1]! };
  }

  /** Plays what happened since the last picture. */
  private hear(p: Phase & { name: 'roll' }, data: Float64Array, dt: number): void {
    const { events } = p.m.outcome;
    for (; p.heard < events.length && events[p.heard]!.t <= p.play.time; p.heard++) {
      this.sound.event(events[p.heard]!);
    }
    let [fastest, moving] = [0, 0];
    if (p.last && dt > 0) {
      for (let i = 0; i < data.length; i += 6) {
        const v = Math.hypot(data[i]! - p.last[i]!, data[i + 1]! - p.last[i + 1]!) / dt;
        fastest = Math.max(fastest, v);
        if (v > MOVING) moving++;
      }
    }
    p.last = data;
    this.sound.roll(p.play.done ? 0 : fastest, moving);
  }
}
