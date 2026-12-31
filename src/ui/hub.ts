import type { Station } from '../render/station';
import { h } from './dom';

/** What the choices along the bottom of the hub say. */
export interface HubText {
  record: string;
  book: string;
  cue: string;
}

export interface HubActions {
  go(place: Station): void;
  hint(place: Station | undefined): void;
  settings(): void;
  help(): void;
  rules(): void;
}

type Place = Exclude<Station, 'hub'>;
/** In the order of the number keys. */
export const PLACES: readonly Place[] = [
  '8-ball',
  '9-ball',
  'snooker',
  'cutthroat',
  'online',
  'jukebox',
  'stats',
  'cue',
];

const label = (place: Place, t: HubText): [name: string, sub: string] => {
  switch (place) {
    case '8-ball':
      return ['8-ball', 'Solids or stripes'];
    case '9-ball':
      return ['9-ball', 'Lowest ball first'];
    case 'snooker':
      return ['Snooker', 'The long game'];
    case 'cutthroat':
      return ['Cutthroat', 'Three players'];
    case 'online':
      return ['Online', 'Friends'];
    case 'jukebox':
      return ['Jukebox', t.record];
    case 'stats':
      return ['House book', t.book];
    case 'cue':
      return ['Your cue', t.cue];
  }
};

/** The strip along the bottom, the links at the top and the tag that follows the pointer. */
export class Hub {
  readonly tag = h('div', { class: 'place-tag', hidden: true });
  private lit: Station | undefined;
  private readonly buttons = new Map<Station, HTMLElement>();
  private text: HubText = { record: '', book: '', cue: '' };

  constructor(private readonly on: HubActions) {}

  draw(text: HubText): HTMLElement {
    this.text = text;
    this.lit = undefined;
    this.tag.hidden = true;
    this.buttons.clear();
    const choices = PLACES.map((place, i) => {
      const [name, sub] = label(place, text);
      const b = h(
        'button',
        {
          'data-place': place,
          click: () => this.on.go(place),
          pointerenter: () => this.light(place),
          pointerleave: () => this.light(undefined),
          focus: () => this.light(place),
          blur: () => this.light(undefined),
        },
        h('kbd', { 'aria-hidden': 'true' }, String(i + 1)),
        h('span', {}, h('b', {}, name), ' ', h('small', {}, sub)),
      );
      this.buttons.set(place, b);
      return b;
    });
    return h(
      'section',
      { class: 'hub', 'aria-label': 'Last Frame' },
      h(
        'nav',
        { class: 'links', 'aria-label': 'Help and settings' },
        h('button', { click: this.on.settings }, 'Settings'),
        h('button', { click: this.on.help }, 'How to play'),
        h('button', { click: this.on.rules }, 'Rules'),
      ),
      h('nav', { class: 'strip', 'aria-label': 'Places' }, ...choices),
    );
  }

  /** The pointer moved over the room itself. */
  over(place: Station | undefined, x: number, y: number): void {
    const known = place && place !== 'hub' ? place : undefined;
    this.light(known);
    this.tag.hidden = !known;
    if (!known) return;
    const [name, sub] = label(known, this.text);
    this.tag.replaceChildren(h('b', {}, name), h('small', {}, sub));
    this.tag.style.left = `${Math.min(x, window.innerWidth - 200)}px`;
    this.tag.style.top = `${y}px`;
  }

  private light(place: Station | undefined): void {
    if (place === this.lit) return;
    this.lit = place;
    for (const [p, b] of this.buttons) b.classList.toggle('lit', p === place);
    this.on.hint(place);
  }
}
