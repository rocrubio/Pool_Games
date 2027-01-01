import { within } from '../render/room/plan';
import type { Station } from '../render/station';
import type { View } from '../render/view';
import { Walker, type Steering } from './walker';

/** Keys by their place on the keyboard, so that they sit the same on every layout. */
const KEYS: Record<string, 'ahead' | 'back' | 'left' | 'right'> = {
  KeyW: 'ahead',
  ArrowUp: 'ahead',
  KeyS: 'back',
  ArrowDown: 'back',
  KeyA: 'left',
  ArrowLeft: 'left',
  KeyD: 'right',
  ArrowRight: 'right',
};
/** Less than this many pixels between press and release is a click. */
const CLICK = 6;

export interface RoamHandlers {
  /** What dragging and keys do now: walk about, turn your own figure, or nothing. */
  mode(): 'walk' | 'turn' | undefined;
  use(place: Station): void;
  /** The pointer is over something, or over nothing; at these pixels. */
  over(place: Station | undefined, x: number, y: number): void;
  /** What E would use now. */
  near(place: Station | undefined): void;
  /** E picks something up instead, if there is something of ours to pick up. */
  take(): boolean;
  /** Sideways drift of somebody who has had a few, -1 to 1. */
  sway(): number;
}

/** Walking about the club with keys and mouse. */
export class Roam {
  readonly walker = new Walker();
  private readonly held = new Set<string>();
  private fast = false;
  private drag: { id: number; x: number; y: number; far: number } | undefined;
  /** What E would use now. */
  near: Station | undefined;

  constructor(
    private readonly el: HTMLElement,
    private readonly view: View,
    private readonly on: RoamHandlers,
  ) {
    view.walkAs(this.walker);
    window.addEventListener('keydown', this.keydown);
    window.addEventListener('keyup', this.keyup);
    window.addEventListener('blur', () => this.stop());
    el.addEventListener('pointerdown', this.down);
    el.addEventListener('pointermove', this.move);
    el.addEventListener('pointerup', this.up);
    el.addEventListener('pointercancel', () => (this.drag = undefined));
    el.addEventListener('pointerleave', () => this.on.over(undefined, 0, 0));
  }

  /** Lets go of everything, for example when a screen opens. */
  stop(): void {
    this.held.clear();
    this.fast = false;
    this.drag = undefined;
  }

  update(dt: number): void {
    const walking = this.on.mode() === 'walk';
    // At rest before the next screen and after it.
    this.walker.step(walking ? dt : 0, this.steering(walking), walking ? this.view.crowd : []);
    const near =
      walking && !this.view.rig.gliding ? (within(this.walker) ?? this.view.lookedAt()) : undefined;
    if (near !== this.near) this.on.near((this.near = near));
  }

  private steering(on: boolean): Steering {
    const has = (way: string): number =>
      on && [...this.held].some((k) => KEYS[k] === way) ? 1 : 0;
    const ahead = has('ahead') - has('back');
    const side = has('right') - has('left');
    // Only while walking, and through the same collisions as every step.
    return { ahead, side: side + (ahead || side ? this.on.sway() : 0), fast: this.fast };
  }

  private readonly keydown = (e: KeyboardEvent): void => {
    this.fast = e.shiftKey;
    if (this.on.mode() !== 'walk' || e.ctrlKey || e.metaKey || e.altKey) return;
    if ((e.target as HTMLElement).matches?.('input, select, textarea')) return;
    if (e.code in KEYS) {
      e.preventDefault();
      this.held.add(e.code);
    } else if (e.code === 'KeyE' && !e.repeat) {
      e.preventDefault();
      if (!this.on.take() && this.near) this.on.use(this.near);
    }
  };

  private readonly keyup = (e: KeyboardEvent): void => {
    this.fast = e.shiftKey;
    this.held.delete(e.code);
  };

  private readonly down = (e: PointerEvent): void => {
    if (!this.on.mode() || (e.button !== 0 && e.button !== 2)) return;
    this.drag = { id: e.pointerId, x: e.clientX, y: e.clientY, far: 0 };
    this.el.setPointerCapture(e.pointerId);
  };

  private readonly move = (e: PointerEvent): void => {
    const mode = this.on.mode();
    if (!mode) return;
    const { drag } = this;
    if (!drag) {
      if (mode === 'walk')
        this.on.over(this.view.placeAt(e.clientX, e.clientY), e.clientX, e.clientY);
      return;
    }
    if (e.pointerId !== drag.id) return;
    const [dx, dy] = [e.clientX - drag.x, e.clientY - drag.y];
    Object.assign(drag, {
      x: e.clientX,
      y: e.clientY,
      far: drag.far + Math.abs(dx) + Math.abs(dy),
    });
    if (drag.far < CLICK) return;
    if (mode === 'turn') return this.view.turnYou(dx);
    this.on.over(undefined, 0, 0);
    this.walker.look(dx, dy);
  };

  private readonly up = (e: PointerEvent): void => {
    const { drag } = this;
    this.drag = undefined;
    if (!drag || drag.far >= CLICK || e.button !== 0 || this.on.mode() !== 'walk') return;
    const place = this.view.placeAt(e.clientX, e.clientY);
    if (place) this.on.use(place);
  };
}
