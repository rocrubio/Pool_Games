import { DRINKS, SIPS, type Drink, type DrinkId, type Glass, type Held } from '../game/drinks';
import { h, keys, svg, title } from './dom';

/** Glass and drink inside it, drawn in a 24 by 28 box. */
const ICONS: Record<Glass, readonly [glass: string, drink: string]> = {
  pint: ['M6 3H18L16.5 26H7.5Z', 'M6.6 8H17.4L16.2 25H7.8Z'],
  wine: [
    'M7 3H17C18.5 11 16 15 12 15S5.5 11 7 3ZM12 15V25M8 25.5H16',
    'M6.5 8.5H17.5C17.3 12.4 15 14.2 12 14.2S6.7 12.4 6.5 8.5Z',
  ],
  tumbler: ['M5.5 9H18.5L17.5 25H6.5Z', 'M6.3 17H17.7L17.1 24H6.9Z'],
  coupe: [
    'M3.5 5H20.5C20 11 16.5 14 12 14S4 11 3.5 5ZM12 14V25M8 25.5H16',
    'M4.6 8H19.4C18 11.6 15.5 13.2 12 13.2S6 11.6 4.6 8Z',
  ],
  highball: ['M7.5 4H16.5L16 26H8ZM13 11L16.5 1', 'M8 9H16L15.6 25H8.4Z'],
  mug: ['M5 9H16V22Q16 25 13 25H8Q5 25 5 22ZM16 12C21 11 21 20 16 19', 'M5.8 11H15.2V14H5.8Z'],
};

const icon = ({ glass, colour }: Drink): SVGElement =>
  svg(
    'svg',
    { viewBox: '0 0 24 28', class: 'glass', 'aria-hidden': 'true' },
    svg('path', { d: ICONS[glass][1], fill: colour }),
    svg('path', { d: ICONS[glass][0], fill: 'none' }),
  );

/** What a drink does to the head, in a word. */
function effect(d: Drink): string {
  if (d.strength < 0) return 'Clears the head';
  if (d.strength === 0) return 'No alcohol';
  return d.strength < 0.2 ? 'Light' : d.strength < 0.33 ? 'Medium' : 'Strong';
}

const SECTIONS: readonly [string, (d: Drink) => boolean][] = [
  ['Beer, wine and whisky', (d) => d.strength > 0 && d.strength < 0.33],
  ['Cocktails of the house', (d) => d.strength >= 0.33],
  ['To keep a clear head', (d) => d.strength <= 0],
];

export interface BarActions {
  order(id: DrinkId): void;
  back(): void;
}

/** The drinks menu. `feeling` says how you are, and changes while the menu is open. */
export function barPanel(
  having: Held | undefined,
  feeling: HTMLElement,
  on: BarActions,
): HTMLElement {
  const row = (d: Drink): HTMLElement => {
    const mine = d.id === having?.id;
    return h(
      'button',
      {
        class: 'drink',
        'data-drink': d.id,
        'aria-pressed': String(mine),
        click: () => on.order(d.id),
      },
      icon(d),
      h('b', {}, d.name),
      ' ',
      h('small', {}, d.text),
      ' ',
      h('em', {}, mine ? `In your hand, ${having.sips} of ${SIPS} sips` : effect(d)),
    );
  };
  const all: readonly Drink[] = DRINKS;
  return h(
    'section',
    { class: 'bar-card cab arch', 'aria-label': 'The bar' },
    h(
      'header',
      {},
      title('What will it be?'),
      h(
        'p',
        {},
        'A drink blurs your aim for a while. Away from the counter, ',
        keys('X'),
        ' sips (hold it to drink up) and ',
        keys('B'),
        ' puts the glass down.',
      ),
    ),
    h(
      'div',
      { class: 'menu scroll' },
      ...SECTIONS.flatMap(([title, belongs], i) => [
        h('h3', {}, title),
        h('div', { class: i < 2 ? 'list' : 'trio' }, ...all.filter(belongs).map(row)),
      ]),
    ),
    h('footer', {}, feeling, h('button', { class: 'gold', click: on.back }, 'Step back')),
  );
}
