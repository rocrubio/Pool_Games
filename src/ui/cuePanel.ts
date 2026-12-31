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
import { cap, h, segmented, svg, swatches } from './dom';

const same = (a: CueDesign, b: CueDesign): boolean =>
  (Object.keys(a) as (keyof CueDesign)[]).every((k) => a[k] === b[k]);

export const cueName = (d: CueDesign): string =>
  HOUSE_CUES.find(([, c]) => same(c, d))?.[0] ?? 'Made to measure';

/** A cue seen from the side, tip on the left. */
export function cueStrip(d: CueDesign): SVGElement {
  const id = `cue-${Math.random().toString(36).slice(2)}`;
  const [shaft, butt] = [SHAFTS[d.shaft], BUTTS[d.butt]];
  const [ink, ring] = [INLAY_COLOURS[d.inlayColour], RINGS[d.rings]];
  /** Half the thickness at a point along the cue. */
  const r = (x: number): number => 2.1 + (3.4 * x) / 300;
  const part = (a: number, b: number, fill: string): SVGElement =>
    svg('path', {
      d: `M${a} ${8 - r(a)}L${b} ${8 - r(b)}V${8 + r(b)}L${a} ${8 + r(a)}Z`,
      fill,
    });
  return svg(
    'svg',
    {
      viewBox: '0 0 300 16',
      class: 'cue-strip',
      preserveAspectRatio: 'none',
      'aria-hidden': 'true',
    },
    svg(
      'linearGradient',
      { id, x1: 0, y1: 0, x2: 0, y2: 1 },
      svg('stop', { offset: 0.15, 'stop-color': '#fff', 'stop-opacity': 0.12 }),
      svg('stop', { offset: 0.36, 'stop-color': '#fff', 'stop-opacity': 0.45 }),
      svg('stop', { offset: 0.5, 'stop-color': '#fff', 'stop-opacity': 0 }),
      svg('stop', { offset: 0.9, 'stop-color': '#000', 'stop-opacity': 0.65 }),
    ),
    part(2, 4, '#5d8fbd'),
    part(4, 8, '#f3ead6'),
    part(8, 152, shaft),
    part(152, 155, ring),
    part(155, 206, butt),
    ...inlay(d, 158, 203, ink, r),
    part(206, 208, ring),
    part(208, 258, WRAPS[d.wrap] || butt),
    part(258, 260, ring),
    part(260, 292, butt),
    ...inlay(d, 264, 289, ink, r),
    part(292, 294, ring),
    part(294, 299, '#141011'),
    part(2, 299, `url(#${id})`),
  );
}

function inlay(
  d: CueDesign,
  from: number,
  to: number,
  fill: string,
  r: (x: number) => number,
): SVGElement[] {
  const at = (n: number): number[] =>
    Array.from({ length: n }, (_, i) => from + ((to - from) * (i + 0.5)) / n);
  const n = Math.round((to - from) / 9);
  const path = (p: string): SVGElement => svg('path', { d: p, fill });
  switch (d.inlay) {
    case 'plain':
      return [];
    case 'points':
      return [-1, 0, 1].map((k) =>
        path(
          `M${to} ${8 + k * 3.2 - 1.2}L${from + Math.abs(k) * 9} ${8 + k * 2.4}L${to} ${8 + k * 3.2 + 1.2}Z`,
        ),
      );
    case 'bands':
      return at(n).map((x) => path(`M${x - 1.6} ${8 - r(x)}h3.2v${2 * r(x)}h-3.2Z`));
    case 'diamonds':
      return at(n).map((x) => path(`M${x - 3.4} 8L${x} 5L${x + 3.4} 8L${x} 11Z`));
    case 'chevrons':
      return at(n).map((x) =>
        path(
          `M${x - 3} ${8 - r(x)}L${x + 2} 8L${x - 3} ${8 + r(x)}h2.2L${x + 4.2} 8L${x - 0.8} ${8 - r(x)}Z`,
        ),
      );
    case 'waves': {
      const w = (to - from) / n;
      const line = `M${from} 8${at(n)
        .map((_, i) => `q${w / 2} ${i % 2 ? 6 : -6} ${w} 0`)
        .join('')}`;
      return [svg('path', { d: line, fill: 'none', stroke: fill, 'stroke-width': 1.5 })];
    }
    case 'checks':
      return at(n * 2).map((x, i) => path(`M${x - 2.2} ${i % 2 ? 8 : 8 - r(x)}h4.4v${r(x)}h-4.4Z`));
  }
}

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
    { class: 'sheet low cue', 'aria-label': 'Your cue' },
    h(
      'header',
      {},
      h('h2', {}, 'Your cue'),
      h('button', { class: 'gold', click: done, 'data-focus': true }, 'Take it'),
    ),
    h(
      'div',
      { class: 'house-cues' },
      ...HOUSE_CUES.map(([name, c]) =>
        h(
          'button',
          { 'aria-pressed': String(same(c, d)), click: () => change(c) },
          cueStrip(c),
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
