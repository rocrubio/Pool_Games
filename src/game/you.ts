import { DEFAULT_LOOK, parseLook, type AvatarLook } from '../characters/look';

// Stands in until the "You" panel is built: the real file replaces this one.

const KEY = 'last-frame.look';

export function loadYou(): AvatarLook {
  try {
    return parseLook(JSON.parse(localStorage.getItem(KEY) ?? 'null'));
  } catch {
    return DEFAULT_LOOK;
  }
}

export function saveYou(look: AvatarLook): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(look));
  } catch {
    // Storage can be full or blocked; only the look is lost.
  }
}

const pictures = new Map<string, Promise<string>>();

export function portraitOf(look: AvatarLook): Promise<string> {
  const key = JSON.stringify(look);
  let picture = pictures.get(key);
  if (!picture) {
    picture = import('../characters/studio').then((s) => s.paintAvatar(look));
    pictures.set(key, picture);
  }
  return picture;
}
