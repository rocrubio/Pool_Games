import type { Sound } from '../audio/sound';

/** What each moment outside the physics sounds like: effect and loudness. */
const SOUNDS = {
  hover: ['tick', 0.08],
  select: ['tick', 0.3],
  back: ['tick', 0.2],
  card: ['tick', 0.35],
  whoosh: ['tick', 0],
  place: ['tick', 0.4],
  /** Our side did well, or badly. */
  cheer: ['tick', 0],
  aww: ['tick', 0],
} as const satisfies Record<string, readonly [Parameters<Sound['play']>[0], number]>;
export type UiSound = keyof typeof SOUNDS;

export function uiSound(sound: Sound, what: UiSound): void {
  const [effect, gain] = SOUNDS[what];
  sound.play(effect, gain);
}
