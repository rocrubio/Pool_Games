import type { AimPose } from '../net/protocol';
import type { Shot } from '../physics/types';

const SEND_EVERY = 66;
const TAU = 2 * Math.PI;

/** What another player is lining up, smoothed between the updates that arrive. */
export class RemoteAim {
  private seat = -1;
  private target: AimPose | undefined;
  private shown: AimPose | undefined;

  set(seat: number, pose: AimPose): void {
    if (seat !== this.seat) this.shown = undefined;
    this.seat = seat;
    this.target = pose;
    this.shown ??= pose;
  }
  clear(): void {
    this.seat = -1;
    this.target = this.shown = undefined;
  }
  /** Moves towards the latest pose and returns what to draw for this seat. */
  step(seat: number, dt: number): AimPose | undefined {
    if (seat !== this.seat || !this.target || !this.shown) return undefined;
    const k = 1 - Math.exp(-14 * dt);
    const [a, b] = [this.shown.shot, this.target.shot];
    const mix = (x: number, y: number): number => x + (y - x) * k;
    const turn = ((((b.angle - a.angle + Math.PI) % TAU) + TAU) % TAU) - Math.PI;
    const shot: Shot = {
      angle: a.angle + turn * k,
      power: mix(a.power, b.power),
      side: mix(a.side, b.side),
      top: mix(a.top, b.top),
      elevation: mix(a.elevation, b.elevation),
    };
    const [p, q] = [this.shown.cue, this.target.cue];
    this.shown = { shot, cue: { x: mix(p.x, q.x), y: mix(p.y, q.y) } };
    return this.shown;
  }
}

/** Sends our own aim about 15 times per second, and only when it changed. */
export class AimSender {
  private last = '';
  private time = 0;
  reset(): void {
    this.last = '';
  }
  offer(now: number, pose: AimPose, send: (p: AimPose) => void): void {
    if (now - this.time < SEND_EVERY) return;
    const key = JSON.stringify(pose);
    if (key === this.last) return;
    this.last = key;
    this.time = now;
    send(pose);
  }
}
