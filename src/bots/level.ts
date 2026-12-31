/** Weakest to strongest. Each level is one of the regulars in `characters/roster.ts`. */
export const LEVELS = ['easy', 'fair', 'medium', 'strong', 'hard'] as const;
export type Level = (typeof LEVELS)[number];
export const LEVEL_NAMES: Record<Level, string> = {
  easy: 'Tilly',
  fair: 'Gus',
  medium: 'Noor',
  strong: 'Baptiste',
  hard: 'Vesper',
};

/** "Vesper", or "Vesper 2" when that name is taken. */
export function botName(level: Level, taken: readonly string[]): string {
  let name = LEVEL_NAMES[level];
  for (let n = 2; taken.includes(name); n++) name = `${LEVEL_NAMES[level]} ${n}`;
  return name;
}
