export const LEVELS = ['easy', 'medium', 'hard'] as const;
export type Level = (typeof LEVELS)[number];
export const LEVEL_NAMES: Record<Level, string> = { easy: 'Easy', medium: 'Medium', hard: 'Hard' };

/** "Computer (Hard)", or "Computer 2 (Hard)" when that name is taken. */
export function botName(level: Level, taken: readonly string[]): string {
  let name = `Computer (${LEVEL_NAMES[level]})`;
  for (let n = 2; taken.includes(name); n++) name = `Computer ${n} (${LEVEL_NAMES[level]})`;
  return name;
}
