export type AimHelp = 1 | 2 | 3 | 4 | 5;
export type Quality = 'low' | 'medium' | 'high';

export const CLOTHS = {
  green: '#1b6b45',
  blue: '#1f5f8f',
  burgundy: '#7a2434',
  charcoal: '#4a4f55',
} as const;
export type Cloth = keyof typeof CLOTHS;

export const CUES = {
  maple: { shaft: '#e2c592', butt: '#5a2d18', wrap: '#1c1a19' },
  ebony: { shaft: '#dcc7a0', butt: '#1d1716', wrap: '#7b2f2a' },
  ocean: { shaft: '#e6d3ab', butt: '#17404a', wrap: '#d6b25e' },
} as const;
export type CueStyle = keyof typeof CUES;

export interface Settings {
  /** Degrees of aim per pixel of mouse travel. */
  sensitivity: number;
  /** How many times slower the aim turns while Shift is held. */
  fineFactor: number;
  aimHelp: AimHelp;
  quality: Quality;
  cloth: Cloth;
  cue: CueStyle;
  reducedMotion: boolean;
  /** Point values printed on the snooker balls. */
  ballLabels: boolean;
  music: number;
  effects: number;
  musicMuted: boolean;
  effectsMuted: boolean;
}

export const DEFAULTS: Settings = {
  sensitivity: 0.12,
  fineFactor: 8,
  aimHelp: 3,
  quality: 'medium',
  cloth: 'green',
  cue: 'maple',
  reducedMotion: false,
  ballLabels: false,
  music: 0.4,
  effects: 0.8,
  musicMuted: false,
  effectsMuted: false,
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
  if (typeof r.cue === 'string' && Object.hasOwn(CUES, r.cue)) s.cue = r.cue as CueStyle;
  if (inRange(r.music, LIMITS.music)) s.music = r.music;
  if (inRange(r.effects, LIMITS.effects)) s.effects = r.effects;
  for (const k of ['reducedMotion', 'ballLabels', 'musicMuted', 'effectsMuted'] as const) {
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
