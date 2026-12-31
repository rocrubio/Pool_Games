import type { Sound } from '../audio/sound';

/** What each moment outside the physics sounds like: effect and loudness. */
const SOUNDS = {
  hover: ['tick', 0.3],
  select: ['select', 1],
  back: ['back', 1],
  card: ['card', 1],
  whoosh: ['whoosh', 1],
  place: ['place', 1],
  chalk: ['chalk', 0.8],
} as const satisfies Record<string, readonly [Parameters<Sound['play']>[0], number]>;
export type UiSound = keyof typeof SOUNDS;

export function uiSound(sound: Sound, what: UiSound): void {
  const [effect, gain] = SOUNDS[what];
  sound.play(effect, gain);
}
