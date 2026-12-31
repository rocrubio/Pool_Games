import type { AimHelp } from '../game/settings';
import { BEST_OF, type BestOf, type MatchConfig } from '../rules/match';
import type { PoolGame } from '../rules/types';
import { AIM_LEVELS } from './practicePanel';
import { h, select } from './dom';

export interface SetupChoice {
  game: PoolGame;
  bestOf: BestOf;
  doubles: boolean;
  names: string[];
}

export const DEFAULT_SETUP: SetupChoice = {
  game: '8-ball',
  bestOf: 1,
  doubles: false,
  names: ['Player 1', 'Player 2', 'Player 3', 'Player 4'],
};

/** Seats alternate between the teams: 1 and 3 against 2 and 4. */
export const toConfig = (c: SetupChoice): MatchConfig => ({
  game: c.game,
  bestOf: c.bestOf,
  teams: c.doubles
    ? [
        [0, 2],
        [1, 3],
      ]
    : [[0], [1]],
});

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
  const show = () => {
    inputs[2]!.hidden = inputs[3]!.hidden = teams.hidden = !c.doubles;
  };
  show();
  return h(
    'section',
    { class: 'panel menu', 'aria-label': 'New match' },
    h('h2', {}, 'Match on this screen'),
    select<PoolGame>(
      'Game',
      [
        ['8-ball', '8-ball'],
        ['9-ball', '9-ball'],
      ],
      c.game,
      (g) => (c.game = g),
    ),
    select(
      'Length',
      BEST_OF.map((n) => [n, n === 1 ? '1 frame' : `Best of ${n}`] as const),
      c.bestOf,
      (n) => (c.bestOf = n),
    ),
    select('Aim help', AIM_LEVELS, aimHelp, on.aimHelp),
    select(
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
    ),
    teams,
    ...inputs,
    h('button', { class: 'primary', click: () => on.start(c) }, 'Start match'),
    h('button', { click: on.back }, 'Back'),
  );
}
