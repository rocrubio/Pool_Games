import { LEVEL_NAMES, LEVELS, type Level } from '../bots/level';

/** One of the regulars who play as the computer. */
export interface Character {
  level: Level;
  name: string;
  /** 1 to 5. */
  stars: number;
  /** One or two short sentences for the card. */
  line: string;
  /** Background of the portrait card. */
  tint: string;
}

const LINES: Record<Level, [line: string, tint: string]> = {
  easy: ['Here for the music. Sometimes looks at the table.', '#7a3b52'],
  fair: ['Just off the night bus. One ball at a time, nothing fancy.', '#8a5a1f'],
  medium: ['Plays drums, plays pool, and never rushes either.', '#1f5f66'],
  strong: ['Cooks up angles. Banks it when he could just pot it.', '#46562a'],
  hard: ['City champion, a long time ago. She has not forgotten.', '#2b3568'],
};

export const ROSTER: readonly Character[] = LEVELS.map((level, i) => ({
  level,
  name: LEVEL_NAMES[level],
  stars: i + 1,
  line: LINES[level][0],
  tint: LINES[level][1],
}));
