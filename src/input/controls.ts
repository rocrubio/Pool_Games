import { KeyAxis, RAMP } from './heldKeys';

export interface ControlHandlers {
  /** Turns the aim, in degrees. Right is positive. */
  aim(degrees: number): void;
  /** Changes the power, as a share of full power. `fine` while Shift is down. */
  power(change: number, fine: boolean): void;
  /** The power keys were let go after running. */
  powerRests(): void;
  elevation(notches: number): void;
  zoom(notches: number): void;
  tip(dx: number, dy: number): void;
  orbit(dx: number, dy: number): void;
  shoot(): void;
  /** Click on a ball or pocket to call it. */
  pick(x: number, y: number): void;
  /** Returns true if a ball under the pointer starts being dragged. */
  grab(x: number, y: number): boolean;
  drag(x: number, y: number): void;
  drop(x: number, y: number): void;
  hover(x: number, y: number): void;
  key(code: string): boolean;
  /** The table is in front, with no screen over it. */
  enabled(): boolean;
  /** A shot can be lined up now. */
  lining(): boolean;
  /** Degrees per second while a key is held. */
  aimSpeed(): number;
  fineFactor(): number;
}

type Mode = 'none' | 'click' | 'tip' | 'orbit' | 'ball';

/** Degrees that one tap turns the aim. */
export const AIM_STEP = 0.15;
/** Seconds until the aim runs at full speed; with Shift it takes as long as it always did. */
const AIM_RAMP = 0.75;
/** With Shift, no faster than at the former default speed, however fast the aim is set. */
const FINE_FROM = 45;
const POWER_STEP = 0.01;
const POWER_SPEED = 0.55;
const POWER_PER_NOTCH = 0.04;
/** Pixels the pointer may wander during a click. */
const CLICK = 5;

const seconds = (): number => performance.now() / 1000;

/** Turns raw mouse and keyboard events on the table view into game actions. */
export class Controls {
  private mode: Mode = 'none';
  private lastX: number | undefined;
  private lastY = 0;
  private travel = 0;
  private fine = false;
  private readonly axes: readonly KeyAxis[];

  constructor(
    private readonly el: HTMLElement,
    private readonly on: ControlHandlers,
    private readonly clock: () => number = seconds,
  ) {
    const fineFactor = (): number => on.fineFactor();
    this.axes = [
      new KeyAxis({
        keys: { KeyA: -1, ArrowLeft: -1, KeyD: 1, ArrowRight: 1 },
        step: AIM_STEP,
        speed: (fine) => (fine ? Math.min(on.aimSpeed(), FINE_FROM) : on.aimSpeed()),
        ramp: (fine) => (fine ? RAMP : AIM_RAMP),
        fineFactor,
        move: (degrees) => on.aim(degrees),
      }),
      new KeyAxis({
        keys: { KeyS: -1, ArrowDown: -1, KeyW: 1, ArrowUp: 1 },
        step: POWER_STEP,
        speed: () => POWER_SPEED,
        fineFactor,
        move: (change, fine) => on.power(change, fine),
        rest: (fine) => {
          if (!fine) on.powerRests();
        },
      }),
    ];
    el.addEventListener('pointerdown', this.down);
    el.addEventListener('pointermove', this.move);
    el.addEventListener('pointerup', this.up);
    el.addEventListener('pointercancel', this.cancel);
    el.addEventListener('pointerleave', () => (this.lastX = undefined));
    el.addEventListener('contextmenu', (e) => e.preventDefault());
    window.addEventListener('wheel', this.wheel, { passive: false });
    window.addEventListener('keydown', this.keydown);
    window.addEventListener('keyup', this.keyup);
    window.addEventListener('blur', this.cancel);
  }

  /** Once per picture: moves whatever the held keys move. */
  update(): void {
    const now = this.clock();
    for (const a of this.axes) {
      if (!this.on.enabled()) a.clear();
      else if (!this.on.lining()) a.pause(now);
      else a.update(this.fine, now);
    }
  }

