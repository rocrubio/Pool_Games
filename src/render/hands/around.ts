import type { Object3D } from 'three';
import type { Table } from '../../physics/table';

/** What the bridge hand and the cue have to keep clear of: the table in play and its balls. */
export const around: {
  table: Table | undefined;
  railTop: number;
  /** Balls carry their number in `userData.id`. */
  balls: readonly Object3D[];
  radius: number;
} = { table: undefined, railTop: 0.042, balls: [], radius: 0.0286 };
