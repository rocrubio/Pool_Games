import type { Ball } from '../physics/types';
import { lowestBall } from './nineBall';
import type { RackKind } from './racks';
import { commonFouls, contactFouls, type ShotReport } from './report';
import type { Foul } from './types';

/** Fouls that make sense without turns or groups. They are announced, never enforced. */
export function practiceFouls(rack: RackKind, before: readonly Ball[], r: ShotReport): Foul[] {
  const onTable = before.filter((b) => b.state === 'on' && b.id > 0).map((b) => b.id);
  if (onTable.length === 0) return commonFouls(r);
  const contact =
    rack === '9-ball'
      ? contactFouls(r, [lowestBall(before)], `the ${lowestBall(before)}, the lowest ball`)
      : contactFouls(r, onTable, 'any ball');
  // Snooker has no rail requirement.
  return [
    ...commonFouls(r),
    ...(rack === 'snooker' ? contact.filter((f) => f.rule !== 'no-rail') : contact),
  ];
}
