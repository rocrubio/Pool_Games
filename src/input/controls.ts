export interface ControlHandlers {
  aim(pixels: number, fine: boolean): void;
  power(notches: number): void;
  elevation(notches: number): void;
  zoom(notches: number): void;
  tip(dx: number, dy: number): void;
  orbit(dx: number, dy: number): void;
  shoot(): void;
  /** Click on a ball or pocket to call it. Returns true if the click was used. */
  pick(x: number, y: number): boolean;
  /** Returns true if a ball under the pointer starts being dragged. */
  grab(x: number, y: number): boolean;
  drag(x: number, y: number): void;
  drop(x: number, y: number): void;
  hover(x: number, y: number): void;
  key(code: string): boolean;
  enabled(): boolean;
}

type Mode = 'none' | 'click' | 'tip' | 'orbit' | 'ball';

const EDGE = 3;
const EDGE_PIXELS_PER_SECOND = 350;

/** Turns raw mouse and keyboard events on the table view into game actions. */
export class Controls {
  private mode: Mode = 'none';
  private lastX: number | undefined;
  private lastY = 0;
  private travel = 0;
  private edge = 0;
  private fine = false;

  constructor(
    private readonly el: HTMLElement,
    private readonly on: ControlHandlers,
  ) {
    el.addEventListener('pointerdown', this.down);
    el.addEventListener('pointermove', this.move);
    el.addEventListener('pointerup', this.up);
    el.addEventListener('pointercancel', this.cancel);
    el.addEventListener('pointerleave', () => {
      this.lastX = undefined;
      this.edge = 0;
    });
    el.addEventListener('contextmenu', (e) => e.preventDefault());
    window.addEventListener('wheel', this.wheel, { passive: false });
    window.addEventListener('keydown', this.keydown);
    window.addEventListener('keyup', this.keyup);
    window.addEventListener('blur', this.cancel);
  }

  /** Keeps turning while the pointer rests against the screen edge. */
  update(dt: number): void {
    if (this.edge && this.mode === 'none' && this.on.enabled()) {
      this.on.aim(this.edge * EDGE_PIXELS_PER_SECOND * dt, this.fine);
    }
  }

  private readonly down = (e: PointerEvent): void => {
    if (!this.on.enabled()) return;
    const focus = document.activeElement as HTMLElement | null;
    focus?.blur();
    // A click that only leaves the chat must not shoot.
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
    this.fine = e.shiftKey;
    const dx = this.lastX === undefined ? 0 : e.clientX - this.lastX;
    const dy = this.lastX === undefined ? 0 : e.clientY - this.lastY;
    this.lastX = e.clientX;
    this.lastY = e.clientY;
    this.edge = e.clientX <= EDGE ? -1 : e.clientX >= window.innerWidth - 1 - EDGE ? 1 : 0;
    if (!this.on.enabled()) return;
    this.travel += Math.abs(dx) + Math.abs(dy);
    switch (this.mode) {
      case 'orbit':
        return this.on.orbit(dx, dy);
      case 'tip':
        return this.on.tip(dx, dy);
      case 'ball':
        return this.on.drag(e.clientX, e.clientY);
      case 'click':
        return;
      case 'none':
        this.on.hover(e.clientX, e.clientY);
        if (!e.altKey && dx) this.on.aim(dx, e.shiftKey);
    }
  };

  private readonly up = (e: PointerEvent): void => {
    const mode = this.mode;
    this.mode = 'none';
    if (mode === 'ball') this.on.drop(e.clientX, e.clientY);
    if (mode === 'click' && this.travel < 6 && this.on.enabled()) {
      if (!this.on.pick(e.clientX, e.clientY)) this.on.shoot();
    }
  };

  private readonly cancel = (): void => {
    if (this.mode === 'ball' && this.lastX !== undefined) this.on.drop(this.lastX, this.lastY);
    this.mode = 'none';
    this.edge = 0;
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
    else this.on.power(notches);
  };

  private readonly keydown = (e: KeyboardEvent): void => {
    if (e.key === 'Shift') this.fine = true;
    // Alt alone would move focus to the browser menu.
    if (e.key === 'Alt') e.preventDefault();
    const t = e.target as HTMLElement;
    if (t.matches?.('input, select, textarea') && e.code !== 'Escape') return;
    if (e.code !== 'Escape' && (e.ctrlKey || e.metaKey || e.altKey || !this.on.enabled())) return;
    if (e.repeat) {
      if (e.code === 'Space') e.preventDefault();
      return;
    }
    if (e.code === 'Space') {
      e.preventDefault();
      this.on.shoot();
    } else if (this.on.key(e.code)) e.preventDefault();
  };

  private readonly keyup = (e: KeyboardEvent): void => {
    if (e.key === 'Shift') this.fine = false;
    if (e.key === 'Alt') e.preventDefault();
  };
}
