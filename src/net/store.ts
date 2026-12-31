import { cleanText, NAME_LENGTH, PROTOCOL } from './protocol';
import type { SavedRoom } from './hostRoom';

const HOST = 'last-frame.host';
const TOKEN = 'last-frame.token';
const NAME = 'last-frame.name';

function read(key: string): unknown {
  try {
    return JSON.parse(localStorage.getItem(key) ?? 'null');
  } catch {
    return null;
  }
}

function write(key: string, value: unknown): void {
  try {
    if (value === undefined) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Storage can be full or blocked; only rejoining after a reload is lost.
  }
}

/** The room this browser was hosting, if the saved copy still makes sense. */
export function loadHost(): SavedRoom | undefined {
  const s = read(HOST) as SavedRoom | null;
  try {
    if (s?.v !== PROTOCOL || !isCode(s.code)) return undefined;
    if (!Array.isArray(s.members) || !s.members.some((m) => m.host)) return undefined;
    if (!Array.isArray(s.seats) || !s.setup.game) return undefined;
    if (s.players) {
      const { match, tips } = s.snap!;
      const seats = match.config.teams.flat().length;
      if (tips.length !== seats || s.players.length !== seats) return undefined;
      if (!match.balls.some((b) => b.id === 0) || !match.frame.phase) return undefined;
    }
    return s;
  } catch {
    return undefined;
  }
}
export const saveHost = (s: SavedRoom | undefined): void => write(HOST, s);

/** Proves to a room that this is the same guest as before. */
export function loadToken(code: string): string | undefined {
  const t = read(TOKEN) as { code?: unknown; token?: unknown } | null;
  return t?.code === code && typeof t.token === 'string' ? t.token : undefined;
}
export const saveToken = (code: string, token: string): void => write(TOKEN, { code, token });

export const loadName = (): string => cleanText(read(NAME), NAME_LENGTH);
export const saveName = (name: string): void => write(NAME, name);

/** Letters and digits that are hard to mix up when read aloud. */
const ALPHABET = 'ABCDEFGHJKMNPQRSTVWXYZ23456789';
const CODE_LENGTH = 6;

export function newCode(): string {
  let code = '';
  while (code.length < CODE_LENGTH) {
    const [n] = crypto.getRandomValues(new Uint8Array(1));
    // Values past the last full round would favour the first letters.
    if (n! < 240) code += ALPHABET[n! % ALPHABET.length];
  }
  return code;
}

export const isCode = (s: unknown): s is string =>
  typeof s === 'string' && s.length === CODE_LENGTH && [...s].every((c) => ALPHABET.includes(c));

/** Accepts a code or a whole link. */
export function readCode(text: string): string | undefined {
  const code = (/room=([a-z0-9]+)/i.exec(text)?.[1] ?? text).replace(/[\s-]/g, '').toUpperCase();
  return isCode(code) ? code : undefined;
}

export function newToken(): string {
  return [...crypto.getRandomValues(new Uint8Array(16))]
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

let release: (() => void) | undefined;
/** Only one tab of a browser may host. True if this tab has (or gets) that right. */
export async function holdHost(): Promise<boolean> {
  if (release || !('locks' in navigator)) return true;
  return new Promise((resolve) => {
    void navigator.locks.request('last-frame.host', { ifAvailable: true }, (lock) => {
      resolve(!!lock);
      return lock ? new Promise<void>((done) => (release = done)) : undefined;
    });
  });
}
export function releaseHost(): void {
  release?.();
  release = undefined;
}
