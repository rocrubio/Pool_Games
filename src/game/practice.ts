import { canPlace, nearestPlace } from '../physics/geometry';
import { playShot, type ShotOutcome } from '../physics/shot';
import { wearChalk } from '../physics/strike';
import { getTable, type Table } from '../physics/table';
import { makeBall, type Ball, type Shot } from '../physics/types';
import { rackBalls, tableFor, type RackKind } from '../rules/racks';

interface Snapshot {
  balls: Ball[];
  chalk: number;
}

/** Solo practice: free ball placement and undo, no enforced rules. */
export class PracticeSession {
  rack: RackKind = '8-ball';
  balls: Ball[] = [];
  chalk = 1;
  private past: Snapshot[] = [];
  private future: Snapshot[] = [];

  constructor(rack: RackKind, seed: number) {
    this.reset(rack, seed);
  }

  get table(): Table {
    return getTable(tableFor(this.rack));
  }
  get canUndo(): boolean {
    return this.past.length > 0;
  }
  get canRedo(): boolean {
    return this.future.length > 0;
  }

  reset(rack: RackKind, seed: number): void {
    this.rack = rack;
    this.balls = rackBalls(rack, seed);
    this.chalk = 1;
    this.past = [];
    this.future = [];
  }

  ball(id: number): Ball | undefined {
    return this.balls.find((b) => b.id === id && b.state === 'on');
  }

  shoot(shot: Shot, seed: number): ShotOutcome {
    const outcome = playShot(this.table, this.balls, { shot, chalk: this.chalk, seed });
    this.remember();
    this.balls = outcome.balls.map((b) => ({ ...b }));
    this.chalk = wearChalk(this.chalk, shot);
    if (!this.ball(0)) this.restore(0, -this.table.spec.length / 4, 0);
    return outcome;
  }

  applyChalk(): void {
    this.chalk = 1;
  }

  canMove(id: number, x: number, y: number): boolean {
    return canPlace(this.table, this.balls, id, x, y);
  }

  move(id: number, x: number, y: number): boolean {
    if (!this.ball(id) || !this.canMove(id, x, y)) return false;
    this.remember();
    this.balls = this.balls.map((b) => (b.id === id ? makeBall(id, x, y) : b));
    return true;
  }

  /** Takes an object ball off the table. The cue ball always stays. */
  remove(id: number): boolean {
    if (id === 0 || !this.ball(id)) return false;
    this.remember();
    this.balls = this.balls.map((b) => (b.id === id ? { ...b, state: 'off' } : b));
    return true;
  }

  /** Brings a ball back, as close as possible to the given point. */
  add(id: number, x: number, y: number): boolean {
    if (this.ball(id) || !this.balls.some((b) => b.id === id)) return false;
    if (!nearestPlace(this.table, this.balls, id, x, y)) return false;
    this.remember();
    return this.restore(id, x, y);
  }

  undo(): boolean {
    return this.travel(this.past, this.future);
  }
  redo(): boolean {
    return this.travel(this.future, this.past);
  }

  private restore(id: number, x: number, y: number): boolean {
    const p = nearestPlace(this.table, this.balls, id, x, y);
    if (!p) return false;
    this.balls = this.balls.map((b) => (b.id === id ? makeBall(id, p.x, p.y) : b));
    return true;
  }

  private snapshot(): Snapshot {
    return { balls: this.balls.map((b) => ({ ...b })), chalk: this.chalk };
  }

  private remember(): void {
    this.past.push(this.snapshot());
    if (this.past.length > 200) this.past.shift();
    this.future = [];
  }

  private travel(from: Snapshot[], to: Snapshot[]): boolean {
    const s = from.pop();
    if (!s) return false;
    to.push(this.snapshot());
    this.balls = s.balls;
    this.chalk = s.chalk;
    return true;
  }
}
