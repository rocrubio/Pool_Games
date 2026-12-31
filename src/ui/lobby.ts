import { CLOTHS, type Cloth } from '../game/settings';
import { fits } from '../net/hostRoom';
import { NAME_LENGTH, type RoomSetup, type RoomView } from '../net/protocol';
import { readCode } from '../net/store';
import { LEVEL_NAMES, LEVELS, type Level } from '../bots/level';
import { h, select } from './dom';
import { GAMES, lengths, REDS } from './matchSetup';
import { AIM_LEVELS } from './practicePanel';

export interface OnlineActions {
  create(name: string): void;
  join(name: string, code: string): void;
  back(): void;
}

export interface OnlineState {
  name: string;
  code: string;
  /** Progress or the reason of the last failure. */
  message: string;
  busy: boolean;
  /** Code of a room this browser was hosting. */
  saved: string | undefined;
}

const cap = (s: string): string => s[0]!.toUpperCase() + s.slice(1);

/** Create a room or join one. */
export function onlinePanel(s: OnlineState, on: OnlineActions): HTMLElement {
  const name = h('input', {
    type: 'text',
    maxlength: NAME_LENGTH,
    value: s.name,
    placeholder: 'Player',
  });
  const code = h('input', {
    type: 'text',
    value: s.code,
    placeholder: 'ABC234',
    autocomplete: 'off',
  });
  const note = h('p', { class: 'note', role: 'status', id: 'online-message' }, s.message);
  const join = (): void => {
    const c = readCode(code.value);
    if (c) on.join(name.value, c);
    else note.textContent = 'A room code has 6 letters and digits. You can also paste the link.';
  };
  const form = h(
    'form',
    { class: 'stack' },
    h('label', { class: 'field' }, h('span', {}, 'Your name'), name),
    h('label', { class: 'field' }, h('span', {}, 'Room code or link'), code),
    h('button', { class: s.code ? 'primary' : '', type: 'submit', disabled: s.busy }, 'Join room'),
  );
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    join();
  });
  return h(
    'section',
    { class: 'panel menu', 'aria-label': 'Play online' },
    h('h2', {}, 'Play with friends'),
    form,
    h(
      'button',
      { class: s.code ? '' : 'primary', disabled: s.busy, click: () => on.create(name.value) },
      s.saved ? `Reopen room ${s.saved}` : 'Create a room',
    ),
    note,
    h('button', { click: on.back }, s.busy ? 'Cancel' : 'Back'),
  );
}

export interface LobbyActions {
  setup(s: Partial<RoomSetup>): void;
  sit(seat: number | null, person?: string): void;
  addBot(seat: number, level: Level): void;
  start(): void;
  rules(): void;
  settings(): void;
  leave(): void;
}

export function shareLink(code: string): string {
  return `${location.origin}${location.pathname}#room=${code}`;
}

