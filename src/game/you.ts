import { DEFAULT_LOOK, parseLook, sameLook, type AvatarLook } from '../characters/look';
import { paintAvatar } from '../characters/studio';

const LOOK = 'last-frame.you';
const PICTURE = 'last-frame.portrait';
/** Goes up when the same person would be painted differently. */
const PAINT = 1;

function read(key: string): unknown {
  try {
    return JSON.parse(localStorage.getItem(key) ?? 'null');
  } catch {
    return null;
  }
}

function write(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Storage can be full or blocked; the person is then only kept until the page closes.
  }
}

let you: AvatarLook | undefined;

/** The player's own person. */
export const loadYou = (): AvatarLook => (you ??= parseLook(read(LOOK) ?? DEFAULT_LOOK));

export function saveYou(look: AvatarLook): void {
  you = parseLook(look);
  write(LOOK, you);
}

/** Two looks with the same key are the same person. */
export const lookKey = (look: AvatarLook): string => JSON.stringify(parseLook(look));

const pictures = new Map<string, Promise<string>>();
/** Enough for a full room and a few changes of clothes. */
const MOST = 12;
let queue: Promise<unknown> = Promise.resolve();

/** Head and shoulders as an image address, painted once. Empty if it cannot be painted. */
export function portraitOf(look: AvatarLook): Promise<string> {
  const key = lookKey(look);
  let picture = pictures.get(key);
  if (!picture) {
    picture = stored(key) ?? painted(look, key);
    if (pictures.size >= MOST) pictures.delete(pictures.keys().next().value!);
    pictures.set(key, picture);
  }
  return picture;
}

/** The own portrait stays from one visit to the next. */
function stored(key: string): Promise<string> | undefined {
  const p = read(PICTURE) as { v?: unknown; key?: unknown; src?: unknown } | null;
  if (p?.v !== PAINT || p.key !== key || typeof p.src !== 'string') return undefined;
  return p.src.startsWith('data:image/') ? Promise.resolve(p.src) : undefined;
}

/** One at a time, and never in the middle of a picture of the room. */
function painted(look: AvatarLook, key: string): Promise<string> {
  const job = queue.then(async () => {
    await new Promise((next) => setTimeout(next));
    try {
      const src = paintAvatar(look);
      if (sameLook(look, loadYou())) write(PICTURE, { v: PAINT, key, src });
      return src;
    } catch {
      pictures.delete(key);
      return '';
    }
  });
  queue = job;
  return job;
}
