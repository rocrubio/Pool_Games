import { LEVELS } from '../bots/level';
import type { AimHelp } from '../game/settings';
import type { Game } from '../rules/types';
import { h, segmented } from './dom';
import { character, face, stars } from './face';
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

export interface PickerActions {
  change(c: SetupChoice): void;
  aimHelp(level: AimHelp): void;
  start(): void;
  online(): void;
  practise(): void;
  back(): void;
  sound(kind: 'card' | 'select'): void;
}

const two = (c: SetupChoice): boolean => playersIn(c) === 2;

const seatTitle = (c: SetupChoice, i: number): string =>
  c.game !== 'cutthroat' && playersIn(c) === 4 && i === 2 ? 'Partner' : 'Opponent';

/** Choosing a game and who to play. It lies on the cloth of its table. */
export class Picker {
  readonly el: HTMLElement;
  private readonly body = h('div', { class: 'picker-body' });
  /** The seat the next card goes to. */
  private seat = 1;

  constructor(
    private c: SetupChoice,
    private readonly aimHelp: AimHelp,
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
        h('h1', {}, gameName(c.game)),
        h('em', {}, LINES[c.game]),
        ...(c.same || two(c) ? [] : [this.seats()]),
      ),
      c.same ? this.plates() : this.cards(),
      h(
        'div',
        { class: 'ways' },
        this.way(
          c.same ? 'The regulars' : 'Same screen',
          c.same ? 'Pick someone from the club' : 'Take turns at this computer',
          () => {
            this.set({ ...c, same: !c.same });
            on.sound('card');
            this.focus();
          },
        ),
        this.way('Play online', 'Send a friend the link', on.online),
        this.way('Practise', 'On your own, move any ball', on.practise),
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
      option('Aim help', segmented('Aim help', AIM_LEVELS, this.aimHelp, this.on.aimHelp)),
    ];
  }

  // --- the regulars -----------------------------------------------------------------------

  private cards(): HTMLElement {
    const bots = botsIn(this.c);
    const chosen = bots[this.seat];
    const alone = two(this.c);
    return h(
      'div',
      { class: 'cards', role: 'radiogroup', 'aria-label': 'Who to play' },
      ...LEVELS.map((level) => {
        const { name, line, stars: n } = character(level);
        const at = bots.indexOf(level);
        return h(
          'button',
          {
            class: at > 0 ? 'card seated' : 'card',
            role: 'radio',
            'aria-checked': String(level === chosen),
            tabindex: level === (chosen ?? LEVELS[0]) ? 0 : -1,
            'aria-label': name,
            click: () => this.pick(level),
          },
          face(level),
          h('b', {}, name),
          stars(n),
          h('p', {}, line),
          ...(at > 0 && !alone ? [h('span', { class: 'seat-mark' }, seatTitle(this.c, at))] : []),
        );
      }),
    );
  }

  private pick(level: (typeof LEVELS)[number], move = true): void {
    this.set(seatBot(this.c, this.seat, level));
    this.on.sound('card');
    const card = this.body.querySelector<HTMLElement>('.card[aria-checked=true]');
    // On a table for more, the next card goes to the next seat.
    if (move && !two(this.c)) {
      this.seat = (this.seat % (playersIn(this.c) - 1)) + 1;
      this.draw();
    }
    (this.body.querySelector<HTMLElement>(`.card[aria-label=${card?.ariaLabel}]`) ?? card)?.focus({
      preventScroll: true,
    });
  }

  /** Who sits where, when more than one other person plays. */
  private seats(): HTMLElement {
    const { c } = this;
    return h(
      'div',
      { class: 'seat-chips' },
      ...botsIn(c).flatMap((level, i) => {
        if (i === 0) return [];
        const name = level ? character(level).name : c.names[i]!;
        return [
          h(
            'button',
            {
              'aria-pressed': String(i === this.seat),
              'aria-label': `${seatTitle(c, i)}: ${name}`,
              click: () => {
                this.seat = i;
                this.draw();
              },
            },
            h('small', {}, seatTitle(c, i)),
            h('b', {}, name),
          ),
        ];
      }),
      h(
        'button',
        {
          class: 'person',
          'aria-pressed': String(!c.bots[this.seat]),
          click: () => {
            this.set(seatBot(this.c, this.seat, undefined));
            this.on.sound('select');
          },
        },
        'A person here',
      ),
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