  private readonly down = (e: PointerEvent): void => {
    if (!this.on.enabled() || this.mode !== 'none') return;
    const focus = document.activeElement as HTMLElement | null;
    focus?.blur();
    // A click that only leaves the chat must not call a ball.
    if (focus?.matches('input')) return;
    this.travel = 0;
    this.lastX = e.clientX;
    this.lastY = e.clientY;
    if (e.button === 2) this.mode = 'orbit';
    else if (e.button !== 0) return;
    else if (e.altKey) this.mode = 'tip';
    else this.mode = this.on.grab(e.clientX, e.clientY) ? 'ball' : 'click';
    this.el.setPointerCapture(e.pointerId);
  };

  private readonly move = (e: PointerEvent): void => {
    const dx = this.lastX === undefined ? 0 : e.clientX - this.lastX;
    const dy = this.lastX === undefined ? 0 : e.clientY - this.lastY;
    this.lastX = e.clientX;
    this.lastY = e.clientY;
    if (!this.on.enabled()) return;
    this.travel += Math.abs(dx) + Math.abs(dy);
    if (this.mode === 'click' && this.travel > CLICK) this.mode = 'orbit';
    switch (this.mode) {
      case 'orbit':
        return this.on.orbit(dx, dy);
      case 'tip':
        return this.on.tip(dx, dy);
      case 'ball':
        return this.on.drag(e.clientX, e.clientY);
      case 'none':
        return this.on.hover(e.clientX, e.clientY);
    }
  };

  private readonly up = (e: PointerEvent): void => {
    const mode = this.mode;
    this.mode = 'none';
    if (mode === 'ball') this.on.drop(e.clientX, e.clientY);
    if (mode === 'click' && this.on.enabled()) this.on.pick(e.clientX, e.clientY);
  };

  private readonly cancel = (): void => {
    if (this.mode === 'ball' && this.lastX !== undefined) this.on.drop(this.lastX, this.lastY);
    this.mode = 'none';
    this.fine = false;
    for (const a of this.axes) a.clear();
  };

  private readonly wheel = (e: WheelEvent): void => {
    if (e.ctrlKey) e.preventDefault();
    if (!this.on.enabled()) return;
    if ((e.target as Element).closest?.('.scroll, select, input')) return;
    e.preventDefault();
    // Shift + wheel arrives as horizontal scrolling in some browsers.
    const raw = e.deltaY || e.deltaX;
    const unit = e.deltaMode === 1 ? 3 : e.deltaMode === 2 ? 1 : 100;
    const notches = Math.max(-3, Math.min(3, -raw / unit));
    if (e.ctrlKey) this.on.zoom(notches);
    else if (e.altKey) this.on.elevation(notches);
    else {
      const scale = e.shiftKey ? this.on.fineFactor() : 1;
      this.on.power((notches * POWER_PER_NOTCH) / scale, e.shiftKey);
    }
  };

  /** When the key really moved, even if a slow picture kept us from hearing of it. */
  private timeOf(e: Event): number {
    return Math.min(e.timeStamp / 1000, this.clock());
  }

  private readonly keydown = (e: KeyboardEvent): void => {
    if (e.key === 'Shift') this.fine = true;
    // Alt alone would move focus to the browser menu.
    if (e.key === 'Alt') e.preventDefault();
    // A Mac never tells when a key is let go while Command is down.
    if (e.key === 'Meta') for (const a of this.axes) a.clear();
    const t = e.target as HTMLElement;
    if (t.matches?.('input, select, textarea') && e.code !== 'Escape') return;
    if (e.code !== 'Escape' && (e.ctrlKey || e.metaKey || e.altKey || !this.on.enabled())) return;
    const axis = this.axes.find((a) => a.has(e.code));
    if (axis || e.code === 'Space') e.preventDefault();
    if (e.repeat) return;
    if (axis) {
      this.fine = e.shiftKey;
      if (this.on.lining()) axis.press(e.code, this.fine, this.timeOf(e));
    } else if (e.code === 'Space') this.on.shoot();
    else if (this.on.key(e.code)) e.preventDefault();
  };

  private readonly keyup = (e: KeyboardEvent): void => {
    const now = this.timeOf(e);
    const may = this.on.enabled() && this.on.lining();
    for (const a of this.axes) {
      if (!may) a.pause(now);
      a.release(e.code, this.fine, now);
    }
    if (e.key === 'Shift') this.fine = false;
    if (e.key === 'Alt') e.preventDefault();
  };
}
