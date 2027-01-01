/** The glasses behind the bar. */
export type Glass = 'pint' | 'wine' | 'tumbler' | 'coupe' | 'highball' | 'mug';

interface Pour {
  id: string;
  name: string;
  /** What is in it. */
  text: string;
  /** How far it clouds the head, 0 to 1. Below zero it clears it. */
  strength: number;
  glass: Glass;
  colour: string;
}

export const DRINKS = [
  {
    id: 'beer',
    name: 'Draught beer',
    text: 'Cold, from the second tap',
    strength: 0.18,
    glass: 'pint',
    colour: '#d48a1c',
  },
  {
    id: 'red-wine',
    name: 'Red wine',
    text: 'Dark fruit and a little oak',
    strength: 0.22,
    glass: 'wine',
    colour: '#7a1020',
  },
  {
    id: 'white-wine',
    name: 'White wine',
    text: 'Dry, with green apple',
    strength: 0.22,
    glass: 'wine',
    colour: '#e6cf78',
  },
  {
    id: 'whisky',
    name: 'Whisky',
    text: 'Smoky, no ice',
    strength: 0.3,
    glass: 'tumbler',
    colour: '#b8641a',
  },
  {
    id: 'double-kiss',
    name: 'Double Kiss',
    text: 'Gin, cherry, lemon',
    strength: 0.38,
    glass: 'coupe',
    colour: '#c8304a',
  },
  {
    id: 'green-baize',
    name: 'Green Baize',
    text: 'Gin, mint, cucumber',
    strength: 0.38,
    glass: 'coupe',
    colour: '#5aa34a',
  },
  {
    id: 'long-pot',
    name: 'Long Pot',
    text: 'Rum, lime, ginger beer',
    strength: 0.36,
    glass: 'highball',
    colour: '#e0902c',
  },
  {
    id: 'blue-chalk',
    name: 'Blue Chalk',
    text: 'Vodka, orange peel, coconut',
    strength: 0.4,
    glass: 'highball',
    colour: '#3f8fd0',
  },
  {
    id: 'ginger-beer',
    name: 'Ginger beer',
    text: 'No alcohol',
    strength: 0,
    glass: 'highball',
    colour: '#dcb35a',
  },
  {
    id: 'water',
    name: 'Water',
    text: 'Clears the head',
    strength: -0.12,
    glass: 'highball',
    colour: '#bcd8e0',
  },
  {
    id: 'coffee',
    name: 'Coffee',
    text: 'Wakes you up',
    strength: -0.3,
    glass: 'mug',
    colour: '#2c150b',
  },
] as const satisfies readonly Pour[];

export type DrinkId = (typeof DRINKS)[number]['id'];
export interface Drink extends Pour {
  id: DrinkId;
}
export const drinkOf = (id: DrinkId): Drink => DRINKS.find((d) => d.id === id)!;

export const isDrink = (v: unknown): v is DrinkId => DRINKS.some((d) => d.id === v);

/** A full glass holds this many sips. */
export const SIPS = 6;
/** A glass and what is left in it. */
export interface Held {
  id: DrinkId;
  sips: number;
}
/** A glass that stands somewhere in the room, in room coordinates. */
export interface Standing extends Held {
  x: number;
  y: number;
  z: number;
}
/** Seconds an empty glass stands before it is cleared away. */
export const CLEAR_AFTER = 60;
/** More than this many of somebody's glasses do not stand about; the oldest goes. */
export const MOST_STANDING = 8;

/** Seconds until a sip is felt in full and until it is gone again. */
const RISE = 12;
const WEAR = 260;
/** Seconds of sobering up that one unit of clearing is worth, and how long they take. */
const CLEARS = 400;
const CLEARING = 15;

const smooth = (t: number): number => {
  const x = Math.min(1, Math.max(0, t));
  return x * x * (3 - 2 * x);
};

/** How clear the player's head is. All times are in seconds and come from the caller. */
export class Concentration {
  private had: { strength: number; at: number }[] = [];

  /** One sip is a sixth of the drink, for better or for worse. */
  sip(id: DrinkId, now: number): void {
    this.had = this.had.filter((d) => now - d.at < WEAR + RISE);
    this.had.push({ strength: drinkOf(id).strength / SIPS, at: now });
  }

  /** 0 is clear, 1 is as bad as it gets. */
  level(now: number): number {
    let sum = 0;
    for (const d of this.had) {
      if (d.strength <= 0 || now < d.at) continue;
      // Water and coffee make the time since the drink pass faster.
      const cleared = this.had
        .filter((c) => c.strength < 0 && c.at >= d.at)
        .reduce((s, c) => s - c.strength * CLEARS * smooth((now - c.at) / CLEARING), 0);
      const since = now - d.at;
      const worn = Math.max(0, since - RISE + cleared) / WEAR;
      sum += d.strength * smooth(since / RISE) * Math.max(0, 1 - worn);
    }
    return Math.min(1, sum);
  }
}

/** The player's glasses: the one in the hand, those put down, and what they did to the head. */
export class Drinking {
  hand: Held | undefined;
  private shelf: (Standing & { key: number; since: number })[] = [];
  private last = 0;
  private readonly head = new Concentration();

  /** The glasses that stand about. `key` tells one from another for as long as it stands. */
  get standing(): readonly (Standing & { key: number })[] {
    return this.shelf;
  }

  level(now: number): number {
    return this.head.level(now);
  }

  /** A new glass, in place of the one in the hand. */
  order(id: DrinkId): void {
    this.hand = { id, sips: SIPS };
  }

  /** False if there is nothing left to drink. */
  sip(now: number): boolean {
    const { hand } = this;
    if (!hand?.sips) return false;
    this.hand = { id: hand.id, sips: hand.sips - 1 };
    this.head.sip(hand.id, now);
    return true;
  }

  putDown(spot: { x: number; y: number; z: number }, now: number): void {
    if (!this.hand) return;
    const { x, y, z } = spot;
    this.shelf.push({ ...this.hand, x, y, z, key: ++this.last, since: now });
    if (this.shelf.length > MOST_STANDING) this.shelf.shift();
    this.hand = undefined;
  }

  pickUp(key: number): void {
    const glass = this.shelf.find((g) => g.key === key);
    if (!glass || this.hand) return;
    this.hand = { id: glass.id, sips: glass.sips };
    this.shelf = this.shelf.filter((g) => g !== glass);
  }

  /** Somebody clears the empty ones away after a while. True if one went. */
  tidy(now: number): boolean {
    const left = this.shelf.filter((g) => g.sips > 0 || now - g.since < CLEAR_AFTER);
    const went = left.length < this.shelf.length;
    if (went) this.shelf = left;
    return went;
  }
}

/** How much the picture blurs while lining up, in CSS pixels on a screen 1080 pixels high. */
export const blurFor = (level: number): number =>
  level < 0.04 ? 0 : 0.5 + 3.3 * Math.min(1, level) ** 1.15;

/** One line about how you feel. */
export function feeling(level: number): string {
  if (level < 0.04) return 'Clear-headed';
  if (level < 0.2) return 'Nicely relaxed';
  if (level < 0.45) return 'A bit blurry';
  if (level < 0.75) return 'The balls have soft edges';
  return 'Which of the two cue balls is it?';
}
