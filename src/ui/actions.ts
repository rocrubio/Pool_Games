import type { Ask } from '../game/matchCore';
import type { MatchSession } from '../game/matchSession';
import type { PracticeSession } from '../game/practice';
import type { AimHelp } from '../game/settings';
import { colourName } from '../rules/snooker';
import type { RackKind } from '../rules/racks';
import type { RuleId } from '../rules/types';
import { ballIcon } from './ballIcon';
import { onText } from './badges';
import { field, h, keys, segmented } from './dom';
import { AIM_LEVELS, GAMES } from './matchSetup';

export interface TableActions {
  safety(): void;
  pushOut(): void;
  spotNearest(): void;
  claim(): void;
  ask(what: Ask): void;
  rules(rule?: RuleId): void;
  view(): void;
  hints(): void;
  undo(): void;
  redo(): void;
  toggleEdit(): void;
  resetRack(): void;
  rack(kind: RackKind): void;
  aimHelp(level: AimHelp): void;
  add(id: number): void;
}

/** What can be done at the table besides shooting: calls, practice tools and the More menu. */
export class ActionRow {
  readonly el = h('div', { class: 'actions' });
  /** Opens above the row. */
  readonly more = h('section', { class: 'more scroll', 'aria-label': 'More', hidden: true });
  readonly opener: HTMLButtonElement;
  private readonly call = h('span', { class: 'call', id: 'call' });
  private readonly ballOn = h('span', { class: 'ball-on', id: 'ball-on', hidden: true });
  private onKey = '';
  private readonly tray = h('div', { class: 'tray', 'aria-label': 'Balls off the table' });
  private readonly buttons: Record<
    'safety' | 'push' | 'spot' | 'claim' | 'undo' | 'redo' | 'edit' | 'rerack',
    HTMLButtonElement
  >;
  private trayKey = '';
  private moreKey = '';

  constructor(private readonly on: TableActions) {
    const button = (id: string, text: string, f: () => void): HTMLButtonElement =>
      h('button', { id, click: f }, text);
    this.buttons = {
      safety: h('button', { id: 'safety', click: on.safety }, keys('F'), 'Safety'),
      push: button('push-out', 'Push-out', on.pushOut),
      spot: button('spot', '', on.spotNearest),
      claim: button('claim', 'Claim the frame', on.claim),
      undo: button('undo', 'Undo', on.undo),
      redo: button('redo', 'Redo', on.redo),
      edit: button('edit', 'Move balls', on.toggleEdit),
      rerack: button('rerack', 'Reset rack', on.resetRack),
    };
    this.opener = h(
      'button',
      { class: 'opener', 'aria-expanded': 'false', click: () => this.toggle() },
      'More',
    );
    this.el.append(this.ballOn, this.call, ...Object.values(this.buttons), this.tray);
  }

  toggle(open = this.more.hidden): void {
    this.more.hidden = !open;
    this.opener.setAttribute('aria-expanded', String(open));
  }

  /** Names the one ball that has to be hit. `mine` is false while someone else shoots. */
  showBallOn(kind: 'pool' | 'snooker', id: number | undefined, mine: boolean): void {
    const key = `${kind} ${id} ${mine}`;
    if (key === this.onKey) return;
    this.onKey = key;
    this.ballOn.hidden = id === undefined;
    if (id === undefined) return;
    this.ballOn.classList.toggle('calm', !mine);
    this.ballOn.replaceChildren(
      ballIcon(kind, id),
      h('span', {}, 'Ball on: ', h('b', {}, `the ${kind === 'snooker' ? colourName(id) : id}`)),
    );
  }

  updateMatch(m: MatchSession, busy: boolean): void {
    const b = this.buttons;
    for (const k of ['undo', 'redo', 'edit', 'rerack'] as const) b[k].hidden = true;
    this.tray.hidden = true;
    const ready = !busy && m.canPlay;
    this.call.hidden = !ready || (!m.needsCall && !m.mayNominate);
    this.call.textContent = callText(m);
    b.safety.hidden = !ready || !m.needsCall;
    b.safety.setAttribute('aria-pressed', String(!!m.call.safety));
    b.push.hidden = !ready || !m.state.frame.pushOutAllowed;
    b.push.setAttribute('aria-pressed', String(!!m.call.pushOut));
    b.spot.hidden = !ready || m.spotOffer === undefined;
    b.spot.textContent = `Spot the ${m.spotOffer}`;
    b.claim.hidden = !ready || !m.canClaim;
    this.fillMore(m, busy);
  }

