import type { View } from '../render/view';
import type { MatchSession } from './matchSession';
import type { PracticeSession } from './practice';

export interface PointerPort {
  match(): MatchSession | undefined;
  practice: PracticeSession;
  /** The balls are at rest, so things can be moved and called. */
  resting(): boolean;
  /** Any ball can be moved, as in practice. */
  editing(): boolean;
  /** Runs a change that is only allowed while lining up. */
  edit(f: () => void): void;
  placed(): void;
}

/** What the pointer does to balls and pockets: calling them and moving them. */
export class TablePointer {
  /** The ball in the hand, where it is shown now. */
  held: { id: number; x: number; y: number } | undefined;

  constructor(
    private readonly canvas: HTMLElement,
    private readonly view: View,
    private readonly port: PointerPort,
  ) {}

  private get session(): MatchSession | PracticeSession {
    return this.port.match() ?? this.port.practice;
  }

  /** Calls and nominations: a click on a ball or pocket. */
  pick(x: number, y: number): boolean {
    const m = this.port.match();
    if (!m?.mayNominate || !this.port.resting()) return false;
    const id = this.view.ballAt(x, y);
    const pocket = id === undefined ? this.view.pocketAt(x, y) : undefined;
    let used = false;
    this.port.edit(() => {
      if (id !== undefined) used = m.callBall(id);
      else if (pocket !== undefined) used = m.callPocket(pocket);
    });
    return used;
  }

  hover(x: number, y: number): void {
    let cursor = this.grabbable(x, y) === undefined ? '' : 'grab';
    const m = this.port.match();
    if (!cursor && m?.mayNominate && this.port.resting()) {
      const id = this.view.ballAt(x, y);
      const hit =
        id === undefined ? m.needsCall && this.view.pocketAt(x, y) !== undefined : m.callable(id);
      if (hit) cursor = 'pointer';
    }
    this.canvas.style.cursor = cursor;
  }

  grab(x: number, y: number): boolean {
    const id = this.grabbable(x, y);
    if (id === undefined) return false;
    const b = this.session.ball(id)!;
    this.held = { id, x: b.x, y: b.y };
    this.canvas.style.cursor = 'grabbing';
    return true;
  }

  drag(x: number, y: number): void {
    const d = this.held;
    const p = this.view.pointOnTable(x, y);
    if (!d || !p) return;
    const removing = !this.onTable(p) && this.port.editing() && d.id !== 0;
    if (removing || this.session.canMove(d.id, p.x, p.y)) {
      this.view.balls.place(d.id, (d.x = p.x), (d.y = p.y));
    }
  }

  drop(x: number, y: number): void {
    const d = this.held;
    this.held = undefined;
    this.canvas.style.cursor = '';
    if (!d) return;
    this.port.edit(() => {
      const p = this.view.pointOnTable(x, y);
      if (this.port.editing() && d.id !== 0 && (!p || !this.onTable(p))) {
        this.port.practice.remove(d.id);
        return;
      }
      const b = this.session.ball(d.id);
      if (!b || (b.x === d.x && b.y === d.y)) return;
      this.session.move(d.id, d.x, d.y);
      this.port.placed();
    });
  }

  private grabbable(x: number, y: number): number | undefined {
    if (!this.port.resting()) return undefined;
    const m = this.port.match();
    if (m && !m.inHand) return undefined;
    const id = this.view.ballAt(x, y);
    return id === 0 || this.port.editing() ? id : undefined;
  }

  private onTable(p: { x: number; y: number }): boolean {
    const { halfL, halfW } = this.session.table;
    return Math.abs(p.x) <= halfL && Math.abs(p.y) <= halfW;
  }
}
