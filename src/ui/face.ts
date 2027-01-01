import { LEVELS, type Level } from '../bots/level';
import { portrait } from '../characters/figures';
import { ROSTER, type Character } from '../characters/roster';
import type { AvatarLook } from '../characters/look';
import { lookKey, portraitOf } from '../game/you';
import type { Person } from '../net/protocol';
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

const DIFFICULTY: Record<Level, string> = {
  easy: 'Beginner',
  fair: 'Easy',
  medium: 'Medium',
  strong: 'Hard',
  hard: 'Expert',
};
export const difficultyName = (level: Level): string => DIFFICULTY[level];

/** The portrait of a regular, or their initial until it has been drawn. */
export function face(level: Level): HTMLElement {
  const { name, tint } = character(level);
  return framed(name, tint, pictures.get(level)!);
}

/** The portrait of a player, painted from their own look. */
export function personFace(look: AvatarLook, name: string): HTMLElement {
  const el = framed(name, '#1d5a5c', portraitOf(look));
  el.dataset.look = lookKey(look);
  return el;
}

/** Somebody in a room, in a round frame. */
export const medal = (p: Person | undefined): HTMLElement =>
  h('span', { class: 'medal' }, ...(p ? [p.bot ? face(p.bot) : personFace(p.look, p.name)] : []));

function framed(name: string, tint: string, picture: Promise<string>): HTMLElement {
  const initial = ([...name.trim()][0] ?? '?').toUpperCase();
  const el = h('span', { class: 'face', 'aria-hidden': 'true' }, h('span', {}, initial));
  el.style.setProperty('--tint', tint);
  void picture.then((src) => {
    if (src) el.replaceChildren(h('img', { src, alt: '', draggable: 'false' }));
  });
  return el;
}

/** How hard it is to beat a regular: a word and five steps that get higher. */
export function difficulty(level: Level): HTMLElement {
  const n = LEVELS.indexOf(level) + 1;
  return h(
    'span',
    { class: 'difficulty', role: 'img', 'aria-label': `Difficulty: ${n} of ${LEVELS.length}` },
    h('small', {}, 'Difficulty'),
    h('strong', {}, DIFFICULTY[level]),
    h('span', { class: 'steps' }, ...LEVELS.map((_, i) => h('i', { class: i < n ? 'lit' : '' }))),
  );
}
