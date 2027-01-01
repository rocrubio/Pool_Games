import { ATTACK, DEFENCE, KEEPER, MIDFIELD, type Role } from './config';
import type { BarKey } from './types';

export interface KeyBinding {
  /** Left out for Space, which counts for every bar of the player. */
  role?: Role;
  key: Exclude<BarKey, 'fine'>;
}

const row = (role: Role, up: string, shoot: string, down: string): [string, KeyBinding][] => [
  [up, { role, key: 'up' }],
  [shoot, { role, key: 'shoot' }],
  [down, { role, key: 'down' }],
];

/** By `KeyboardEvent.code`. The same for both sides: "up" is away from the player. */
export const FOOSBALL_KEYS: Readonly<Record<string, KeyBinding>> = Object.fromEntries([
  ['Space', { key: 'tilt' }] satisfies [string, KeyBinding],
  ...row(KEEPER, 'KeyQ', 'KeyW', 'KeyE'),
  ...row(DEFENCE, 'KeyU', 'KeyI', 'KeyO'),
  ...row(MIDFIELD, 'KeyA', 'KeyS', 'KeyD'),
  ...row(ATTACK, 'KeyJ', 'KeyK', 'KeyL'),
]);
