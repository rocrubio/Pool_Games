import { rollMiscue, strike } from './strike';
import { simulate } from './sim';
import type { Table } from './table';
import type { Ball, Shot, SimResult } from './types';

export interface ShotInput {
  shot: Shot;
  chalk: number;
  seed: number;
}

export interface ShotOutcome extends SimResult {
  miscue: boolean;
}

/** Plays one shot with ball 0 as the cue ball. */
export function playShot(table: Table, balls: readonly Ball[], input: ShotInput): ShotOutcome {
  const miscue = rollMiscue(input.shot, input.chalk, input.seed);
  const next = balls.map((b) => ({ ...b }));
  const cue = next.find((b) => b.id === 0);
  if (!cue || cue.state !== 'on') throw new Error('No cue ball on the table');
  strike(cue, input.shot, table.spec, miscue ? input.seed : undefined);
  return { ...simulate(table, next), miscue };
}
