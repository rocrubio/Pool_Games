import type { Ball } from '../physics/types';
import { lowestBall } from './nineBall';
import { COLOUR_NAMES, type RackKind } from './racks';
import { commonFouls, contactFouls, type ShotReport } from './report';
import type { Foul, RuleId } from './types';

/** Fouls that make sense without turns or groups. They are announced, never enforced. */
export function practiceFouls(rack: RackKind, before: readonly Ball[], r: ShotReport): Foul[] {
  const onTable = before.filter((b) => b.state === 'on' && b.id > 0).map((b) => b.id);
  if (rack === 'snooker') return snookerFouls(onTable, r);
  if (onTable.length === 0) return commonFouls(r);
  const contact =
    rack === '9-ball'
      ? contactFouls(r, [lowestBall(before)], `the ${lowestBall(before)}, the lowest ball`)
      : contactFouls(r, onTable, 'any ball');
  return [...commonFouls(r), ...contact];
}

const SNOOKER_RULE: Partial<Record<RuleId, RuleId>> = {
  scratch: 'cue-ball',
  'wrong-ball': 'cue-ball',
};

/** Snooker has no rail requirement, and its rules have their own names. */
function snookerFouls(onTable: readonly number[], r: ShotReport): Foul[] {
  const contact = onTable.length ? contactFouls(r, onTable, 'any ball') : [];
  const name = (id: number): string => (id > 15 ? COLOUR_NAMES[id - 16]! : 'red');
  return [
    ...commonFouls(r)
      .filter((f) => f.rule !== 'off-table')
      .map((f) => ({ ...f, rule: SNOOKER_RULE[f.rule] ?? f.rule })),
    ...r.off.map((id): Foul => ({ rule: 'off-table', text: `The ${name(id)} left the table.` })),
    ...contact
      .filter((f) => f.rule !== 'no-rail')
      .map((f) => ({ ...f, rule: 'cue-ball' as const })),
    ...(r.jumped
      ? [{ rule: 'jump' as const, text: 'Jump shot: the cue ball went over a ball.' }]
      : []),
  ];
}
