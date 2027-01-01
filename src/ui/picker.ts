import { LEVELS, type Level } from '../bots/level';
import type { AvatarLook } from '../characters/look';
import type { AimHelp } from '../game/settings';
import type { Game } from '../rules/types';
import { h, segmented, sure } from './dom';
import { character, difficulty, difficultyName, face, personFace } from './face';
import {
  AIM_LEVELS,
  botsIn,
  DEFAULT_SETUP,
  gameName,
  playersIn,
  RACES,
  REDS,
  seatBot,
  type SetupChoice,
} from './matchSetup';

const LINES: Record<Game, string> = {
  '8-ball': 'Clear your seven, then call the black.',
  '9-ball': 'Always the lowest ball first. The 9 wins it.',
  snooker: 'A red, a colour, and plenty of patience.',
  cutthroat: 'Five balls each. The last one with a ball left wins.',
};

/** A game that was left and can go on. */
export interface KeptGame {
  names: readonly string[];
  /** Frames won by each side, or the score as it should be read. */
  score: readonly number[] | string;
}

export interface PickerState {
  aimHelp: AimHelp;
  /** The player's own person. */
  you: { look: AvatarLook; name: string };
  /** The game that was left at this table, if there is one. */
  kept?: KeptGame | undefined;
}

export interface PickerActions {
  /** Goes on with the kept game, or throws it away. */
  resume?(): void;
  drop?(): void;
  /** Opens the mirror. */
  you(): void;
  change(c: SetupChoice): void;
  aimHelp(level: AimHelp): void;
  start(): void;
  online(): void;
  practise(): void;
  back(): void;
  sound(kind: 'card' | 'select'): void;
}

const two = (c: SetupChoice): boolean => playersIn(c) === 2;

/** With four at the table, seat 2 plays on our side. */
const withUs = (c: SetupChoice, i: number): boolean => playersIn(c) === 4 && i === 2;

const question = (c: SetupChoice, seat: number): string =>
  withUs(c, seat) ? 'Who do you want on your side?' : 'Who do you want to play against?';

/** Choosing a game and who to play. It lies on the cloth of its table. */
export class Picker {
  readonly el: HTMLElement;
  private readonly body = h('div', { class: 'picker-body' });
  /** The seat the next card goes to. */
  private seat = 1;

  constructor(
    private c: SetupChoice,
    private readonly state: PickerState,
    private readonly on: PickerActions,
  ) {
    this.el = h(
      'section',
      { class: 'picker', 'aria-label': `New game: ${gameName(c.game)}` },
      h('div', { class: 'picker-sheet' }, this.body),
    );
    this.el.addEventListener('keydown', (e) => this.key(e));
    this.draw();
  }

  /** Where the keyboard starts. */
  focus(): void {
    const first = this.body.querySelector<HTMLElement>('.card[aria-checked=true], .plate input');
    (first ?? this.body.querySelector<HTMLElement>('.start'))?.focus({ preventScroll: true });
  }

  private set(c: SetupChoice, redraw = true): void {
    this.c = c;
    this.on.change(c);
    if (redraw) this.draw();
  }

  private draw(): void {
    const { c, on } = this;
    if (this.seat >= playersIn(c)) this.seat = 1;
    this.body.replaceChildren(
      h(
        'header',
        {},
        h('p', {}, h('b', {}, gameName(c.game)), ' ', h('em', {}, LINES[c.game])),
        h('h1', {}, c.same ? 'Who is playing?' : question(c, this.seat)),
      ),
      ...this.goOn(),
      ...(c.same ? [this.plates()] : [...(two(c) ? [] : [this.seats()]), this.cards()]),
      h(
        'div',
        { class: 'ways' },
        h('span', {}, 'Or'),
        this.way(
          c.same ? 'The regulars' : 'Same screen',
          c.same ? 'play someone from the club' : 'take turns at this computer',
          () => {
            this.set({ ...c, same: !c.same });
            on.sound('card');
            this.focus();
          },
        ),
        this.way('Play online', 'send a friend the link', on.online),
        this.way('Practise', 'on your own', on.practise),
      ),
      h(
        'div',
        { class: 'bar' },
        h('button', { class: 'quiet', click: on.back }, 'Step back'),
        h('div', { class: 'options' }, ...this.options()),
        h('button', { class: 'gold start', click: on.start }, 'Rack them up'),
      ),
    );
  }

