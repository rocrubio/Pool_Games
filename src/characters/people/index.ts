import type { Level } from '../../bots/level';
import type { Person } from '../person';
import { baptiste } from './baptiste';
import { gus } from './gus';
import { noor } from './noor';
import { tilly } from './tilly';
import { vesper } from './vesper';

export const REGULARS: Record<Level, Person> = {
  easy: tilly,
  fair: gus,
  medium: noor,
  strong: baptiste,
  hard: vesper,
};
