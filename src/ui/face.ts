import type { Level } from '../bots/level';
import { portrait } from '../characters/figures';
import { ROSTER, type Character } from '../characters/roster';
import { h } from './dom';

export const character = (level: Level): Character => ROSTER.find((c) => c.level === level)!;

/** The portrait of a regular, or their initial until it has been drawn. */
export function face(level: Level): HTMLElement {
  const { name, tint } = character(level);
  const el = h('span', { class: 'face', 'aria-hidden': 'true' }, h('span', {}, name[0]!));
  el.style.setProperty('--tint', tint);
  void portrait(level)
    .then((src) => {
      if (src) el.replaceChildren(h('img', { src, alt: '', draggable: 'false' }));
    })
    .catch(() => undefined);
  return el;
}

export const stars = (n: number): HTMLElement =>
  h(
    'span',
    { class: 'stars', role: 'img', 'aria-label': `${n} of 5` },
    ...Array.from({ length: 5 }, (_, i) => h('i', { class: i < n ? 'lit' : '' })),
  );