  private way(title: string, text: string, f: () => void): HTMLElement {
    return h('button', { click: f }, h('b', {}, title), ' ', h('em', {}, text));
  }

  /** The game that was left here comes first. */
  private goOn(): HTMLElement[] {
    const { kept } = this.state;
    const { resume, drop } = this.on;
    if (!kept || !resume) return [];
    const score = typeof kept.score === 'string' ? kept.score : kept.score.join('–');
    return [
      h(
        'div',
        { class: 'kept' },
        h(
          'button',
          { class: 'gold', click: resume },
          h('b', {}, 'Go on with your game'),
          ' ',
          h('span', {}, `${kept.names.join(' against ')}${score ? `, ${score}` : ''}`),
        ),
        ...(drop ? [sure('Throw it away', 'Really throw it away?', drop, 'quiet')] : []),
      ),
    ];
  }

  private options(): HTMLElement[] {
    const { c } = this;
    const option = (label: string, control: HTMLElement): HTMLElement =>
      h('div', { class: 'option' }, h('span', {}, label), control);
    return [
      option(
        'Race to',
        segmented('Race to', RACES, c.bestOf, (bestOf) => this.set({ ...this.c, bestOf }, false)),
      ),
      ...(c.game === 'cutthroat'
        ? []
        : [
            option(
              'Players',
              segmented(
                'Players',
                [
                  ['1', '1 v 1'],
                  ['2', '2 v 2'],
                ],
                c.doubles ? '2' : '1',
                (v) => {
                  this.set({ ...this.c, doubles: v === '2' });
                  this.body
                    .querySelector<HTMLElement>('[aria-label=Players] input:checked')
                    ?.focus({ preventScroll: true });
                },
              ),
            ),
          ]),
      ...(c.game === 'snooker'
        ? [
            option(
              'Reds',
              segmented('Reds', REDS, c.reds, (reds) => this.set({ ...this.c, reds }, false)),
            ),
          ]
        : []),
      option('Aim help', segmented('Aim help', AIM_LEVELS, this.state.aimHelp, this.on.aimHelp)),
    ];
  }

  // --- the regulars -----------------------------------------------------------------------

  /** You on one side, the people to choose from on the other. */
  private cards(): HTMLElement {
    const bots = botsIn(this.c);
    const chosen = bots[this.seat];
    return h(
      'div',
      { class: 'match-up' },
      this.own(),
      h('span', { class: 'against' }, withUs(this.c, this.seat) ? 'with' : 'against'),
      h(
        'div',
        { class: 'cards', role: 'radiogroup', 'aria-label': question(this.c, this.seat) },
        ...LEVELS.map((level) => this.card(level, bots.indexOf(level), chosen)),
      ),
    );
  }

  private own(): HTMLElement {
    const { look, name } = this.state.you;
    return h(
      'section',
      { class: 'own', 'aria-label': 'You' },
      personFace(look, name || 'You'),
      h('b', {}, 'You'),
      ...(name ? [h('span', {}, name)] : []),
      h('button', { click: this.on.you }, 'Change your look'),
    );
  }

  private card(level: Level, at: number, chosen: Level | undefined): HTMLElement {
    const { name, line } = character(level);
    const mark = withUs(this.c, at) ? 'With you' : 'Against you';
    return h(
      'button',
      {
        class: `card${at > 0 ? ' seated' : ''}${withUs(this.c, at) ? ' ours' : ''}`,
        role: 'radio',
        'aria-checked': String(level === chosen),
        tabindex: level === (chosen ?? LEVELS[0]) ? 0 : -1,
        'aria-label': `${name}, ${difficultyName(level)}`,
        'data-level': level,
        click: () => this.pick(level),
      },
      face(level),
      h('b', {}, name),
      difficulty(level),
      h('p', {}, line),
      ...(at > 0 && !two(this.c) ? [h('span', { class: 'seat-mark' }, mark)] : []),
    );
  }

