import type { Station } from '../render/station';
import { h } from './dom';

/** What some places say about themselves. */
export interface HubText {
  record: string;
  book: string;
  cue: string;
}

export interface HubActions {
  go(place: Station): void;
  /** Picks up the glass that is offered. */
  take(): void;
  hint(place: Station | undefined): void;
}

type Place = Exclude<Station, 'hub'>;

interface Label {
  name: string;
  /** Said under the name in the tag. */
  sub: string | ((t: HubText) => string);
  /** What E does when you stand there. */
  use: string;
}

/** What each place in the club is called. A new place needs a line here. */
const LABELS: Record<Place, Label> = {
  '8-ball': { name: '8-ball', sub: 'Solids or stripes', use: 'Play 8-ball' },
  '9-ball': { name: '9-ball', sub: 'The purple table: also cutthroat', use: 'Play 9-ball' },
  cutthroat: { name: 'Cutthroat', sub: 'The purple table: also 9-ball', use: 'Play cutthroat' },
  snooker: { name: 'Snooker', sub: 'The long game', use: 'Play snooker' },
  darts: { name: 'Darts', sub: '501, cricket and more', use: 'Play darts' },
  foosball: { name: 'Foosball', sub: 'Futbolín, one or two a side', use: 'Play foosball' },
  online: { name: 'The phone', sub: 'Play online with friends', use: 'Call your friends' },
  jukebox: { name: 'Jukebox', sub: (t) => t.record, use: 'Choose a record' },
  stats: { name: 'House book', sub: (t) => t.book, use: 'Read the house book' },
  cue: { name: 'Your cue', sub: (t) => t.cue, use: 'Choose your cue' },
  bar: { name: 'The bar', sub: 'Have a drink', use: 'Order a drink' },
  you: { name: 'You', sub: 'Look in the mirror', use: 'Look in the mirror' },
  notice: { name: 'Notice board', sub: 'Settings and how to play', use: 'Read the notices' },
};

const WELCOMED = 'last-frame.welcomed';

function welcomed(): boolean {
  try {
    return !!localStorage.getItem(WELCOMED);
  } catch {
    return false;
  }
}

/** What lies over the club while you walk: what E would do, and the tag at the pointer. */
export class Hub {
  readonly tag = h('div', { class: 'place-tag', hidden: true });
  private lit: Station | undefined;
  private text: HubText = { record: '', book: '', cue: '' };
  private readonly prompt = h('button', { class: 'use', hidden: true });
  private nearby: Place | undefined;
  private nearbyUse: string | undefined;
  /** The name of a glass of ours that stands within reach. */
  private drink: string | undefined;
  private readonly line = h('p', { class: 'say', role: 'status' });
  private quiet = 0;
  /** Said on the very first visit, until something has been used. */
  private welcome: HTMLElement | undefined = welcomed()
    ? undefined
    : h(
        'p',
        { class: 'welcome' },
        'Walk with W A S D, drag to look about, and press E or click to use what you see.',
      );

  constructor(private readonly on: HubActions) {
    this.prompt.addEventListener('click', () => {
      if (this.drink) this.on.take();
      else if (this.nearby) this.on.go(this.nearby);
    });
  }

  draw(text: HubText): HTMLElement {
    this.text = text;
    this.lit = undefined;
    this.tag.hidden = true;
    this.drink = undefined;
    this.near(undefined);
    return h(
      'section',
      { class: 'hub', 'aria-label': 'The club' },
      ...(this.welcome ? [this.welcome] : []),
      this.line,
      this.prompt,
    );
  }

  /** Something in the club has been used: the first line is not needed again. */
  used(): void {
    if (!this.welcome) return;
    this.welcome.remove();
    this.welcome = undefined;
    try {
      localStorage.setItem(WELCOMED, '1');
    } catch {
      // Storage can be full or blocked; the line only comes again.
    }
  }

  /** The pointer moved over the room itself. */
  over(place: Station | undefined, x: number, y: number): void {
    const known = place && place !== 'hub' ? place : undefined;
    this.light(known ?? this.nearby);
    this.tag.hidden = !known;
    if (!known) return;
    const { name, sub } = LABELS[known];
    this.tag.replaceChildren(
      h('b', {}, name),
      h('small', {}, typeof sub === 'string' ? sub : sub(this.text)),
    );
    this.tag.style.left = `${Math.min(x, window.innerWidth - 220)}px`;
    this.tag.style.top = `${y}px`;
  }

  /** You stand next to this, or look at it from close by. `use` is said instead of the usual. */
  near(place: Station | undefined, use?: string): void {
    this.nearby = place && place !== 'hub' ? place : undefined;
    this.nearbyUse = use;
    this.offer();
    this.light(this.nearby);
  }

  /** A glass within reach goes before whatever else is there. */
  glass(name: string | undefined): void {
    if (name === this.drink) return;
    this.drink = name;
    this.offer();
  }

  /** One short line, for a little while. */
  say(text: string): void {
    this.line.textContent = text;
    window.clearTimeout(this.quiet);
    this.quiet = window.setTimeout(() => (this.line.textContent = ''), 3000);
  }

  private offer(): void {
    const use = this.drink
      ? `Pick up your ${this.drink}`
      : this.nearby && (this.nearbyUse ?? LABELS[this.nearby].use);
    this.prompt.hidden = !use;
    if (use) this.prompt.replaceChildren(h('kbd', { 'aria-hidden': 'true' }, 'E'), use);
  }

  private light(place: Station | undefined): void {
    if (place === this.lit) return;
    this.lit = place;
    this.on.hint(place);
  }
}
