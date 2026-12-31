/** The sign stays at least this long, so that it is not just a flash. */
const SHORTEST = 1600;
const LONGEST = 4000;
const FADE = 900;

/** Fades the sign from index.html once the room can be seen. A key or a click skips it. */
export function openingEnds(): void {
  const el = document.querySelector<HTMLElement>('#opening');
  if (!el) return;
  const { body } = document;
  const started = performance.now();
  const end = (): void => {
    room.disconnect();
    window.removeEventListener('pointerdown', end);
    window.removeEventListener('keydown', end);
    el.classList.add('over');
    window.setTimeout(() => el.remove(), FADE);
  };
  const look = (): void => {
    if (body.dataset.room !== 'ready') return;
    room.disconnect();
    window.setTimeout(end, Math.max(0, SHORTEST - (performance.now() - started)));
  };
  const room = new MutationObserver(look);
  room.observe(body, { attributes: true, attributeFilter: ['data-room'] });
  look();
  window.setTimeout(end, LONGEST);
  window.addEventListener('pointerdown', end);
  window.addEventListener('keydown', end);
}
