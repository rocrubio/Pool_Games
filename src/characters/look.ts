/** What a player looks like. Plain data: saved, and sent to the others in a room. */
export const SKINS = {
  porcelain: '#f2c9a8',
  sand: '#dfa57c',
  honey: '#c48a5e',
  bronze: '#9a623f',
  cocoa: '#6d432c',
  ebony: '#4a2d20',
} as const;
export const HAIR_COLOURS = {
  black: '#211a1a',
  brown: '#57351f',
  chestnut: '#87431f',
  copper: '#b9551c',
  blond: '#cfa04e',
  silver: '#bdbcc2',
  teal: '#1c7f83',
  rose: '#c4567c',
} as const;
export const EYE_COLOURS = {
  hazel: '#7a5524',
  brown: '#4c2a14',
  green: '#3c7a4a',
  blue: '#3f79ab',
  grey: '#7d8a94',
} as const;
export const CLOTHES = {
  ivory: '#e9dfcc',
  charcoal: '#34343b',
  navy: '#243a63',
  teal: '#14686b',
  forest: '#2f5f3c',
  mustard: '#c98d22',
  rust: '#a8452a',
  plum: '#5f2f5c',
  sky: '#6d9fc2',
} as const;
export const HAIRS = [
  'none',
  'crop',
  'swept',
  'curls',
  'afro',
  'bob',
  'bun',
  'tail',
  'beanie',
] as const;
export const FACES = ['round', 'oval', 'square'] as const;
export const BEARDS = ['none', 'stubble', 'moustache', 'full'] as const;
export const GLASSES = ['none', 'round', 'square'] as const;
export const BUILDS = ['slim', 'medium', 'broad', 'curvy'] as const;
export const HEIGHTS = ['short', 'medium', 'tall'] as const;
export const TOPS = ['tee', 'shirt', 'jumper', 'waistcoat', 'hoodie'] as const;

export interface AvatarLook {
  skin: keyof typeof SKINS;
  face: (typeof FACES)[number];
  eyes: keyof typeof EYE_COLOURS;
  hair: (typeof HAIRS)[number];
  hairColour: keyof typeof HAIR_COLOURS;
  beard: (typeof BEARDS)[number];
  glasses: (typeof GLASSES)[number];
  build: (typeof BUILDS)[number];
  height: (typeof HEIGHTS)[number];
  top: (typeof TOPS)[number];
  topColour: keyof typeof CLOTHES;
  trousers: keyof typeof CLOTHES;
  shoes: keyof typeof CLOTHES;
}

export const DEFAULT_LOOK: AvatarLook = {
  skin: 'sand',
  face: 'oval',
  eyes: 'hazel',
  hair: 'crop',
  hairColour: 'brown',
  beard: 'none',
  glasses: 'none',
  build: 'medium',
  height: 'medium',
  top: 'shirt',
  topColour: 'teal',
  trousers: 'charcoal',
  shoes: 'rust',
};

const keys = (o: object): string[] => Object.keys(o);
const CHOICES: Record<keyof AvatarLook, readonly string[]> = {
  skin: keys(SKINS),
  face: FACES,
  eyes: keys(EYE_COLOURS),
  hair: HAIRS,
  hairColour: keys(HAIR_COLOURS),
  beard: BEARDS,
  glasses: GLASSES,
  build: BUILDS,
  height: HEIGHTS,
  top: TOPS,
  topColour: keys(CLOTHES),
  trousers: keys(CLOTHES),
  shoes: keys(CLOTHES),
};

/** Accepts anything; keeps only the values that exist. */
export function parseLook(v: unknown): AvatarLook {
  const raw = (typeof v === 'object' && v !== null ? v : {}) as Record<string, unknown>;
  const out: Record<string, string> = { ...DEFAULT_LOOK };
  for (const [k, list] of Object.entries(CHOICES)) {
    const x = raw[k];
    if (typeof x === 'string' && list.includes(x)) out[k] = x;
  }
  return out as unknown as AvatarLook;
}

/** A surprise. `random` gives numbers from 0 up to 1. */
export function randomLook(random: () => number): AvatarLook {
  const out: Record<string, string> = {};
  for (const [k, list] of Object.entries(CHOICES))
    out[k] = list[Math.floor(random() * list.length)]!;
  return out as unknown as AvatarLook;
}

export const sameLook = (a: AvatarLook, b: AvatarLook): boolean =>
  (Object.keys(CHOICES) as (keyof AvatarLook)[]).every((k) => a[k] === b[k]);

export const HEIGHT: Record<AvatarLook['height'], number> = { short: 0.94, medium: 1, tall: 1.06 };
