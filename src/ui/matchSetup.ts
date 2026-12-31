import type { AimHelp } from '../game/settings';
import { BEST_OF, type BestOf, type MatchConfig } from '../rules/match';
import type { Reds } from '../rules/racks';
import type { Game } from '../rules/types';
import { h, select } from './dom';
import { lengthName } from './matchPanel';
import { AIM_LEVELS } from './practicePanel';

export interface SetupChoice {
  game: Game;
  bestOf: BestOf;
  reds: Reds;
  doubles: boolean;
  names: string[];
}

export const DEFAULT_SETUP: SetupChoice = {
  game: '8-ball',
  bestOf: 1,
  reds: 15,
  doubles: false,
  names: ['Player 1', 'Player 2', 'Player 3', 'Player 4'],
};

export const GAMES: readonly (readonly [Game, string])[] = [
  ['8-ball', '8-ball'],
  ['9-ball', '9-ball'],
  ['cutthroat', 'Cutthroat (3 players)'],
  ['snooker', 'Snooker'],
];
export const REDS: readonly (readonly [Reds, string])[] = [
  [15, '15 reds'],
  [10, '10 reds'],
  [6, '6 reds'],
];
export const lengths = (game: Game): (readonly [BestOf, string])[] =>
  BEST_OF.map((n) => [n, lengthName(game, n)] as const);

export const playersIn = (c: Pick<SetupChoice, 'game' | 'doubles'>): number =>
  c.game === 'cutthroat' ? 3 : c.doubles ? 4 : 2;

/** Seats alternate between the teams: 1 and 3 against 2 and 4. */
export function toConfig(c: SetupChoice): MatchConfig {
  const n = playersIn(c);
  const teams =
    n === 4
      ? [
          [0, 2],
          [1, 3],
        ]
      : Array.from({ length: n }, (_, i) => [i]);
  return {
    game: c.game,
    bestOf: c.bestOf,
    teams,
    ...(c.game === 'snooker' ? { reds: c.reds } : {}),
  };
}

export function matchSetup(
  last: SetupChoice,
  aimHelp: AimHelp,
  on: { start(c: SetupChoice): void; aimHelp(l: AimHelp): void; back(): void },
): HTMLElement {
  const c: SetupChoice = { ...last, names: [...last.names] };
  const inputs = c.names.map((name, i) => {
    const input = h('input', { type: 'text', maxlength: 16, value: name });
    input.addEventListener('input', () => (c.names[i] = input.value.trim() || `Player ${i + 1}`));
    return h('label', { class: 'field' }, h('span', {}, `Player ${i + 1}`), input);
  });
  const teams = h('p', { class: 'note' }, 'Players 1 and 3 play against 2 and 4.');
  const length = h('div');
  const reds = select('Reds', REDS, c.reds, (n) => (c.reds = n));
  const sides = select(
    'Players',
    [
      ['1', '1 against 1'],
      ['2', '2 against 2'],
    ],
    c.doubles ? '2' : '1',
    (v) => {
      c.doubles = v === '2';
      show();
    },
  );
  const show = () => {
    const n = playersIn(c);
    inputs.forEach((el, i) => (el.hidden = i >= n));
    teams.hidden = n !== 4;
    sides.hidden = c.game === 'cutthroat';
    reds.hidden = c.game !== 'snooker';
    length.replaceChildren(select('Length', lengths(c.game), c.bestOf, (v) => (c.bestOf = v)));
  };
  show();
  return h(
    'section',
    { class: 'panel menu', 'aria-label': 'New match' },
    h('h2', {}, 'Match on this screen'),
    select<Game>('Game', GAMES, c.game, (g) => {
      c.game = g;
      show();
    }),
    reds,
    length,
    select('Aim help', AIM_LEVELS, aimHelp, on.aimHelp),
    sides,
    teams,
    ...inputs,
    h('button', { class: 'primary', click: () => on.start(c) }, 'Start match'),
    h('button', { click: on.back }, 'Back'),
  );
}
