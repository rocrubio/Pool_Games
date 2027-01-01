import {
  BEARDS,
  BUILDS,
  CLOTHES,
  EYE_COLOURS,
  FACES,
  GLASSES,
  HAIR_COLOURS,
  HAIRS,
  HEIGHTS,
  randomLook,
  SKINS,
  TOPS,
  type AvatarLook,
} from '../characters/look';
import { cap, h, segmented, swatches, type Options, title } from './dom';

export interface YouActions {
  /** Runs at once for every choice, and once when the panel opens. */
  show(look: AvatarLook): void;
  name(name: string): void;
  done(): void;
  /** Leaves everything as it was. */
  cancel(): void;
}

const NAMES: Record<string, string> = {
  none: 'None',
  crop: 'Short',
  swept: 'Swept back',
  tail: 'Ponytail',
  tee: 'T-shirt',
};
const nice = (v: string): string => NAMES[v] ?? cap(v);
const words = <T extends string>(list: readonly T[], own: Partial<Record<T, string>> = {}) =>
  list.map((v) => [v, own[v] ?? nice(v)] as const) as Options<T>;
const colours = <T extends string>(of: Record<T, string>) =>
  (Object.keys(of) as T[]).map((k) => [k, cap(k), of[k]] as const);

const TABS = ['Face', 'Hair', 'Clothes'] as const;
type Tab = (typeof TABS)[number];

/** Putting your own person together. The mirror beside it shows the result. */
export function youPanel(first: AvatarLook, name: string, on: YouActions): HTMLElement {
  let look = first;
  let tab: Tab = 'Face';
  const body = h('div', { class: 'sheet-body scroll', role: 'tabpanel' });
  const set = (change: Partial<AvatarLook>): void => on.show((look = { ...look, ...change }));

  const row = (label: string, control: HTMLElement): HTMLElement =>
    h('div', { class: 'choice-row' }, h('span', {}, label), control);
  const pick = <K extends keyof AvatarLook>(
    label: string,
    key: K,
    options: Options<AvatarLook[K]>,
  ): HTMLElement =>
    row(
      label,
      segmented(label, options, look[key], (v) => set({ [key]: v } as Partial<AvatarLook>)),
    );
  const paint = <K extends keyof AvatarLook>(
    label: string,
    key: K,
    options: readonly (readonly [AvatarLook[K], string, string])[],
  ): HTMLElement =>
    row(
      label,
      swatches(label, options, look[key], (v) => set({ [key]: v } as Partial<AvatarLook>)),
    );

  const rows: Record<Tab, () => HTMLElement[]> = {
    Face: () => [
      paint('Skin', 'skin', colours(SKINS)),
      pick('Shape', 'face', words(FACES)),
      paint('Eyes', 'eyes', colours(EYE_COLOURS)),
      pick('Glasses', 'glasses', words(GLASSES)),
      pick('Beard', 'beard', words(BEARDS)),
    ],
    Hair: () => [
      pick('Style', 'hair', words(HAIRS, { none: 'Shaved' })),
      paint('Colour', 'hairColour', colours(HAIR_COLOURS)),
    ],
    Clothes: () => [
      pick('Height', 'height', words(HEIGHTS)),
      pick('Build', 'build', words(BUILDS)),
      pick('Top', 'top', words(TOPS)),
      paint('Top colour', 'topColour', colours(CLOTHES)),
      paint('Trousers', 'trousers', colours(CLOTHES)),
      paint('Shoes', 'shoes', colours(CLOTHES)),
    ],
  };

  const tabs = TABS.map((t) =>
    h('button', { role: 'tab', id: `you-${t}`, click: () => open(t) }, t),
  );
  const open = (t: Tab): void => {
    tab = t;
    tabs.forEach((b, i) => {
      b.setAttribute('aria-selected', String(TABS[i] === t));
      b.tabIndex = TABS[i] === t ? 0 : -1;
    });
    body.setAttribute('aria-labelledby', `you-${t}`);
    body.replaceChildren(...rows[t]());
    body.scrollTop = 0;
  };
  const bar = h('div', { class: 'tabs', role: 'tablist', 'aria-label': 'Change' }, ...tabs);
  bar.addEventListener('keydown', (e) => {
    const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    const next = (TABS.indexOf(tab) + step + TABS.length) % TABS.length;
    open(TABS[next]!);
    tabs[next]!.focus();
  });

  const input = h('input', {
    type: 'text',
    maxlength: 16,
    value: name,
    placeholder: 'Your name',
    'aria-label': 'Your name',
    spellcheck: 'false',
    autocomplete: 'off',
  });
  input.addEventListener('input', () => on.name(input.value.trim()));

  open(tab);
  on.show(look);
  return h(
    'section',
    { class: 'sheet you cab arch', 'aria-label': 'You' },
    title('This is you'),
    h('label', { class: 'you-name' }, h('span', {}, 'Name'), input),
    bar,
    body,
    h(
      'footer',
      {},
      h(
        'button',
        {
          click: () => {
            set(randomLook(Math.random));
            open(tab);
          },
        },
        'Surprise me',
      ),
      h('button', { click: on.cancel }, 'Cancel'),
      h('button', { class: 'gold', click: on.done, 'data-focus': true }, 'Done'),
    ),
  );
}
