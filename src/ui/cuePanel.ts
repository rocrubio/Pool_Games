import {
  BUTTS,
  INLAY_COLOURS,
  INLAYS,
  RINGS,
  SHAFTS,
  WRAPS,
  type CueDesign,
} from '../game/cueDesign';
import { HOUSE_CUES } from '../game/settings';
import { cueThumbnail } from '../render/cue';
import { cap, h, segmented, swatches, title } from './dom';

const same = (a: CueDesign, b: CueDesign): boolean =>
  (Object.keys(a) as (keyof CueDesign)[]).every((k) => a[k] === b[k]);

export const cueName = (d: CueDesign): string =>
  HOUSE_CUES.find(([, c]) => same(c, d))?.[0] ?? 'Made to measure';

const options = <T extends string>(o: Record<T, string>) =>
  (Object.entries(o) as [T, string][]).map(([k, colour]) => [k, cap(k), colour] as const);

/** Putting a cue together. The real one lies on the table behind. */
export function cuePanel(
  d: CueDesign,
  change: (d: CueDesign) => void,
  done: () => void,
): HTMLElement {
  const part = (label: string, value: string, control: HTMLElement, cls = ''): HTMLElement =>
    h(
      'div',
      { class: `part ${cls}` },
      h('span', {}, `${label}: `, h('b', {}, cap(value))),
      control,
    );
  const pick = <K extends keyof CueDesign & ('shaft' | 'butt' | 'inlayColour' | 'wrap' | 'rings')>(
    label: string,
    key: K,
    colours: Record<CueDesign[K], string>,
  ): HTMLElement =>
    part(
      label,
      d[key],
      swatches<CueDesign[K]>(label, options(colours), d[key], (v) => change({ ...d, [key]: v })),
    );
  return h(
    'section',
    { class: 'sheet low cue cab arch', 'aria-label': 'Your cue' },
    h(
      'header',
      {},
      title('Your cue'),
      h('button', { class: 'gold', click: done, 'data-focus': true }, 'Take it'),
    ),
    h(
      'div',
      { class: 'house-cues' },
      ...HOUSE_CUES.map(([name, c]) =>
        h(
          'button',
          { 'aria-pressed': String(same(c, d)), click: () => change(c) },
          h('img', { src: cueThumbnail(c, 440, 34), alt: '', class: 'cue-strip' }),
          h('span', {}, name),
        ),
      ),
    ),
    h(
      'div',
      { class: 'parts' },
      pick('Shaft', 'shaft', SHAFTS),
      pick('Butt', 'butt', BUTTS),
      pick('Rings', 'rings', RINGS),
      part(
        'Inlay',
        d.inlay,
        segmented(
          'Inlay',
          INLAYS.map((k) => [k, cap(k)] as const),
          d.inlay,
          (inlay) => change({ ...d, inlay }),
        ),
        'broad',
      ),
      pick('Inlay colour', 'inlayColour', INLAY_COLOURS),
      pick('Wrap', 'wrap', WRAPS),
    ),
  );
}
