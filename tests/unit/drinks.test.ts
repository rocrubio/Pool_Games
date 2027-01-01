import { describe, expect, test } from 'vitest';
import {
  blurFor,
  CLEAR_AFTER,
  Concentration,
  Drinking,
  drinkOf,
  DRINKS,
  feeling,
  isDrink,
  MOST_STANDING,
  SIPS,
  type DrinkId,
} from '../../src/game/drinks';
import {
  ARM,
  BLOCKS,
  freeSpot,
  onSurface,
  SLOTS,
  SURFACES,
  TABLES,
} from '../../src/render/room/plan';

/** A whole glass at once. */
const down = (c: Concentration, id: DrinkId, now: number): void => {
  for (let i = 0; i < SIPS; i++) c.sip(id, now);
};

describe('drinks', () => {
  test('every drink has its own name, and there is something without alcohol', () => {
    expect(new Set(DRINKS.map((d) => d.id)).size).toBe(DRINKS.length);
    expect(new Set(DRINKS.map((d) => d.name)).size).toBe(DRINKS.length);
    expect(DRINKS.some((d) => d.strength === 0)).toBe(true);
    for (const d of DRINKS) expect(drinkOf(d.id)).toBe(d);
    expect(isDrink('beer')).toBe(true);
    for (const v of ['mead', '', 7, null, 'toString']) expect(isDrink(v)).toBe(false);
  });

  test('a drink comes on within seconds and wears off over minutes', () => {
    const c = new Concentration();
    expect(c.level(0)).toBe(0);
    down(c, 'whisky', 10);
    expect(c.level(10)).toBe(0);
    expect(c.level(16)).toBeGreaterThan(0);
    const full = c.level(22);
    expect(full).toBeCloseTo(0.3, 5);
    expect(c.level(140)).toBeLessThan(full);
    expect(c.level(600)).toBe(0);
  });

  test('one sip is a sixth of the drink', () => {
    const c = new Concentration();
    c.sip('whisky', 0);
    expect(c.level(12)).toBeCloseTo(0.3 / 6, 5);
  });

  test('one beer is slight and three cocktails are strong', () => {
    const [beer, three] = [new Concentration(), new Concentration()];
    down(beer, 'beer', 0);
    for (const id of ['double-kiss', 'long-pot', 'blue-chalk'] as const) down(three, id, 0);
    expect(beer.level(12)).toBeLessThan(0.2);
    expect(three.level(12)).toBe(1);
  });

  test('water and coffee clear the head sooner, and never cloud it', () => {
    const [none, water, coffee] = [0, 1, 2].map(() => new Concentration());
    for (const c of [none!, water!, coffee!]) down(c, 'whisky', 0);
    down(water!, 'water', 30);
    down(coffee!, 'coffee', 30);
    expect(water!.level(60)).toBeLessThan(none!.level(60));
    expect(coffee!.level(60)).toBeLessThan(water!.level(60));
    const sober = new Concentration();
    down(sober, 'coffee', 0);
    expect(sober.level(20)).toBe(0);
  });

  test('blur grows with the level, is off when sober and stays playable', () => {
    expect(blurFor(0)).toBe(0);
    expect(blurFor(0.02)).toBe(0);
    let last = 0;
    for (let l = 0.05; l <= 1; l += 0.05) {
      expect(blurFor(l)).toBeGreaterThan(last);
      last = blurFor(l);
    }
    expect(blurFor(5)).toBeLessThan(5);
  });

  test('says how you feel', () => {
    expect(feeling(0)).toBe('Clear-headed');
    expect(new Set([0, 0.1, 0.3, 0.6, 0.9].map(feeling)).size).toBe(5);
  });
});

describe('the glasses', () => {
  const spot = { x: 1, y: 0.3, z: 2 };

  test('a glass is drunk sip by sip and nothing is drunk by itself', () => {
    const d = new Drinking();
    expect(d.sip(0)).toBe(false);
    d.order('beer');
    expect(d.hand).toEqual({ id: 'beer', sips: 6 });
    expect(d.level(500)).toBe(0);
    for (let i = 0; i < SIPS; i++) expect(d.sip(1)).toBe(true);
    expect(d.sip(1)).toBe(false);
    expect(d.hand).toEqual({ id: 'beer', sips: 0 });
    expect(d.level(13)).toBeCloseTo(0.18, 5);
  });

  test('a glass stays where it is put, with what is left, until it is picked up', () => {
    const d = new Drinking();
    d.order('whisky');
    d.sip(0);
    d.putDown(spot, 10);
    expect(d.hand).toBeUndefined();
    expect(d.standing).toMatchObject([{ id: 'whisky', sips: 5, ...spot }]);
    expect(d.tidy(1e6)).toBe(false);
    d.pickUp(d.standing[0]!.key);
    expect(d.hand).toEqual({ id: 'whisky', sips: 5 });
    expect(d.standing).toEqual([]);
  });

  test('a new order replaces the glass in the hand, and a full hand picks nothing up', () => {
    const d = new Drinking();
    d.order('beer');
    d.putDown(spot, 0);
    d.order('water');
    d.order('coffee');
    d.pickUp(d.standing[0]!.key);
    expect(d.hand).toEqual({ id: 'coffee', sips: 6 });
    expect(d.standing).toHaveLength(1);
  });

  test('an empty glass is cleared a minute after it was put down', () => {
    const d = new Drinking();
    d.order('beer');
    for (let i = 0; i < SIPS; i++) d.sip(0);
    d.putDown(spot, 100);
    expect(d.tidy(100 + CLEAR_AFTER - 1)).toBe(false);
    expect(d.tidy(100 + CLEAR_AFTER)).toBe(true);
    expect(d.standing).toEqual([]);
  });

  test('only so many of them stand about', () => {
    const d = new Drinking();
    for (let i = 0; i < MOST_STANDING + 3; i++) {
      d.order('beer');
      d.putDown(spot, i);
    }
    expect(d.standing).toHaveLength(MOST_STANDING);
  });
});

describe('where a glass can stand', () => {
  test('never on a game table', () => {
    for (const s of SLOTS) {
      const t = TABLES[s];
      expect(onSurface({ x: t.x, y: 0, z: t.z })).toBe(false);
      expect(freeSpot({ x: t.x, z: t.z + t.hz + 0.3 }, [])?.y ?? 1).not.toBeCloseTo(0, 2);
    }
    expect(onSurface({ x: 0, y: 5, z: 0 })).toBe(false);
  });

  test('every top can be reached from somewhere free, and several glasses find room', () => {
    for (const s of SURFACES) {
      const [x, z] = 'r' in s ? [s.x, s.z] : [(s.west + s.east) / 2, (s.north + s.south) / 2];
      const stand = [
        [0.6, 0],
        [-0.6, 0],
        [0, 0.6],
        [0, -0.6],
      ]
        .map(([dx, dz]) => ({ x: x + dx!, z: z + dz! }))
        .find((p) =>
          BLOCKS.every((b) => Math.abs(p.x - b.x) > b.hx || Math.abs(p.z - b.z) > b.hz),
        )!;
      const first = freeSpot(stand, [])!;
      expect(onSurface(first)).toBe(true);
      expect(Math.hypot(first.x - stand.x, first.z - stand.z)).toBeLessThanOrEqual(ARM);
      const second = freeSpot(stand, [first])!;
      expect(Math.hypot(second.x - first.x, second.z - first.z)).toBeGreaterThan(0.08);
    }
  });

  test('there is nowhere in the middle of the floor', () => {
    expect(freeSpot({ x: -2, z: 1.5 }, [])).toBeUndefined();
  });
});