  private pick(level: Level, move = true): void {
    this.set(seatBot(this.c, this.seat, level));
    this.on.sound('card');
    // On a table for more, the next card goes to the next seat.
    if (move && !two(this.c)) {
      this.seat = (this.seat % (playersIn(this.c) - 1)) + 1;
      this.draw();
    }
    this.body
      .querySelector<HTMLElement>(`.card[data-level=${level}]`)
      ?.focus({ preventScroll: true });
  }

  /** Who sits where, when more than one other person plays. */
  private seats(): HTMLElement {
    const { c } = this;
    const { look, name } = this.state.you;
    const chip = (i: number): HTMLElement => this.seatChip(i, botsIn(c)[i]);
    const you = h(
      'span',
      { class: 'seat you' },
      personFace(look, name || 'You'),
      h('b', {}, 'You'),
    );
    const four = playersIn(c) === 4;
    return h(
      'div',
      { class: 'line-up' },
      h('div', { class: 'team ours' }, you, ...(four ? [h('i', {}, '&'), chip(2)] : [])),
      h('span', { class: 'against' }, 'against'),
      h('div', { class: 'team' }, chip(1), h('i', {}, four ? '&' : 'and'), chip(four ? 3 : 2)),
      h(
        'button',
        {
          class: 'person quiet',
          'aria-pressed': String(!c.bots[this.seat]),
          click: () => {
            this.set(seatBot(this.c, this.seat, undefined));
            this.on.sound('select');
          },
        },
        'A friend at this computer',
      ),
    );
  }

  private seatChip(i: number, level: Level | undefined): HTMLElement {
    const name = level ? character(level).name : this.c.names[i]!;
    return h(
      'button',
      {
        class: 'seat',
        'aria-pressed': String(i === this.seat),
        'aria-label': `${withUs(this.c, i) ? 'On your side' : 'Against you'}: ${name}`,
        click: () => {
          this.seat = i;
          this.draw();
        },
      },
      ...(level ? [face(level)] : []),
      h('b', {}, name),
    );
  }

  // --- everyone on this computer ------------------------------------------------------------

  private plates(): HTMLElement {
    const { c } = this;
    const n = playersIn(c);
    return h(
      'div',
      { class: 'plates', 'data-count': n },
      ...c.names.slice(0, n).map((name, i) => {
        const input = h('input', {
          type: 'text',
          maxlength: 16,
          value: name === DEFAULT_SETUP.names[i] ? '' : name,
          placeholder: DEFAULT_SETUP.names[i],
          'aria-label': `Player ${i + 1}`,
          spellcheck: 'false',
        });
        input.addEventListener('input', () => {
          const names = [...this.c.names];
          names[i] = input.value.trim() || DEFAULT_SETUP.names[i]!;
          this.set({ ...this.c, names }, false);
        });
        const team = n === 4 ? (i % 2 ? 'Second pair' : 'First pair') : `Seat ${i + 1}`;
        return h('label', { class: 'plate' }, h('small', {}, team), input);
      }),
    );
  }

  // --- keyboard ---------------------------------------------------------------------------

  private key(e: KeyboardEvent): void {
    const t = e.target as HTMLElement;
    if (e.key === 'Enter' && (t.matches('.card, input') || t === this.el)) {
      e.preventDefault();
      this.on.start();
      return;
    }
    const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    if (!step || !t.matches('.card')) return;
    e.preventDefault();
    const now = LEVELS.indexOf(botsIn(this.c)[this.seat] ?? LEVELS[0]);
    this.pick(LEVELS[(now + step + LEVELS.length) % LEVELS.length]!, false);
  }
}
