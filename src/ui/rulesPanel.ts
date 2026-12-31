import type { RuleId } from '../rules/types';
import { diagram } from './diagrams';
import { h } from './dom';
import { RULES, TABS, type RulesTab } from './rulesContent';

/** The rules book. Opens on a tab and, from a "Why?" link, at one rule. */
export function rulesPanel(
  tab: RulesTab,
  rule: RuleId | undefined,
  close: () => void,
): HTMLElement {
  const body = h('div', { class: 'rules-body scroll', tabindex: 0 });
  const tabs = TABS.map(([id, name]) =>
    h('button', { role: 'tab', click: () => open(id), 'data-tab': id }, name),
  );
  const open = (id: RulesTab, target?: RuleId): void => {
    for (const t of tabs) {
      const on = t.dataset.tab === id;
      t.setAttribute('aria-selected', String(on));
      t.setAttribute('aria-pressed', String(on));
    }
    let focus: HTMLElement | undefined;
    body.replaceChildren(
      ...RULES[id].map((r) => {
        const el = h(
          'article',
          {},
          h('h3', {}, r.title),
          h('p', {}, r.text),
          h('p', { class: 'example' }, h('b', {}, 'Example: '), r.example),
          ...(r.diagram ? [diagram(r.diagram)] : []),
        );
        if (target && r.ids.includes(target)) {
          el.classList.add('target');
          focus ??= el;
        }
        return el;
      }),
    );
    body.scrollTop = 0;
    if (focus) {
      const el = focus;
      requestAnimationFrame(() => (body.scrollTop = el.offsetTop - body.offsetTop - 8));
    }
  };
  open(tab, rule);
  return h(
    'section',
    { class: 'panel menu rules', 'aria-label': 'Rules' },
    h(
      'header',
      { class: 'row' },
      h('h2', {}, 'Rules'),
      h('button', { click: close, class: 'close' }, 'Close'),
    ),
    h('div', { class: 'row', role: 'tablist' }, ...tabs),
    body,
  );
}
