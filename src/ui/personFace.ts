import type { AvatarLook } from '../characters/look';
import { portraitOf } from '../game/you';
import type { Person } from '../net/protocol';
import { h } from './dom';
import { face } from './face';

/** Finished portraits, so that a panel drawn again does not flicker. */
const done = new Map<string, string>();

function ownFace(look: AvatarLook, name: string): HTMLElement {
  const key = JSON.stringify(look);
  const el = h(
    'span',
    { class: 'face', 'aria-hidden': 'true' },
    h('span', {}, [...name][0]?.toUpperCase() ?? '?'),
  );
  el.style.setProperty('--tint', '#1d5a4a');
  const show = (src: string): void =>
    el.replaceChildren(h('img', { src, alt: '', draggable: 'false' }));
  const ready = done.get(key);
  if (ready) show(ready);
  else {
    // Painting takes a moment: the panel comes first.
    window.setTimeout(() => {
      if (!el.isConnected) return;
      void portraitOf(look)
        .then((src) => {
          if (!src) return;
          done.set(key, src);
          show(src);
        })
        .catch(() => undefined);
    }, 900);
  }
  return el;
}

/** Somebody in a room, in a round frame. */
export const medal = (p: Person | undefined): HTMLElement =>
  h('span', { class: 'medal' }, ...(p ? [p.bot ? face(p.bot) : ownFace(p.look, p.name)] : []));
