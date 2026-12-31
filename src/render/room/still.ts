import type { Group } from 'three';
import { staticTable } from '../table';
import { TABLES, type Slot } from './plan';

/** A table nobody plays on, with its balls racked. */
export function buildStill(slot: Slot): Group {
  const { kind, cloth, x, z } = TABLES[slot];
  const rack = slot === 'snooker' ? 'snooker' : slot === 'nine' ? '9-ball' : '8-ball';
  const g = staticTable(kind, cloth, rack);
  g.position.set(x, 0, z);
  g.traverse((o) => {
    o.updateMatrix();
    o.matrixAutoUpdate = false;
  });
  return g;
}
