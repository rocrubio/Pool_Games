import type { RuleId } from '../rules/types';
import { h } from './dom';
import type { RulesTab } from './rulesContent';

export type Screen =
  | 'hub'
  | 'pick'
  | 'online'
  | 'lobby'
  | 'jukebox'
  | 'stats'
  | 'cue'
  | 'bar'
  | 'you'
  | 'notice'
  | 'settings'
  | 'help'
  | 'rules'
  | 'pause';

/** Shows one screen at a time over the room, and knows where Esc leads. */
export class Screens {
  readonly el = h('div', { class: 'cover', hidden: true });
  /** Undefined while playing. */
  screen: Screen | undefined;
  /** What the rules open at. */
  page: { tab: RulesTab; rule: RuleId | undefined } = { tab: 'basics', rule: undefined };
  private back: Screen | undefined;
  /** Where each screen was last opened from, so that stepping back can go on stepping back. */
  private readonly from = new Map<Screen, Screen | undefined>();

  constructor(
    private readonly make: Record<Screen, () => HTMLElement>,
    private readonly shown: (screen: Screen | undefined) => void,
    private readonly keepsOpen: (screen: Screen) => boolean,
  ) {}

  show(screen: Screen | undefined, back?: Screen): void {
    const arrives = screen !== this.screen;
    this.screen = screen;
    this.back = back;
    if (screen) this.from.set(screen, back);
    this.el.hidden = !screen;
    // The camera leaves first, so that the screen appears where it belongs.
    if (arrives) this.shown(screen);
    if (!screen) return this.el.replaceChildren();
    this.el.dataset.screen = screen;
    const panel = this.make[screen]();
    if (arrives) panel.classList.add('arrives');
    this.el.replaceChildren(panel);
    if (screen !== 'hub') {
      const first = ['[data-focus]', '.card[aria-checked=true]', 'button, input'];
      const at = first.map((s) => panel.querySelector<HTMLElement>(s)).find((el) => el);
      at?.focus({ preventScroll: true });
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
    const scroll = this.el.querySelector('.scroll')?.scrollTop ?? 0;
    this.show(screen, this.back);
    this.el.querySelector('.scroll')?.scrollTo(0, scroll);
    (at >= 0 ? items()[at] : focus)?.focus({ preventScroll: true });
  }

  /** Esc or a button that leads back. */
  dismiss(): void {
    if (this.back) this.show(this.back, this.from.get(this.back));
    else if (this.screen && !this.keepsOpen(this.screen)) this.show(undefined);
  }
}
