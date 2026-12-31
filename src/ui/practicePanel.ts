import type { AimHelp } from '../game/settings';
import type { PracticeSession } from '../game/practice';
import type { RackKind } from '../rules/racks';
import { ballColour } from '../render/textures';
import { h, select } from './dom';

export const AIM_LEVELS = [
  [1, 'None'],
  [2, 'Line'],
  [3, 'Directions'],
  [4, 'Near path'],
  [5, 'Full path'],
] as const satisfies readonly (readonly [AimHelp, string])[];

const RACKS = [
  ['8-ball', '8-ball'],
  ['9-ball', '9-ball'],
  ['cutthroat', 'Cutthroat'],
  ['snooker', 'Snooker'],
] as const satisfies readonly (readonly [RackKind, string])[];

export interface PracticeActions {
  rack(kind: RackKind): void;
  aimHelp(level: AimHelp): void;
  undo(): void;
  redo(): void;
  toggleEdit(): void;
  add(id: number): void;
}

export class PracticePanel {
  readonly el: HTMLElement;
  private rack: RackKind;
  private readonly undo: HTMLButtonElement;
  private readonly redo: HTMLButtonElement;
  private readonly edit: HTMLButtonElement;
  private readonly reset: HTMLButtonElement;
  private readonly help = h('p', { class: 'note' });
  private readonly tray = h('div', { class: 'tray', 'aria-label': 'Balls off the table' });

  constructor(rack: RackKind, aimHelp: AimHelp, on: PracticeActions) {
    this.rack = rack;
    this.undo = h('button', { click: on.undo, id: 'undo' }, 'Undo');
    this.redo = h('button', { click: on.redo, id: 'redo' }, 'Redo');
    this.edit = h('button', { click: on.toggleEdit, id: 'edit' }, 'Move balls');
    this.reset = h('button', { click: () => on.rack(this.rack), id: 'rerack' }, 'Reset rack');
    this.el = h(
      'section',
      { class: 'panel practice', 'aria-label': 'Practice' },
      h('h2', {}, 'Practice'),
      select('Table', RACKS, rack, (k) => {
        this.rack = k;
        on.rack(k);
      }),
      select('Aim help', AIM_LEVELS, aimHelp, on.aimHelp),
      h('div', { class: 'row' }, this.undo, this.redo),
      h('div', { class: 'row' }, this.edit, this.reset),
      this.help,
      this.tray,
    );
  }

  update(s: PracticeSession, editing: boolean, busy: boolean, add: (id: number) => void): void {
    this.undo.disabled = busy || !s.canUndo;
    this.redo.disabled = busy || !s.canRedo;
    this.edit.disabled = this.reset.disabled = busy;
    this.edit.setAttribute('aria-pressed', String(editing));
    this.help.textContent = editing
      ? 'Drag any ball. Drop it off the table to remove it. Click a ball below to put it back.'
      : 'Drag the cue ball to move it.';
    const out = s.balls.filter((b) => b.state !== 'on');
    this.tray.hidden = !editing || out.length === 0;
    this.tray.replaceChildren(
      ...out.map((b) => {
        const kind = s.table.spec.kind;
        const label = kind === 'pool' ? String(b.id) : '';
        const btn = h(
          'button',
          { click: () => add(b.id), 'aria-label': `Put ball ${b.id} back` },
          label,
        );
        btn.style.background = ballColour(kind, b.id);
        return btn;
      }),
    );
  }
}