/** Everyone in the room before a match: seats, watchers and the game settings. */
export function lobbyPanel(
  room: RoomView,
  you: string,
  status: string,
  on: LobbyActions,
): HTMLElement {
  const { setup, people, seats } = room;
  const host = people.find((p) => p.host)?.id === you;
  const person = (id: string | null) => people.find((p) => p.id === id);
  const doubles = setup.game !== 'cutthroat' && seats.filter(Boolean).length > 2;

  const link = h('input', {
    type: 'text',
    readonly: true,
    value: shareLink(room.code),
    id: 'link',
  });
  link.addEventListener('focus', () => link.select());
  const copy = h('button', { type: 'button' }, 'Copy link');
  copy.addEventListener('click', () => {
    link.select();
    void navigator.clipboard?.writeText(link.value).then(() => (copy.textContent = 'Copied'));
  });

  const seatRow = (id: string | null, i: number): HTMLElement => {
    const p = person(id);
    const team = doubles ? ` · Team ${i % 2 ? 'B' : 'A'}` : '';
    const label = h('span', { class: 'seat-no' }, `Seat ${i + 1}${team}`);
    const name = h(
      'span',
      { class: p ? 'seat-name' : 'seat-name empty' },
      p ? p.name + (p.id === you ? ' (you)' : p.connected ? '' : ' (offline)') : 'Empty',
    );
    const actions: HTMLElement[] = [];
    if (host) {
      const options: [string, string][] = [
        ['', 'Empty'],
        ...people.map((q): [string, string] => [q.id, q.name]),
        ...LEVELS.map((l): [string, string] => [`+${l}`, `Add computer: ${LEVEL_NAMES[l]}`]),
      ];
      const move = select(`Player in seat ${i + 1}`, options, id ?? '', (v) => {
        const level = LEVELS.find((l) => v === `+${l}`);
        if (level) on.addBot(i, level);
        else if (v) on.sit(i, v);
        else if (id) on.sit(null, id);
      });
      move.classList.add('bare');
      actions.push(move);
    } else if (!p || p.bot) actions.push(h('button', { click: () => on.sit(i) }, 'Sit here'));
    else if (p.id === you) actions.push(h('button', { click: () => on.sit(null) }, 'Watch'));
    return h('li', {}, label, ...(host ? actions : [name, ...actions]));
  };

  const watchers = people.filter((p) => !seats.includes(p.id));
  const filled = seats.filter((id) => person(id)?.connected).length;
  const taken = seats.filter(Boolean).length;
  const ready = filled === taken && fits(setup.game, taken);
  const need = setup.game === 'cutthroat' ? 'exactly 3 players' : '2 or 4 players';

  const field = (label: string, value: string): HTMLElement =>
    h('p', { class: 'field' }, h('span', {}, label), value);
  const names = <T extends string | number>(
    list: readonly (readonly [T, string])[],
    v: T,
  ): string => list.find(([k]) => k === v)![1];
  const cloths = (Object.keys(CLOTHS) as Cloth[]).map((k) => [k, cap(k)] as const);
  const options = host
    ? [
        select('Game', GAMES, setup.game, (game) => on.setup({ game })),
        ...(setup.game === 'snooker'
          ? [select('Reds', REDS, setup.reds, (reds) => on.setup({ reds }))]
          : []),
        select('Length', lengths(setup.game), setup.bestOf, (bestOf) => on.setup({ bestOf })),
        select('Aim help', AIM_LEVELS, setup.aimHelp, (aimHelp) => on.setup({ aimHelp })),
        select('Cloth', cloths, setup.cloth, (cloth) => on.setup({ cloth })),
      ]
    : [
        field('Game', names(GAMES, setup.game)),
        ...(setup.game === 'snooker' ? [field('Reds', String(setup.reds))] : []),
        field('Length', names(lengths(setup.game), setup.bestOf)),
        field('Aim help', names(AIM_LEVELS, setup.aimHelp)),
        field('Cloth', cap(setup.cloth)),
      ];

  return h(
    'section',
    { class: 'panel menu lobby scroll', 'aria-label': 'Lobby' },
    h(
      'header',
      { class: 'row' },
      h('h2', {}, 'Room ', h('b', { id: 'code' }, room.code)),
      h('button', { click: on.rules, class: 'close' }, 'Rules'),
      h('button', { click: on.settings, class: 'close' }, 'Settings'),
    ),
    h('div', { class: 'row' }, link, copy),
    ...(status ? [h('p', { class: 'warn', role: 'status', id: 'room-status' }, status)] : []),
    h(
      'div',
      { class: 'columns' },
      h(
        'div',
        {},
        h('ol', { class: 'seats' }, ...seats.map(seatRow)),
        h(
          'p',
          { class: 'note', id: 'watchers' },
          watchers.length
            ? `Watching: ${watchers.map((p) => p.name).join(', ')}`
            : 'Nobody is watching',
        ),
      ),
      h('div', { class: 'stack' }, ...options),
    ),
    host
      ? h(
          'button',
          { class: 'primary', disabled: !ready, click: on.start },
          ready ? 'Start match' : `Needs ${need}`,
        )
      : h('p', { class: 'note' }, 'The host starts the match.'),
    h('button', { click: on.leave }, host ? 'Close the room' : 'Leave the room'),
  );
}
