import { LEVELS, type Level } from '../bots/level';
import { portrait } from '../characters/figures';
import { ROSTER, type Character } from '../characters/roster';
import { h } from './dom';

export const character = (level: Level): Character => ROSTER.find((c) => c.level === level)!;

/** Kept in memory, so that they are there without a network and without flicker. */
const pictures = new Map(
  LEVELS.map((level) => [level, fetchPicture(level).catch(() => '')] as const),
);

async function fetchPicture(level: Level): Promise<string> {
  const src = await portrait(level);
  const file = await fetch(src);
  if (!file.ok) throw new Error(`No portrait: ${file.status}`);
  return URL.createObjectURL(await file.blob());
}

/** The portrait of a regular, or their initial until it has been drawn. */
export function face(level: Level): HTMLElement {
  const { name, tint } = character(level);
  const el = h('span', { class: 'face', 'aria-hidden': 'true' }, h('span', {}, name[0]!));
  el.style.setProperty('--tint', tint);
  void pictures.get(level)!.then((src) => {
    if (src) el.replaceChildren(h('img', { src, alt: '', draggable: 'false' }));
  });
  return el;
}

export const stars = (n: number): HTMLElement =>
  h(
    'span',
    { class: 'stars', role: 'img', 'aria-label': `${n} of 5` },
    ...Array.from({ length: 5 }, (_, i) => h('i', { class: i < n ? 'lit' : '' })),
  );
