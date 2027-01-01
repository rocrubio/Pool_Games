/* Choosing a match of darts or foosball and who to play: a sheet like that of the tables. */
import { LEVELS, type Level } from '../bots/level';
import type { AvatarLook } from '../characters/look';
import type { KeptSummary } from '../game/keptGames';
import { DARTS_ROOM_GAMES, type SideKind } from '../net/side';
import { DARTS_NAMES } from './dartsHud';
import { h, segmented, sure, title, type Options } from './dom';
import { character, difficulty, difficultyName, face, personFace } from './face';
import { chooseBot, mySeat, sideBots, sideNames, type SideChoice } from './sideSetup';
import { ago } from './roomWords';

export interface SidePickerState {
  you: { look: AvatarLook; name: string };
  kept?: KeptSummary | undefined;
}

export interface SidePickerActions {
  resume(): void;
  drop(): void;
  you(): void;
  change(c: SideChoice): void;
  start(): void;
  online(): void;
  practise(): void;
  rules(): void;
  back(): void;
  sound(kind: 'card' | 'select'): void;
}

const LINES: Record<SideKind, string> = {
  darts: 'Three darts, and the sums in your head.',
  foosball: 'Four bars, twelve keys and no spinning.',
};

const GAMES: Options<(typeof DARTS_ROOM_GAMES)[number]> = DARTS_ROOM_GAMES.map(
  (g) => [g, g === 'clock' ? 'Clock' : DARTS_NAMES[g]] as const,
);

export class SidePicker {
  readonly el: HTMLElement;
  private readonly body = h('div', { class: 'picker-body cab arch' });
  /** Which of the other seats the next card goes to, counting from 0. */
  private seat = 0;

  constructor(
    private readonly kind: SideKind,
    private c: SideChoice,
    private readonly state: SidePickerState,
    private readonly on: SidePickerActions,
  ) {
    const name = kind === 'darts' ? 'Darts' : 'Foosball';
    this.el = h(
      'section',
      { class: 'picker side-picker', 'aria-label': `New game: ${name}` },
      h('div', { class: 'picker-sheet' }, this.body),
    );
    this.draw();
  }

  private set(c: SideChoice): void {
    this.c = c;
    this.on.change(c);
    const focus = (document.activeElement as HTMLInputElement | null)?.closest('[aria-label]');
    const label = focus?.getAttribute('aria-label');
    this.draw();
    if (label) {
      this.body
        .querySelector<HTMLElement>(`[aria-label="${label}"] input:checked`)
        ?.focus({ preventScroll: true });
    }
  }

  private draw(): void {
    const { c, on, kind } = this;
    const levels = sideBots(kind, c);
    const others = levels.filter((l) => l !== undefined) as Level[];
    this.seat = Math.min(this.seat, others.length - 1);
    const name = kind === 'darts' ? 'Darts' : 'Foosball';
    const goOn = this.goOn();
    // With two to a side, every other seat from ours is our partner's.
    const choosing = levels.flatMap((l, i) => (l ? [i] : []))[this.seat] ?? 0;
    const partner =
      levels.length === 4 &&
      (kind === 'foosball' || c.darts.pairs) &&
      choosing % 2 === mySeat(kind, c) % 2;
    const way = (text: string, more: string, f: () => void): HTMLElement =>
      h('button', { click: f }, h('b', {}, text), ' ', h('em', {}, more));
    this.body.replaceChildren(
      h(
        'header',
        {},
        h('p', {}, h('b', {}, name), ' ', h('em', {}, LINES[kind])),
        title(partner ? 'Who do you want to play with?' : 'Who do you want to play against?', 'h1'),
      ),
      ...goOn,
      ...(others.length > 1 ? [this.lineUp(levels)] : []),
      this.cards(others),
      h(
        'div',
        { class: 'ways' },
        h('span', {}, 'Or'),
        way('Play online', 'send a friend the link', on.online),
        way('Practise', 'on your own', on.practise),
        way('Rules', `how ${name.toLowerCase()} is played`, on.rules),
      ),
      h(
        'div',
        { class: 'bar' },
        h('button', { class: 'quiet', click: on.back }, 'Step back'),
        h('div', { class: 'options' }, ...this.options()),
        h(
          'button',
          { class: 'gold start', click: on.start, 'data-focus': true },
          kind === 'darts' ? 'To the line' : 'Kick off',
        ),
      ),
    );
  }

  private goOn(): HTMLElement[] {
    const { kept } = this.state;
    if (!kept) return [];
    const what = this.kind === 'darts' ? 'in legs' : 'in games';
    const scored = kept.score.some(Boolean) ? [`${kept.score.join('–')} ${what}`] : [];
    const points = kept.points ? [kept.points.join('–')] : [];
    const about = [kept.names.join(' against '), ...scored, ...points, ago(Date.now() - kept.when)];
    return [
      h(
        'div',
        { class: 'kept' },
        h(
          'button',
          { class: 'gold', click: () => this.on.resume() },
          h('b', {}, 'Go on with your game'),
          ' ',
          h('span', {}, about.join(', ')),
        ),
        sure('Throw it away', 'Really throw it away?', () => this.on.drop(), 'quiet'),
      ),
    ];
  }

