import { CUE } from '../physics/config';
import { clamp } from '../physics/dmath';
import type { Shot } from '../physics/types';

const TAU = 2 * Math.PI;

/** What the player is lining up. All changes are relative, so nothing ever jumps. */
export class AimState implements Shot {
  angle = 0;
  power = 0;
  side = 0;
  top = 0;
  elevation = 0;

  /** Turns the aim; a positive number turns right. */
  turn(degrees: number): void {
    this.angle = (((this.angle - (degrees * Math.PI) / 180) % TAU) + TAU) % TAU;
  }

  addPower(delta: number): void {
    this.power = clamp(Math.round((this.power + delta) * 1e5) / 1e5, 0, 1);
  }

  /** A whole percent reads better than what a held key happened to stop at. */
  roundPower(): void {
    this.power = Math.round(this.power * 100) / 100;
  }

  setTip(side: number, top: number): void {
    const d = Math.hypot(side, top);
    const k = d > CUE.maxOffset ? CUE.maxOffset / d : 1;
    this.side = side * k;
    this.top = top * k;
  }

  raise(degrees: number): void {
    this.elevation = clamp(this.elevation + (degrees * Math.PI) / 180, 0, CUE.maxElevation);
  }

  reset(): void {
    this.side = this.top = this.elevation = 0;
  }

  shot(): Shot {
    const { angle, power, side, top, elevation } = this;
    return { angle, power, side, top, elevation };
  }
}