  updatePractice(s: PracticeSession, editing: boolean, busy: boolean, aimHelp: AimHelp): void {
    const b = this.buttons;
    for (const k of ['safety', 'push', 'spot', 'claim'] as const) b[k].hidden = true;
    for (const k of ['undo', 'redo', 'edit', 'rerack'] as const) b[k].hidden = false;
    this.call.hidden = true;
    b.undo.disabled = busy || !s.canUndo;
    b.redo.disabled = busy || !s.canRedo;
    b.edit.disabled = b.rerack.disabled = busy;
    b.edit.setAttribute('aria-pressed', String(editing));
    const out = editing ? s.balls.filter((q) => q.state !== 'on') : [];
    this.tray.hidden = !out.length;
    const kind = s.table.spec.kind;
    const key = kind + out.map((q) => q.id).join();
    if (key !== this.trayKey) {
      this.trayKey = key;
      this.tray.replaceChildren(
        ...out.map((q) =>
          h(
            'button',
            { click: () => this.on.add(q.id), 'aria-label': `Put ball ${q.id} back` },
            ballIcon(kind, q.id),
          ),
        ),
      );
    }
    this.fill(`practice ${s.rack} ${aimHelp} ${busy}`, () => [
      field(
        'Table',
        segmented('Table', GAMES, s.rack, (k) => this.on.rack(k)),
      ),
      field('Aim help', segmented('Aim help', AIM_LEVELS, aimHelp, this.on.aimHelp)),
      this.common(),
    ]);
  }

  private fillMore(m: MatchSession, busy: boolean): void {
    const { frame, winner } = m.state;
    const still = busy || winner !== undefined || m.paused || !!m.vote || m.myTeam < 0;
    const verdict = m.verdict;
    const state = {
      last: verdict?.message,
      plays: m.myTeam >= 0,
      frame: !still && m.canConcedeFrame,
      rerack: !still && frame.phase !== 'over',
      concede: !still && !frame.gone?.includes(m.myTeam),
    };
    const ask = (text: string, what: Ask, may: boolean): HTMLElement =>
      h('button', { click: () => this.on.ask(what), disabled: !may }, text);
    this.fill(JSON.stringify(state), () => [
      ...(verdict
        ? [
            h(
              'p',
              { id: 'last' },
              verdict.message,
              ' ',
              h('button', { class: 'link', click: () => this.on.rules(verdict.rule) }, 'Why?'),
            ),
          ]
        : []),
      this.common(),
      ...(state.plays
        ? [
            h(
              'div',
              { class: 'row' },
              ask('Re-rack', 'rerack', state.rerack),
              ...(state.frame ? [ask('Concede the frame', 'concede-frame', true)] : []),
              ask('Concede', 'concede', state.concede),
            ),
          ]
        : []),
    ]);
  }

  private common(): HTMLElement {
    return h(
      'div',
      { class: 'row' },
      h('button', { click: this.on.view }, 'Change view'),
      h('button', { click: () => this.on.rules() }, 'Rules'),
      h('button', { click: this.on.hints }, 'Show or hide keys'),
    );
  }

  private fill(key: string, content: () => HTMLElement[]): void {
    if (key === this.moreKey) return;
    this.moreKey = key;
    this.more.replaceChildren(...content());
  }
}

function callText(m: MatchSession): string {
  const { ball, pocket, safety } = m.call;
  const k = m.state.frame.snooker;
  if (k?.on === 'colour') {
    return ball === undefined ? 'Aim at a colour or click it' : 'Click another colour to change';
  }
  if (k) {
    return ball === undefined
      ? `Free ball: aim at any ball or click it, or play ${onText(k.on)}`
      : `Free ball: the ${colourName(ball)}`;
  }
  if (safety) return 'Safety called';
  if (ball === undefined) return 'Call: click a ball';
  return `Call: the ${ball}${pocket === undefined ? ', click a pocket' : ` in the ${pocketName(pocket)}`}`;
}

/** Seen from above with the breaking end on the left. */
const pocketName = (id: number): string =>
  ['top left', 'top side', 'top right', 'bottom right', 'bottom side', 'bottom left'][id]! +
  ' pocket';
