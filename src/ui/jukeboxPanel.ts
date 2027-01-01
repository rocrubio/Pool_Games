import { RECORDS, type RecordId } from '../audio/records';
import type { Settings } from '../game/settings';
import { h, title } from './dom';
import { volume } from './settingsPanel';

export const recordName = (id: RecordId): string => RECORDS.find((r) => r.id === id)!.title;

/** Label colours, in turn. */
const LABELS = ['#b3392f', '#1f6f78', '#b98432', '#5b3a7d', '#4d6b35', '#8a3a5a'];

/** The records of the house as they show behind the glass of the jukebox. */
export function jukeboxPanel(
  s: Settings,
  change: (s: Partial<Settings>) => void,
  done: () => void,
): HTMLElement {
  const playing = s.musicMuted || s.music === 0 ? undefined : s.record;
  const card = (
    title: string,
    about: string,
    n: number | undefined,
    on: boolean,
    play: () => void,
  ): HTMLElement => {
    const disc = h('span', { class: 'disc' }, h('i'));
    if (n !== undefined) disc.style.setProperty('--label', LABELS[n % LABELS.length]!);
    return h(
      'button',
      {
        class: n === undefined ? 'record off' : 'record',
        'aria-pressed': String(on),
        click: play,
        ...(on ? { 'data-focus': true } : {}),
      },
      ...(n === undefined ? [] : [disc, h('kbd', { 'aria-hidden': 'true' }, `A${n + 1}`)]),
      h('b', {}, title),
      ' ',
      h('span', {}, about),
    );
  };
  return h(
    'section',
    { class: 'sheet low jukebox cab arch', 'aria-label': 'Jukebox' },
    h(
      'header',
      {},
      title('Jukebox'),
      volume('Volume', 'music', s, change),
      h('button', { class: 'gold', click: done }, 'Done'),
    ),
    h(
      'div',
      { class: 'records' },
      ...RECORDS.map((r, n) =>
        card(r.title, r.about, n, playing === r.id, () =>
          change({ record: r.id, musicMuted: false, ...(s.music === 0 ? { music: 0.4 } : {}) }),
        ),
      ),
      card('Off', 'Only the room and the rain', undefined, !playing, () =>
        change({ musicMuted: true }),
      ),
    ),
  );
}