  private options(): HTMLElement[] {
    const { c } = this;
    const option = <T extends string>(
      label: string,
      list: Options<T>,
      value: T,
      change: (v: T) => SideChoice,
    ): HTMLElement =>
      h(
        'div',
        { class: 'option' },
        h('span', {}, label),
        segmented(label, list, value, (v) => this.set(change(v))),
      );
    if (this.kind === 'foosball') {
      const { foos } = c;
      return [
        option(
          'Players',
          [
            ['2', '1 v 1'],
            ['4', '2 v 2'],
          ],
          c.four ? '4' : '2',
          (v) => ({ ...this.c, four: v === '4' }),
        ),
        ...(c.four
          ? [
              option(
                'Your bars',
                [
                  ['defence', 'Defence'],
                  ['attack', 'Attack'],
                ],
                c.half,
                (half) => ({ ...this.c, half }),
              ),
            ]
          : []),
        option(
          'Goals',
          [
            ['3', '3'],
            ['5', '5'],
            ['7', '7'],
          ],
          String(foos.goals) as '3' | '5' | '7',
          (v) => ({ ...this.c, foos: { ...foos, goals: Number(v) as 3 | 5 | 7 } }),
        ),
        option(
          'Games',
          [
            ['1', 'One'],
            ['3', 'Best of 3'],
          ],
          String(foos.games) as '1' | '3',
          (v) => ({ ...this.c, foos: { ...foos, games: Number(v) as 1 | 3 } }),
        ),
      ];
    }
    const { darts } = c;
    const terms = (t: Partial<typeof darts>): SideChoice => ({
      ...this.c,
      darts: { ...this.c.darts, ...t },
    });
    return [
      option('Game', GAMES, darts.game, (game) => terms({ game })),
      ...(darts.game === '501' || darts.game === '301'
        ? [
            option(
              'Finish',
              [
                ['double', 'Double out'],
                ['straight', 'Straight out'],
              ],
              darts.doubleOut ? 'double' : 'straight',
              (v) => terms({ doubleOut: v === 'double' }),
            ),
          ]
        : []),
      option(
        'Legs',
        [
          ['1', '1'],
          ['3', '3'],
          ['5', '5'],
        ],
        String(darts.legs) as '1' | '3' | '5',
        (v) => terms({ legs: Number(v) as 1 | 3 | 5 }),
      ),
      option(
        'Players',
        [
          ['2', '2'],
          ['3', '3'],
          ['4', '4'],
          ['pairs', '2 v 2'],
        ],
        darts.pairs ? 'pairs' : (String(c.players) as '2' | '3' | '4'),
        (v) =>
          v === 'pairs'
            ? terms({ pairs: true })
            : { ...terms({ pairs: false }), players: Number(v) as 2 | 3 | 4 },
      ),
    ];
  }

  /** Who sits where, when more than one other person plays. */
  private lineUp(levels: (Level | undefined)[]): HTMLElement {
    const names = sideNames(levels);
    const mine = mySeat(this.kind, this.c);
    const teams =
      levels.length === 4 && (this.kind === 'foosball' || this.c.darts.pairs)
        ? [
            [0, 2],
            [1, 3],
          ]
        : levels.map((_, i) => [i]);
    let other = 0;
    const chips = levels.map((level) => {
      if (!level) {
        const { look, name } = this.state.you;
        return h('span', { class: 'seat you' }, personFace(look, name || 'You'), h('b', {}, 'You'));
      }
      const k = other++;
      return h(
        'button',
        {
          class: 'seat',
          'aria-pressed': String(k === this.seat),
          click: () => {
            this.seat = k;
            this.draw();
          },
        },
        face(level),
        h('b', {}, character(level).name),
      );
    });
    teams.sort((a, b) => Number(b.includes(mine)) - Number(a.includes(mine)));
    return h(
      'div',
      { class: 'line-up', 'aria-label': `Who plays: ${names.join(', ')}` },
      ...teams.flatMap((team, i) => [
        ...(i ? [h('span', { class: 'against' }, 'against')] : []),
        h(
          'div',
          { class: `team${i ? '' : ' ours'}` },
          ...team.flatMap((seat, k) => [...(k ? [h('i', {}, '&')] : []), chips[seat]!]),
        ),
      ]),
    );
  }

  private cards(others: Level[]): HTMLElement {
    const { look, name } = this.state.you;
    const chosen = others[this.seat];
    return h(
      'div',
      { class: 'match-up' },
      h(
        'section',
        { class: 'own', 'aria-label': 'You' },
        personFace(look, name || 'You'),
        h('b', {}, 'You'),
        ...(name ? [h('span', {}, name)] : []),
        h('button', { click: () => this.on.you() }, 'Change your look'),
      ),
      h('span', { class: 'against' }, 'with'),
      h(
        'div',
        { class: 'cards', role: 'radiogroup', 'aria-label': 'Regulars' },
        ...LEVELS.map((level) => {
          const { name: who, line } = character(level);
          return h(
            'button',
            {
              class: `card${others.includes(level) ? ' seated' : ''}`,
              role: 'radio',
              'aria-checked': String(level === chosen),
              'aria-label': `${who}, ${difficultyName(level)}`,
              'data-level': level,
              click: () => {
                this.on.sound('card');
                const at = this.seat;
                // The next card goes to the next seat.
                this.seat = (at + 1) % others.length;
                this.set(chooseBot(this.c, at, level));
              },
            },
            face(level),
            h('b', {}, who),
            difficulty(level),
            h('p', {}, line),
          );
        }),
      ),
    );
  }
}
