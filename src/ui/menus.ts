import {
  type AimHelp,
  CLOTHS,
  CUES,
  LIMITS,
  type Cloth,
  type CueStyle,
  type Quality,
  type Settings,
} from '../game/settings';
import type { RuleId } from '../rules/types';
import { h, select } from './dom';
import { matchSetup, type SetupChoice } from './matchSetup';
import type { RulesTab } from './rulesContent';
import { rulesPanel } from './rulesPanel';

const KEYS: [string, string][] = [
  ['Move the mouse', 'Aim'],
  ['Hold Shift', 'Fine aim, for precise shots'],
  ['Mouse wheel', 'Power, up is harder'],
  ['Space or left click', 'Shoot'],
  ['Drag the dot, or Alt + drag', 'Where the tip hits the cue ball (spin)'],
  ['Alt + wheel', 'Raise the cue, for jump and massé shots'],
  ['C', 'Chalk the tip'],
  ['R', 'Reset spin and elevation'],
  ['Right-drag', 'Look around'],
  ['Ctrl + wheel', 'Zoom'],
  ['V', 'Change view: aim, top, free'],
  ['Drag the cue ball', 'Move it, when you have it in hand'],
  ['Click a ball, then a pocket', 'Call your shot in 8-ball'],
  ['Click a ball', 'Name your colour or free ball in snooker'],
  ['S', 'Call a safety in 8-ball'],
  ['Enter', 'Chat, in an online room. Esc closes it'],
  ['Esc', 'Menu and settings'],
];

const cap = (s: string): string => s[0]!.toUpperCase() + s.slice(1);

export interface MenuActions {
  practice(): void;
  online(): HTMLElement;
  lobby(): HTMLElement;
  /** Set while in a room: what leaving means. */
  leaveText(): string | undefined;
  match(c: SetupChoice): void;
  /** Fills the other seats with computer players, or with people. */
  opponents(computer: boolean): void;
  close(): void;
  leave(): void;
  change(s: Partial<Settings>): void;
  stats(): HTMLElement;
}

export type Screen =
  'main' | 'online' | 'lobby' | 'settings' | 'keys' | 'setup' | 'rules' | 'stats' | undefined;

export class Menus {
  readonly el = h('div', { class: 'cover', hidden: true });
  screen: Screen;
  private back: Screen;
  private page: { tab: RulesTab; rule: RuleId | undefined } = { tab: 'basics', rule: undefined };

  constructor(
    private readonly settings: () => Settings,
    private readonly setup: () => SetupChoice,
    private readonly on: MenuActions,
  ) {}

  show(screen: Screen, back?: Screen): void {
    this.screen = screen;
    this.back = back;
    this.el.hidden = !screen;
    if (screen) {
      const panel = {
        main: this.main,
        settings: this.options,
        keys: this.keys,
        setup: this.newMatch,
        rules: this.rules,
        online: () => this.on.online(),
        lobby: () => this.on.lobby(),
        stats: () => this.on.stats(),
      }[screen]();
      this.el.replaceChildren(panel);
      panel.querySelector('button')?.focus({ preventScroll: true });
    }
  }

  showRules(tab: RulesTab, rule?: RuleId, back?: Screen): void {
    this.page = { tab, rule };
    this.show('rules', back);
  }

  /** Whether a screen was opened from this one, like the rules from the lobby. */
  inside(screen: Screen): boolean {
    return !!this.screen && this.back === screen;
  }

  /** Draws a screen again if it is the one shown, keeping the focus where it was. */
  redraw(screen: Screen): void {
    if (this.screen !== screen) return;
    const items = (): HTMLElement[] => [
      ...this.el.querySelectorAll<HTMLElement>('button, select, input'),
    ];
    const focus = document.activeElement as HTMLElement | null;
    const at = focus ? items().indexOf(focus) : -1;
    this.show(screen, this.back);
    (at >= 0 ? items()[at] : focus)?.focus({ preventScroll: true });
  }

  /** Esc or a Back button. */
  dismiss(): void {
    if (this.back) this.show(this.back);
    else if (this.screen !== 'main' && this.screen !== 'lobby') this.on.close();
  }

