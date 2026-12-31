import { CHAT_LENGTH, REACTIONS } from '../net/protocol';
import { h } from './dom';

const FRESH = 10_000;
const KEEP = 100;

/** Room chat. During a match it folds away and only shows new lines. */
export class ChatBox {
  readonly el: HTMLElement;
  private readonly log = h('div', { class: 'log scroll', role: 'log', 'aria-label': 'Chat' });
  private readonly input = h('input', {
    type: 'text',
    maxlength: CHAT_LENGTH,
    placeholder: 'Message',
    'aria-label': 'Message',
  });
  private readonly form: HTMLFormElement;
  private readonly opener: HTMLButtonElement;
  private pinned = false;

  constructor(on: { say(text: string): void; react(n: number): void }) {
    this.form = h(
      'form',
      {},
      h(
        'div',
        { class: 'reactions' },
        ...REACTIONS.map((e, n) =>
          h('button', { type: 'button', click: () => on.react(n), 'aria-label': `React ${e}` }, e),
        ),
      ),
      this.input,
    );
    this.form.addEventListener('submit', (e) => {
      e.preventDefault();
      const text = this.input.value.trim();
      if (text) on.say(text);
      this.input.value = '';
      if (!this.pinned) this.fold();
    });
    this.input.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      this.fold();
    });
    this.opener = h('button', { class: 'opener', click: () => this.open() }, 'Chat');
    this.el = h('section', { class: 'chat', hidden: true }, this.log, this.form, this.opener);
    window.addEventListener('keydown', (e) => {
      const t = e.target as HTMLElement;
      if (e.key !== 'Enter' || this.el.hidden || t.closest?.('button, input, select, a')) return;
      e.preventDefault();
      this.open();
    });
    this.fold();
  }

  /** `pinned` keeps it open, as in the lobby. */
  show(on: boolean, pinned = false): void {
    if (!on) {
      this.el.hidden = true;
      this.log.replaceChildren();
      return;
    }
    if (!this.el.hidden && pinned === this.pinned) return;
    this.el.hidden = false;
    this.pinned = pinned;
    this.el.classList.toggle('pinned', pinned);
    if (pinned) this.unfold();
    else this.fold();
  }

  add(name: string, text: string, big = false): void {
    const line = h('p', { class: big ? 'line big' : 'line' }, h('b', {}, name), ' ', text);
    this.log.append(line);
    while (this.log.childElementCount > KEEP) this.log.firstElementChild!.remove();
    this.log.scrollTop = this.log.scrollHeight;
    window.setTimeout(() => line.classList.add('old'), FRESH);
  }

  react(name: string, n: number): void {
    const emoji = REACTIONS[n];
    if (emoji) this.add(name, emoji, true);
  }

  private open(): void {
    this.unfold();
    this.input.focus();
  }
  private unfold(): void {
    this.el.classList.remove('folded');
    this.form.hidden = false;
    this.opener.hidden = true;
    this.log.scrollTop = this.log.scrollHeight;
  }
  private fold(): void {
    this.input.blur();
    if (this.pinned) return;
    this.el.classList.add('folded');
    this.form.hidden = true;
    this.opener.hidden = false;
  }
}
