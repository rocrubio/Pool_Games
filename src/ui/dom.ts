type Props = Record<string, string | number | boolean | ((e: never) => void) | undefined>;

/** Small element builder. Text always goes in as text, never as HTML. */
export function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: Props = {},
  ...children: (Node | string)[]
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (typeof v === 'function') el.addEventListener(k, v as unknown as EventListener);
    else if (typeof v === 'boolean') el.toggleAttribute(k, v);
    else if (v !== undefined) el.setAttribute(k, String(v));
  }
  el.append(...children);
  return el;
}

const NS = 'http://www.w3.org/2000/svg';

export function svg(
  tag: string,
  attrs: Record<string, string | number>,
  ...children: (Node | string)[]
): SVGElement {
  const el = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
  el.append(...children);
  return el;
}

/** Keys as they look on a keyboard. */
export const keys = (...names: string[]): HTMLElement =>
  h('span', { class: 'keys' }, ...names.map((k) => h('kbd', {}, k)));

export type Options<T> = readonly (readonly [T, string])[];

let group = 0;
function radios<T extends string | number>(
  cls: string,
  label: string,
  options: Options<T>,
  value: T,
  onChange: (v: T) => void,
  look: (text: string, v: T) => HTMLElement,
): HTMLElement {
  const name = `group-${group++}`;
  return h(
    'div',
    { class: cls, role: 'radiogroup', 'aria-label': label },
    ...options.map(([v, text]) =>
      h(
        'label',
        {},
        h('input', {
          type: 'radio',
          name,
          'aria-label': text,
          checked: v === value,
          change: () => onChange(v),
        }),
        look(text, v),
      ),
    ),
  );
}

/** A few choices side by side, one of them lit. */
export const segmented = <T extends string | number>(
  label: string,
  options: Options<T>,
  value: T,
  onChange: (v: T) => void,
): HTMLElement =>
  radios('segments', label, options, value, onChange, (text) => h('span', {}, text));

/** Round colour samples. An empty colour shows as "none". */
export const swatches = <T extends string>(
  label: string,
  options: readonly (readonly [T, string, string])[],
  value: T,
  onChange: (v: T) => void,
): HTMLElement =>
  radios(
    'swatches',
    label,
    options.map(([v, text]) => [v, text] as const),
    value,
    onChange,
    (text, v) => {
      const disc = h('span', { title: text });
      const colour = options.find(([k]) => k === v)![2];
      if (colour) disc.style.setProperty('--disc', colour);
      else disc.className = 'none';
      return disc;
    },
  );

export const field = (label: string, control: Node | string): HTMLElement =>
  h('div', { class: 'field' }, h('span', { class: 'label' }, label), control);

export function slider(
  label: string,
  [min, max]: readonly [number, number],
  step: number,
  value: number,
  show: (v: number) => string,
  onChange: (v: number) => void,
): HTMLElement {
  const out = h('output', {}, show(value));
  const input = h('input', { type: 'range', min, max, step, value, 'aria-label': label });
  input.addEventListener('input', () => {
    out.textContent = show(input.valueAsNumber);
    onChange(input.valueAsNumber);
  });
  return field(label, h('span', { class: 'slider' }, input, out));
}

export function toggle(label: string, on: boolean, onChange: (v: boolean) => void): HTMLElement {
  const box = h('input', { type: 'checkbox', checked: on });
  box.addEventListener('change', () => onChange(box.checked));
  return h('label', { class: 'toggle' }, box, h('i'), h('span', {}, label));
}

/** A button that asks once more before it does anything. */
export function sure(text: string, again: string, f: () => void, cls = ''): HTMLElement {
  const b = h('button', { class: cls }, text);
  let asked = false;
  b.addEventListener('click', () => {
    if (asked) return f();
    asked = true;
    b.textContent = again;
  });
  return b;
}

/** A title on its paper strip, between speed lines. */
export const title = (text: string, tag: 'h1' | 'h2' = 'h2'): HTMLElement =>
  h(tag, { class: 'title' }, h('span', {}, text));

/** A count on mechanical reels, one drum for each character. */
export const reels = (value: number | string): HTMLElement =>
  h('span', { class: 'reels' }, ...[...String(value)].map((c) => h('span', {}, c)));

export const cap = (s: string): string => s[0]!.toUpperCase() + s.slice(1);

/** "You take", "Vesper takes", "Ann & Bo take". */
export const does = (name: string, verb: string): string =>
  `${name} ${verb}${name === 'You' || name.includes(' & ') ? '' : 's'}`;
