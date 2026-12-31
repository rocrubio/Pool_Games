import { ballColour } from '../render/textures';
import { h } from './dom';

/** A small ball drawn in CSS. `text` replaces the number. */
export function ballIcon(kind: 'pool' | 'snooker', id: number, text?: string): HTMLElement {
  const label = text ?? (kind === 'pool' && id > 0 ? String(id) : '');
  const el = h(
    'i',
    {
      class: kind === 'pool' && id > 8 ? 'ball stripe' : 'ball',
      ...(id > 0 && text === undefined ? { title: `Ball ${id}` } : {}),
    },
    ...(label ? [h('b', {}, label)] : []),
  );
  el.style.setProperty('--ball', ballColour(kind, id));
  return el;
}
