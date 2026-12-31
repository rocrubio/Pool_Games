import { describe, expect, it } from 'vitest';
import type { Game, RuleId } from '../../src/rules/types';
import { RULES } from '../../src/ui/rulesContent';

const shared: RuleId[] = [
  'win',
  'scratch',
  'wrong-ball',
  'no-rail',
  'off-table',
  'double-hit',
  'placement',
  'head-string',
  'break',
  'continue',
  'stalemate',
  'concede',
];

describe('rules panel', () => {
  it('every rule has a text and an example', () => {
    for (const r of Object.values(RULES).flat()) {
      expect(r.text.length, r.title).toBeGreaterThan(20);
      expect(r.example.length, r.title).toBeGreaterThan(20);
    }
  });
  it.each<[Game, RuleId[]]>([
    ['8-ball', [...shared, 'eight-on-break', 'lose-eight', 'groups', 'safety']],
    ['9-ball', [...shared, 'three-ball', 'push-out', 'three-fouls']],
    ['cutthroat', [...shared, 'own-ball', 'spot-back', 'out', 'groups']],
    [
      'snooker',
      [
        'win',
        'red-then-colour',
        'clearance',
        'cue-ball',
        'not-on',
        'two-balls',
        'push',
        'double-hit',
        'jump',
        'from-d',
        'seven',
        'off-table',
        'after-foul',
        'free-ball',
        'miss',
        'miss-frame',
        'touching',
        'black-end',
        'claim',
        'six-reds',
        'stalemate',
        'concede',
      ],
    ],
  ])('explains every rule the %s referee points to', (tab, expected) => {
    const ids = RULES[tab].flatMap((r) => r.ids);
    for (const id of expected) expect(ids).toContain(id);
    expect(new Set(ids).size).toBe(ids.length);
  });
  it('draws every rack and every situation the spec asks for', () => {
    const used = new Set(Object.values(RULES).flatMap((list) => list.map((r) => r.diagram)));
    for (const id of [
      'rack-8',
      'rack-9',
      'rack-cutthroat',
      'rack-snooker',
      'spotting',
      'colour-spots',
      'free-ball',
      'snookered',
      'push-out',
      'miss',
      'three-ball',
    ] as const) {
      expect(used).toContain(id);
    }
  });
});
