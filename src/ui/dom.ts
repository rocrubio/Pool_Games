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

export function select<T extends string | number>(
  label: string,
  options: readonly (readonly [T, string])[],
  value: T,
  onChange: (v: T) => void,
): HTMLLabelElement {
  const s = h('select', {
    change: () => onChange(options[s.selectedIndex]![0]),
  });
  for (const [v, text] of options) s.append(h('option', { value: v, selected: v === value }, text));
  return h('label', { class: 'field' }, h('span', {}, label), s);
}
