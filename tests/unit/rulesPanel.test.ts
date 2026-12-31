import { describe, expect, it } from 'vitest';
import type { RuleId } from '../../src/rules/types';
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
  it.each<['8-ball' | '9-ball', RuleId[]]>([
    ['8-ball', ['eight-on-break', 'lose-eight', 'groups', 'safety']],
    ['9-ball', ['three-ball', 'push-out', 'three-fouls']],
  ])('explains every rule the %s referee points to', (tab, own) => {
    const ids = RULES[tab].flatMap((r) => r.ids);
    for (const id of [...shared, ...own]) expect(ids).toContain(id);
    expect(new Set(ids).size).toBe(ids.length);
  });
});
