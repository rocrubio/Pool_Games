import { RECORDS, type RecordId } from '../audio/records';
import type { Game } from '../rules/types';
import {
  BUTTS,
  DEFAULT_CUE,
  INLAY_COLOURS,
  INLAYS,
  RINGS,
  SHAFTS,
  WRAPS,
  type CueDesign,
} from './cueDesign';

export type AimHelp = 1 | 2 | 3 | 4 | 5;
export type Quality = 'low' | 'medium' | 'high';

/** `house` means that every game has its own cloth. */
export const CLOTHS = {
  house: '',
  green: '#1b6b45',
  blue: '#1f5f8f',
  burgundy: '#7a2434',
  charcoal: '#4a4f55',
} as const;
export type Cloth = keyof typeof CLOTHS;

export const HOUSE_CLOTHS: Record<Game, string> = {
  '8-ball': '#0b5a78',
  '9-ball': '#4a2247',
  cutthroat: '#6a1626',
  snooker: '#0b5f38',
};
export const clothFor = (cloth: Cloth, game: Game): string => CLOTHS[cloth] || HOUSE_CLOTHS[game];

/** Cues that come with the house. */
export const HOUSE_CUES: readonly (readonly [string, CueDesign])[] = [
  ['House walnut', DEFAULT_CUE],
  [
    'Night shift',
    {
      shaft: 'honey',
      butt: 'ebony',
      inlay: 'diamonds',
      inlayColour: 'gold',
      wrap: 'black',
      rings: 'brass',
    },
  ],
  [
    'Deep end',
    {
      shaft: 'maple',
      butt: 'petrol',
      inlay: 'waves',
      inlayColour: 'sky',
      wrap: 'linen',
      rings: 'silver',
    },
  ],
  [
    'Red lamp',
    {
      shaft: 'smoke',
      butt: 'oxblood',
      inlay: 'chevrons',
      inlayColour: 'ivory',
      wrap: 'tan',
      rings: 'copper',
    },
  ],
  [
    'Blackout',
    {
      shaft: 'carbon',
      butt: 'plum',
      inlay: 'checks',
      inlayColour: 'teal',
      wrap: 'none',
      rings: 'silver',
    },
  ],
];

export interface Settings {
  /** Degrees of aim per pixel of mouse travel. */
  sensitivity: number;
  /** How many times slower the aim turns while Shift is held. */
  fineFactor: number;
  aimHelp: AimHelp;
  quality: Quality;
  cloth: Cloth;
  cue: CueDesign;
  reducedMotion: boolean;
  /** Point values printed on the snooker balls. */
  ballLabels: boolean;
  music: number;
  effects: number;
  musicMuted: boolean;
  effectsMuted: boolean;
  /** What the jukebox plays. */
  record: RecordId;
  /** Key hints at the bottom of the screen. */
  hints: boolean;
}

export const DEFAULTS: Settings = {
  sensitivity: 0.12,
  fineFactor: 8,
  aimHelp: 3,
  quality: 'medium',
  cloth: 'house',
  cue: DEFAULT_CUE,
  reducedMotion: false,
  ballLabels: false,
  music: 0.4,
  effects: 0.8,
  musicMuted: false,
  effectsMuted: false,
  record: RECORDS[0].id,
  hints: true,
};

export const LIMITS = {
  sensitivity: [0.03, 0.4],
  fineFactor: [2, 20],
  music: [0, 1],
  effects: [0, 1],
} as const;
const KEY = 'last-frame.settings';

const inRange = (v: unknown, [lo, hi]: readonly [number, number]): v is number =>
  typeof v === 'number' && v >= lo && v <= hi;

/** What the three cues of older versions look like now. */
const OLD_CUES: Record<string, CueDesign> = {
  maple: DEFAULT_CUE,
  ebony: {
    shaft: 'maple',
    butt: 'ebony',
    inlay: 'points',
    inlayColour: 'ivory',
    wrap: 'oxblood',
    rings: 'brass',
  },
  ocean: {
    shaft: 'maple',
    butt: 'petrol',
    inlay: 'points',
    inlayColour: 'gold',
    wrap: 'tan',
    rings: 'brass',
  },
};

function parseCue(v: unknown): CueDesign {
  if (typeof v === 'string' && Object.hasOwn(OLD_CUES, v)) return OLD_CUES[v]!;
  if (typeof v !== 'object' || v === null) return DEFAULT_CUE;
  const r = v as Record<string, unknown>;
  const pick = <T extends string>(key: keyof CueDesign, from: readonly T[]): T =>
    from.includes(r[key] as T) ? (r[key] as T) : (DEFAULT_CUE[key] as T);
  const keys = <T extends string>(o: Record<T, string>): T[] => Object.keys(o) as T[];
  return {
    shaft: pick('shaft', keys(SHAFTS)),
    butt: pick('butt', keys(BUTTS)),
    inlay: pick('inlay', INLAYS),
    inlayColour: pick('inlayColour', keys(INLAY_COLOURS)),
    wrap: pick('wrap', keys(WRAPS)),
    rings: pick('rings', keys(RINGS)),
  };
}

/** Accepts anything; keeps only the values that are valid. */
export function parseSettings(text: string | null): Settings {
  const s = { ...DEFAULTS };
  let raw: unknown;
  try {
    raw = JSON.parse(text ?? '{}');
  } catch {
    return s;
  }
  if (typeof raw !== 'object' || raw === null) return s;
  const r = raw as Record<string, unknown>;
  if (inRange(r.sensitivity, LIMITS.sensitivity)) s.sensitivity = r.sensitivity;
  if (inRange(r.fineFactor, LIMITS.fineFactor)) s.fineFactor = r.fineFactor;
  if ([1, 2, 3, 4, 5].includes(r.aimHelp as number)) s.aimHelp = r.aimHelp as AimHelp;
  if (['low', 'medium', 'high'].includes(r.quality as string)) s.quality = r.quality as Quality;
  if (typeof r.cloth === 'string' && Object.hasOwn(CLOTHS, r.cloth)) s.cloth = r.cloth as Cloth;
  s.cue = parseCue(r.cue);
  const record = RECORDS.find(({ id }) => id === r.record);
  if (record) s.record = record.id;
  if (inRange(r.music, LIMITS.music)) s.music = r.music;
  if (inRange(r.effects, LIMITS.effects)) s.effects = r.effects;
  for (const k of ['reducedMotion', 'ballLabels', 'musicMuted', 'effectsMuted', 'hints'] as const) {
    if (typeof r[k] === 'boolean') s[k] = r[k];
  }
  return s;
}

export function loadSettings(): Settings {
  try {
    const text = localStorage.getItem(KEY);
    const s = parseSettings(text);
    // The first time, follow what the system asks for.
    if (!text) s.reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
    return s;
  } catch {
    return { ...DEFAULTS };
  }
}

export function saveSettings(s: Settings): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    // Storage can be full or blocked; the game works without it.
  }
}
