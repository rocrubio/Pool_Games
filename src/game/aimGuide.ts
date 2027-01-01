import { aimRay } from '../physics/predict';
import type { Table } from '../physics/table';
import type { Ball, Shot } from '../physics/types';
import { ballColour } from '../render/textures';
import type { View } from '../render/view';
import { Predictor } from './predictor';
import type { AimHelp } from './settings';

export interface Aiming {
  table: Table;
  balls: Ball[];
  shot: Shot;
  level: AimHelp;
  /** Ball and pocket that are called or named. */
  called: { ball?: number | undefined; pocket?: number | undefined };
}

/** The only ball that may be hit first. */
export interface BallOn {
  id: number;
  table: Table;
  balls: readonly Ball[];
  /** It is not our shot. */
  calm: boolean;
  still: boolean;
}

/** Lines, marks and lit pockets that help with the aim. */
export class AimGuide {
  private pots: number[] = [];
  private pocket: number | undefined;
  private now: Aiming | undefined;
  private on: number | undefined;
  private readonly predictor: Predictor;

  constructor(private readonly view: View) {
    this.predictor = new Predictor((paths) => {
      const { now } = this;
      if (!now || now.level < 4) return;
      const { kind } = now.table.spec;
      this.view.lines.showPaths(paths, (id) =>
        id === 0 ? '#fff6df' : id === 8 && kind === 'pool' ? '#8d8d8d' : ballColour(kind, id),
      );
      this.pots =
        now.level === 5 ? paths.flatMap((p) => (p.pocket === undefined ? [] : [p.pocket])) : [];
      this.highlight();
    });
  }

  /** Marks the ball that has to be hit, at every level of help. Call it before `show`. */
  markOn(o: BallOn | undefined): void {
    this.on = o?.id;
    const b = o?.balls.find((q) => q.id === o.id && q.state === 'on');
    this.view.lines.showOn(
      o && b ? { x: b.x, y: b.y, calm: o.calm, still: o.still } : undefined,
      o?.table.spec.ballRadius ?? 0,
    );
  }

  show(a: Aiming): void {
    this.now = a;
    const { lines } = this.view;
    const { table, balls, shot, level, called } = a;
    const R = table.spec.ballRadius;
    lines.mark(
      // One ring is enough when there is only one ball to choose.
      balls.find((b) => b.id === called.ball && b.id !== this.on && b.state === 'on'),
      R,
    );
    this.pocket = called.pocket;
    const predicted = level >= 4 && shot.power > 0;
    const ray = level > 1 && !predicted ? aimRay(table, balls, shot.angle) : undefined;
    lines.showRay(ray, level >= 3, R);
    if (predicted) {
      const mode = level === 4 ? 'near' : 'full';
      this.predictor.request({ table: table.spec.kind, balls, shot, mode });
    } else this.forget();
    this.highlight();
  }

  /** Nothing to aim at: other people's turns, moving balls, menus. */
  clear(pocket?: number): void {
    this.now = undefined;
    this.pocket = pocket;
    this.forget();
    this.view.lines.clear();
    this.highlight();
  }

  private forget(): void {
    this.predictor.cancel();
    this.pots = [];
    this.view.lines.showPaths([], () => '');
  }

  private highlight(): void {
    this.view.table.highlight(this.pocket === undefined ? this.pots : [...this.pots, this.pocket]);
  }
}
