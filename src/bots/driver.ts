import type { Action, Play, ShotRequest, Snapshot } from '../game/matchCore';
import type { AimPose } from '../net/protocol';
import { activeSeat } from '../rules/match';
import { STRIKE_TIME } from '../game/timing';
import type { Brain } from './brain';
import type { Level } from './level';
import { agreesToRerack } from './think';

/** The match as the driver sees it, on this screen or in a room. */
export interface BotPort {
  snapshot(): Snapshot | undefined;
  level(seat: number): Level | undefined;
  paused(): boolean;
  /** False if the engine refused it. */
  shoot(seat: number, r: ShotRequest): boolean;
  act(seat: number, a: Action): boolean;
  aim(seat: number, pose: AimPose): void;
  seed(): number;
}

const PAUSE = 500;
const STEP = 66;
const SWING = 1500;
const HOLD = 350;

/** Plays the seats of the computer: waits for the balls, thinks, visibly aims, then shoots. */
export class BotDriver {
  private seen: Snapshot | undefined;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private run = 0;
  private still = 0;
  private angle = 0;

  constructor(
    private readonly port: BotPort,
    private readonly brain: Brain,
  ) {}

  /** Call after a shot: nobody acts until everyone has seen it. */
  played(p: Play): void {
    this.still = Date.now() + (p.duration + STRIKE_TIME) * 1000;
    this.angle = p.shot.angle;
  }

  /** Call whenever anything may have changed. */
  update(): void {
    const { port } = this;
    const s = port.snapshot();
    const stopped = !s || port.paused();
    if (!stopped && s === this.seen) return;
    this.stop();
    if (stopped) return;
    this.seen = s;
    const wait = Math.max(0, this.still - Date.now()) + PAUSE;

    const voter = s.vote?.waiting.find((seat) => port.level(seat));
    if (voter !== undefined) {
      const yes = s.vote!.what !== 'rerack' || agreesToRerack(s.match);
      this.after(wait, () => this.sure(port.act(voter, { k: 'answer', yes })));
      return;
    }
    const seat = activeSeat(s.match);
    const level = port.level(seat);
    const { phase } = s.match.frame;
    if (!level || s.vote || phase === 'over') return;
    const run = this.run;
    this.after(wait, () => {
      void this.brain(s.match, s.tips[seat]!, level, port.seed()).then((move) => {
        if (run !== this.run) return;
        if (move.k === 'act') this.sure(port.act(seat, move.a));
        else this.swing(seat, move.r);
      });
    });
  }

  stop(): void {
    this.run++;
    this.seen = undefined;
    clearTimeout(this.timer);
  }

  private after(ms: number, f: () => void): void {
    this.timer = setTimeout(f, ms);
  }

  /** Thinks again after a refusal, so a match can never get stuck. */
  private sure(done: boolean): void {
    if (done) return;
    this.stop();
    this.update();
  }

  private swing(seat: number, r: ShotRequest): void {
    const from = this.angle;
    const turn = Math.atan2(Math.sin(r.shot.angle - from), Math.cos(r.shot.angle - from));
    const start = Date.now();
    const step = (): void => {
      const t = Math.min(1, (Date.now() - start) / SWING);
      const ease = 1 - (1 - t) ** 3;
      const lift = Math.max(0, (t - 0.4) / 0.6);
      this.port.aim(seat, {
        cue: r.cue,
        shot: { ...r.shot, angle: from + turn * ease, power: r.shot.power * lift },
      });
      if (t < 1) this.after(STEP, step);
      else this.after(HOLD, () => this.sure(this.port.shoot(seat, r)));
    };
    step();
  }
}
