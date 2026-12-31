import {
  CLOTHS,
  LIMITS,
  type AimHelp,
  type Cloth,
  type Quality,
  type Settings,
} from '../game/settings';
import { cap, field, h, segmented, slider, swatches, toggle } from './dom';
import { AIM_LEVELS } from './matchSetup';

export const CLOTH_OPTIONS = (Object.keys(CLOTHS) as Cloth[]).map(
  (k) => [k, k === 'house' ? 'House' : cap(k), CLOTHS[k] || 'var(--house-cloths)'] as const,
);

const percent = (v: number): string => `${Math.round(v * 100)}%`;

export const volume = (
  label: string,
  key: 'music' | 'effects',
  s: Settings,
  change: (s: Partial<Settings>) => void,
): HTMLElement => slider(label, LIMITS[key], 0.05, s[key], percent, (v) => change({ [key]: v }));

export function settingsPanel(
  s: Settings,
  change: (s: Partial<Settings>) => void,
  done: () => void,
): HTMLElement {
  const group = (title: string, ...rows: HTMLElement[]): HTMLElement =>
    h('section', { class: 'group' }, h('h3', {}, title), ...rows);
  const check = (
    label: string,
    key: 'reducedMotion' | 'ballLabels' | 'musicMuted' | 'effectsMuted' | 'hints',
  ): HTMLElement => toggle(label, s[key], (v) => change({ [key]: v }));
  return h(
    'section',
    { class: 'sheet left', 'aria-label': 'Settings' },
    h('h2', {}, 'Settings'),
    h(
      'div',
      { class: 'groups sheet-body scroll' },
      group(
        'Aim',
        slider(
          'Aim speed',
          LIMITS.sensitivity,
          0.01,
          s.sensitivity,
          (v) => `${v.toFixed(2)}°`,
          (sensitivity) => change({ sensitivity }),
        ),
        slider(
          'Shift slows by',
          LIMITS.fineFactor,
          1,
          s.fineFactor,
          (v) => `${v}×`,
          (fineFactor) => change({ fineFactor }),
        ),
        field(
          'Aim help',
          segmented<AimHelp>('Aim help', AIM_LEVELS, s.aimHelp, (aimHelp) => change({ aimHelp })),
        ),
      ),
      group(
        'Table',
        field(
          'Cloth',
          swatches<Cloth>('Cloth', CLOTH_OPTIONS, s.cloth, (cloth) => change({ cloth })),
        ),
        check('Numbers on snooker balls', 'ballLabels'),
      ),
      group(
        'Picture',
        field(
          'Quality',
          segmented<Quality>(
            'Quality',
            [
              ['low', 'Low'],
              ['medium', 'Medium'],
              ['high', 'High'],
            ],
            s.quality,
            (quality) => change({ quality }),
          ),
        ),
        check('Less camera movement', 'reducedMotion'),
        check('Show the keys', 'hints'),
      ),
      group(
        'Sound',
        volume('Music', 'music', s, change),
        volume('Effects', 'effects', s, change),
        check('Mute music', 'musicMuted'),
        check('Mute effects', 'effectsMuted'),
      ),
    ),
    h('footer', {}, h('button', { class: 'gold', click: done, 'data-focus': true }, 'Done')),
  );
}