  private readonly main = (): HTMLElement =>
    h(
      'section',
      { class: 'panel menu', 'aria-label': 'Main menu' },
      h('h1', {}, 'Last Frame'),
      h('p', { class: 'note' }, 'Pool and snooker, late at night.'),
      h('button', { class: 'primary', click: () => this.newGame(true) }, 'Play the computer'),
      h('button', { click: () => this.show('online', 'main') }, 'Play with friends online'),
      h('button', { click: () => this.newGame(false) }, 'Match on this screen'),
      h('button', { click: () => this.on.practice() }, 'Practice'),
      h('button', { click: () => this.showRules('basics', undefined, 'main') }, 'Rules'),
      h('button', { click: () => this.show('stats', 'main') }, 'Statistics'),
      h('button', { click: () => this.show('settings', 'main') }, 'Settings'),
      h('button', { click: () => this.show('keys', 'main') }, 'Controls'),
    );

  private newGame(computer: boolean): void {
    this.on.opponents(computer);
    this.show('setup', 'main');
  }

  private readonly rules = (): HTMLElement =>
    rulesPanel(this.page.tab, this.page.rule, () => this.dismiss());

  private readonly newMatch = (): HTMLElement =>
    matchSetup(this.setup(), this.settings().aimHelp, {
      start: (c) => this.on.match(c),
      aimHelp: (aimHelp: AimHelp) => this.on.change({ aimHelp }),
      back: () => this.dismiss(),
    });

  private readonly keys = (): HTMLElement =>
    h(
      'section',
      { class: 'panel menu keys scroll', 'aria-label': 'Controls' },
      h('h2', {}, 'Controls'),
      h('dl', {}, ...KEYS.flatMap(([k, v]) => [h('dt', {}, k), h('dd', {}, v)])),
      h('button', { click: () => this.dismiss() }, 'Back'),
    );

  private readonly options = (): HTMLElement => {
    const s = this.settings();
    const slider = (
      label: string,
      key: 'sensitivity' | 'fineFactor' | 'music' | 'effects',
      step: number,
      show: (v: number) => string,
    ) => {
      const out = h('output', {}, show(s[key]));
      const [min, max] = LIMITS[key];
      const input = h('input', { type: 'range', min, max, step, value: s[key] });
      input.addEventListener('input', () => {
        out.textContent = show(input.valueAsNumber);
        this.on.change({ [key]: input.valueAsNumber });
      });
      return h('label', { class: 'field' }, h('span', {}, label), input, out);
    };
    const check = (
      label: string,
      key: 'reducedMotion' | 'ballLabels' | 'musicMuted' | 'effectsMuted',
    ) => {
      const box = h('input', { type: 'checkbox', checked: s[key] });
      box.addEventListener('change', () => this.on.change({ [key]: box.checked }));
      return h('label', { class: 'field' }, h('span', {}, label), box);
    };
    const percent = (v: number) => `${Math.round(v * 100)}%`;
    const names = <T extends string>(o: Record<T, unknown>) =>
      (Object.keys(o) as T[]).map((k) => [k, cap(k)] as const);
    const inGame = !this.back;
    return h(
      'section',
      { class: 'panel menu options scroll', 'aria-label': 'Settings' },
      h('h2', {}, 'Settings'),
      slider('Aim speed', 'sensitivity', 0.01, (v) => `${v.toFixed(2)}°`),
      slider('Shift slows by', 'fineFactor', 1, (v) => `${v}×`),
      select<Quality>(
        'Graphics',
        [
          ['low', 'Low'],
          ['medium', 'Medium'],
          ['high', 'High'],
        ],
        s.quality,
        (quality) => this.on.change({ quality }),
      ),
      select<Cloth>('Cloth', names(CLOTHS), s.cloth, (cloth) => this.on.change({ cloth })),
      select<CueStyle>('Cue', names(CUES), s.cue, (cue) => this.on.change({ cue })),
      check('Less camera movement', 'reducedMotion'),
      check('Numbers on snooker balls', 'ballLabels'),
      slider('Music', 'music', 0.05, percent),
      check('Mute music', 'musicMuted'),
      slider('Sound effects', 'effects', 0.05, percent),
      check('Mute effects', 'effectsMuted'),
      h('button', { class: 'primary', click: () => this.dismiss() }, inGame ? 'Resume' : 'Back'),
      ...(inGame ? [this.leaveButton()] : []),
    );
  };

  private leaveButton(): HTMLElement {
    const text = this.on.leaveText();
    const b = h('button', {}, text ? 'Leave the room' : 'Main menu');
    let sure = !text;
    b.addEventListener('click', () => {
      if (sure) return this.on.leave();
      sure = true;
      b.textContent = text!;
    });
    return b;
  }
}
