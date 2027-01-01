import { describe, expect, test } from 'vitest';
import { blurFor, Concentration, drinkOf, DRINKS, feeling } from '../../src/game/drinks';

describe('drinks', () => {
  test('every drink has its own name, and there is something without alcohol', () => {
    expect(new Set(DRINKS.map((d) => d.id)).size).toBe(DRINKS.length);
    expect(new Set(DRINKS.map((d) => d.name)).size).toBe(DRINKS.length);
    expect(DRINKS.some((d) => d.strength === 0)).toBe(true);
    for (const d of DRINKS) expect(drinkOf(d.id)).toBe(d);
  });

  test('a drink comes on slowly and wears off', () => {
    const c = new Concentration();
    expect(c.level(0)).toBe(0);
    c.drink('whisky', 10);
    expect(c.level(10)).toBe(0);
    expect(c.level(16)).toBeGreaterThan(0);
    const full = c.level(22);
    expect(full).toBeCloseTo(0.3, 5);
    expect(c.level(140)).toBeLessThan(full);
    expect(c.level(600)).toBe(0);
  });

  test('drinks add up, but never beyond 1', () => {
    const c = new Concentration();
    c.drink('beer', 0);
    c.drink('beer', 0);
    expect(c.level(12)).toBeCloseTo(0.36, 5);
    for (let i = 0; i < 9; i++) c.drink('blue-chalk', 12);
    expect(c.level(30)).toBe(1);
  });

  test('water and coffee clear the head sooner, and never cloud it', () => {
    const [none, water, coffee] = [0, 1, 2].map(() => new Concentration());
    for (const c of [none!, water!, coffee!]) c.drink('whisky', 0);
    water!.drink('water', 30);
    coffee!.drink('coffee', 30);
    expect(water!.level(60)).toBeLessThan(none!.level(60));
    expect(coffee!.level(60)).toBeLessThan(water!.level(60));
    const sober = new Concentration();
    sober.drink('coffee', 0);
    expect(sober.level(20)).toBe(0);
  });

  test('the glass empties and is put away', () => {
    const c = new Concentration();
    expect(c.glass(0)).toBeUndefined();
    c.drink('beer', 0);
    c.drink('water', 5);
    expect(c.glass(6)).toBe('water');
    expect(c.left(5)).toBe(1);
    expect(c.left(80)).toBeLessThan(0.6);
    expect(c.glass(400)).toBeUndefined();
    expect(c.left(400)).toBe(0);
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
