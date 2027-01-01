import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_LOOK, type AvatarLook } from '../../src/characters/look';

const paint = vi.hoisted(() => vi.fn((look: { hair: string }) => `data:image/webp;${look.hair}`));
vi.mock('../../src/characters/studio', () => ({ paintAvatar: paint }));

let saved: Map<string, string>;
const fresh = async () => {
  vi.resetModules();
  return import('../../src/game/you');
};

beforeEach(() => {
  paint.mockClear();
  saved = new Map();
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => saved.get(k) ?? null,
    setItem: (k: string, v: string) => void saved.set(k, v),
  });
});
afterEach(() => vi.unstubAllGlobals());

const other: AvatarLook = { ...DEFAULT_LOOK, hair: 'afro', topColour: 'plum' };

describe('your own person', () => {
  it('is somebody from the start and comes back after a reload', async () => {
    const first = await fresh();
    expect(first.loadYou()).toEqual(DEFAULT_LOOK);
    first.saveYou(other);
    expect(first.loadYou()).toEqual(other);
    expect((await fresh()).loadYou()).toEqual(other);
  });

  it('keeps what is valid of a damaged look', async () => {
    saved.set('last-frame.you', '{"hair":"afro","skin":"glass"}');
    expect((await fresh()).loadYou()).toEqual({ ...DEFAULT_LOOK, hair: 'afro' });
    saved.set('last-frame.you', '{');
    expect((await fresh()).loadYou()).toEqual(DEFAULT_LOOK);
  });

  it('works without storage', async () => {
    vi.stubGlobal('localStorage', undefined);
    const you = await fresh();
    you.saveYou(other);
    expect(you.loadYou()).toEqual(other);
  });

  it('paints a portrait once, and keeps your own for the next visit', async () => {
    const you = await fresh();
    you.saveYou(other);
    expect(await you.portraitOf(other)).toBe('data:image/webp;afro');
    await you.portraitOf({ ...other });
    await you.portraitOf(DEFAULT_LOOK);
    expect(paint).toHaveBeenCalledTimes(2);
    expect(await (await fresh()).portraitOf(other)).toBe('data:image/webp;afro');
    expect(paint).toHaveBeenCalledTimes(2);
  });

  it('gives nothing when painting fails, and tries again the next time', async () => {
    const you = await fresh();
    paint.mockImplementationOnce(() => {
      throw new Error('no graphics');
    });
    expect(await you.portraitOf(other)).toBe('');
    expect(await you.portraitOf(other)).toBe('data:image/webp;afro');
  });
});
