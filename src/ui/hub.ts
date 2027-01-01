import type { Station } from '../render/station';
import { h, keys } from './dom';

/** What the places say about themselves. */
export interface HubText {
  record: string;
  book: string;
  cue: string;
  /** How clear the head is, if that is worth saying. */
  feeling?: string | undefined;
}

export interface HubActions {
  go(place: Station): void;
  hint(place: Station | undefined): void;
  settings(): void;
  help(): void;
  rules(): void;
}

type Place = Exclude<Station, 'hub'>;
/** In the order of the number keys: 1 to 9, then 0. */
export const PLACES: readonly Place[] = [
  '8-ball',
  '9-ball',
  'snooker',
  'cutthroat',
  'online',
  'jukebox',
  'stats',
  'cue',
  'bar',
  'you',
];
/** From here on the places are not about playing. */
const ABOUT = PLACES.indexOf('jukebox');

interface Label {
  name: string;
  sub: string;
  /** What E does when you stand there. */
  use: string;
}

function label(place: Place, t: HubText): Label {
  switch (place) {
    case '8-ball':
      return { name: '8-ball', sub: 'Solids or stripes', use: 'Play 8-ball' };
    case '9-ball':
      return { name: '9-ball', sub: 'Lowest ball first', use: 'Play 9-ball' };
    case 'snooker':
      return { name: 'Snooker', sub: 'The long game', use: 'Play snooker' };
    case 'cutthroat':
      return { name: 'Cutthroat', sub: 'Three players', use: 'Play cutthroat' };
    case 'online':
      return { name: 'Online', sub: 'With friends', use: 'Call your friends' };
    case 'jukebox':
      return { name: 'Jukebox', sub: t.record, use: 'Choose a record' };
    case 'stats':
      return { name: 'House book', sub: t.book, use: 'Read the house book' };
    case 'cue':
      return { name: 'Your cue', sub: t.cue, use: 'Choose your cue' };
    case 'bar':
      return { name: 'The bar', sub: 'Have a drink', use: 'Order a drink' };
    case 'you':
      return { name: 'You', sub: 'Look in the mirror', use: 'Look in the mirror' };
  }
}

/** The card at the left, what E would do, and the tag that follows the pointer. */
export class Hub {
  readonly tag = h('div', { class: 'place-tag', hidden: true });
  private lit: Station | undefined;
  private readonly buttons = new Map<Station, HTMLElement>();
  private text: HubText = { record: '', book: '', cue: '' };
  private readonly prompt = h('button', { class: 'use', hidden: true });
  private nearby: Place | undefined;
  private section: HTMLElement | undefined;

  constructor(private readonly on: HubActions) {
    this.prompt.addEventListener('click', () => this.nearby && this.on.go(this.nearby));
  }

  draw(text: HubText): HTMLElement {
    this.text = text;
    this.lit = undefined;
    this.tag.hidden = true;
    this.buttons.clear();
    this.near(undefined);
    const rows = PLACES.map((place, i) => this.row(place, i));
    const { feeling } = text;
    this.section = h(
      'section',
      { class: 'hub', 'aria-label': 'Last Frame' },
      h(
        'div',
        { class: 'house' },
        h('h1', {}, 'Last Frame'),
        h(
          'nav',
          { class: 'places', 'aria-label': 'Places' },
          h('h2', {}, 'Play'),
          ...rows.slice(0, ABOUT),
          h('h2', {}, 'Around the club'),
          ...rows.slice(ABOUT),
        ),
        h(
          'nav',
          { class: 'links', 'aria-label': 'Help and settings' },
          h('button', { click: this.on.settings }, 'Settings'),
          h('button', { click: this.on.help }, 'How to play'),
          h('button', { click: this.on.rules }, 'Rules'),
        ),
      ),
      this.prompt,
      h(
        'div',
        { class: 'footing' },
        ...(feeling ? [h('p', { class: 'mood' }, feeling)] : []),
        h('span', {}, keys('W', 'A', 'S', 'D'), 'Walk'),
        h('span', {}, keys('Shift'), 'Faster'),
        h('span', {}, keys('Drag'), 'Look around'),
      ),
    );
    return this.section;
  }

  private row(place: Place, i: number): HTMLElement {
    const { name, sub } = label(place, this.text);
    const b = h(
      'button',
      {
        'data-place': place,
        click: () => this.on.go(place),
        pointerenter: () => this.light(place),
        pointerleave: () => this.light(this.nearby),
        focus: () => this.light(place),
        blur: () => this.light(this.nearby),
      },
      h('i', { 'aria-hidden': 'true' }, String((i + 1) % 10)),
      h('b', {}, name),
      ' ',
      h('small', {}, sub),
    );
    this.buttons.set(place, b);
    return b;
  }

  /** The pointer moved over the room itself. */
  over(place: Station | undefined, x: number, y: number): void {
    const known = place && place !== 'hub' ? place : undefined;
    this.light(known ?? this.nearby);
    this.tag.hidden = !known;
    if (!known) return;
    const { name, sub } = label(known, this.text);
    this.tag.replaceChildren(h('b', {}, name), h('small', {}, sub));
    this.tag.style.left = `${Math.min(x, window.innerWidth - 200)}px`;
    this.tag.style.top = `${y}px`;
  }

  /** You stand next to this, or look at it from close by. `use` is said instead of the usual. */
  near(place: Station | undefined, use?: string): void {
    this.nearby = place && place !== 'hub' ? place : undefined;
    this.prompt.hidden = !this.nearby;
    if (this.nearby)
      this.prompt.replaceChildren(
        h('kbd', { 'aria-hidden': 'true' }, 'E'),
        use ?? label(this.nearby, this.text).use,
      );
    if (this.section) this.light(this.nearby);
  }

  /** The card steps back while you walk. */
  walking(on: boolean): void {
    this.section?.classList.toggle('walking', on);
  }

  private light(place: Station | undefined): void {
    if (place === this.lit) return;
    this.lit = place;
    for (const [p, b] of this.buttons) b.classList.toggle('lit', p === place);
    this.on.hint(place);
  }
}
