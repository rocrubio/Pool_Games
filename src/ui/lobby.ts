import type { Cloth } from '../game/settings';
import { fits } from '../net/hostRoom';
import { NAME_LENGTH, type Person, type RoomSetup, type RoomView } from '../net/protocol';
import { readCode } from '../net/store';
import { LEVEL_NAMES, LEVELS, type Level } from '../bots/level';
import { ballIcon } from './ballIcon';
import { field, h, segmented, sure, swatches, type Options } from './dom';
import { face } from './face';
import { AIM_LEVELS, gameName, GAMES, RACES, REDS } from './matchSetup';
import { CLOTH_OPTIONS } from './settingsPanel';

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

/** Create a room or join one. */
export function onlinePanel(s: OnlineState, on: OnlineActions): HTMLElement {
  const name = h('input', {
    type: 'text',
    maxlength: NAME_LENGTH,
    value: s.name,
    placeholder: 'Player',
    'aria-label': 'Your name',
    spellcheck: 'false',
    'data-focus': true,
  });
  const code = h('input', {
    type: 'text',
    class: 'code',
    value: s.code,
    placeholder: 'ABC234',
    autocomplete: 'off',
    spellcheck: 'false',
    'aria-label': 'Room code or link',
  });
  const note = h('p', { class: 'status', role: 'status', id: 'online-message' }, s.message);
  const form = h(
    'form',
    { class: 'line-card' },
    h('h3', {}, 'Join a friend'),
    h('p', {}, 'Type the code they sent you, or paste the link.'),
    h(
      'div',
      { class: 'row' },
      code,
      h('button', { class: s.code ? 'gold' : '', type: 'submit', disabled: s.busy }, 'Join room'),
    ),
  );
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const c = readCode(code.value);
    if (c) on.join(name.value, c);
    else note.textContent = 'A room code has 6 letters and digits. You can also paste the link.';
  });
  return h(
    'section',
    { class: 'sheet right online scroll', 'aria-label': 'Play online' },
    h('h2', {}, 'Play online'),
    h('p', { class: 'lead' }, 'Up to four people, straight from browser to browser.'),
    h('label', { class: 'name-plate' }, h('span', {}, 'Your name'), name),
    h(
      'div',
      { class: 'line-card' },
      h('h3', {}, 'Open a room'),
      h('p', {}, 'You get a code and a link to send. The room is open while this page is.'),
      h(
        'button',
        { class: s.code ? '' : 'gold', disabled: s.busy, click: () => on.create(name.value) },
        s.saved ? `Reopen room ${s.saved}` : 'Create a room',
      ),
    ),
    form,
    note,
    h('footer', {}, h('button', { click: on.back }, s.busy ? 'Cancel' : 'Step back')),
  );
}

export interface LobbyActions {
  setup(s: Partial<RoomSetup>): void;
  sit(seat: number | null, person?: string): void;
  addBot(seat: number, level: Level): void;
  /** Opens the list of who can sit on a seat, or closes it. */
  choose(seat: number | undefined): void;
  start(): void;
  rules(): void;
  settings(): void;
  leave(): void;
}

const shareLink = (code: string): string => `${location.origin}${location.pathname}#room=${code}`;

const picture = (p: Person): HTMLElement =>
  h(
    'span',
    { class: 'medal' },
    p.bot ? face(p.bot) : ballIcon('pool', 2, [...p.name][0]?.toUpperCase() ?? '?'),
  );

/** Everyone in the room before a match: seats, watchers and the game settings. */
export function lobbyPanel(
  room: RoomView,
  you: string,
  status: string,
  choosing: number | undefined,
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
    'aria-label': 'Link to this room',
  });
  link.addEventListener('focus', () => link.select());

  const seatCard = (id: string | null, i: number): HTMLElement => {
    const p = person(id);
    const team = doubles ? ` · Team ${i % 2 ? 'B' : 'A'}` : '';
    const actions: HTMLElement[] = [];
    if (host) {
      actions.push(
        h(
          'button',
          {
            'aria-label': `Change seat ${i + 1}`,
            'aria-expanded': String(choosing === i),
            click: () => on.choose(choosing === i ? undefined : i),
          },
          p ? 'Change' : 'Fill',
        ),
      );
    } else if (!p || p.bot) actions.push(h('button', { click: () => on.sit(i) }, 'Sit here'));
    else if (p.id === you) actions.push(h('button', { click: () => on.sit(null) }, 'Watch'));
    return h(
      'li',
      { class: `${p ? '' : 'empty '}${doubles ? (i % 2 ? 'team-b' : 'team-a') : ''}` },
      p ? picture(p) : h('span', { class: 'medal' }),
      h(
        'div',
        {},
        h('small', { class: 'seat-no' }, `Seat ${i + 1}${team}`),
        h(
          'b',
          { class: 'seat-name' },
          p ? p.name + (p.id === you ? ' (you)' : p.connected ? '' : ' (offline)') : 'Empty',
        ),
      ),
      ...actions,
    );
  };

  const watchers = people.filter((p) => !seats.includes(p.id));
  const filled = seats.filter((id) => person(id)?.connected).length;
  const taken = seats.filter(Boolean).length;
  const ready = filled === taken && fits(setup.game, taken);
  const need = setup.game === 'cutthroat' ? 'exactly 3 players' : '2 or 4 players';

  return h(
    'section',
    { class: 'sheet right lobby', 'aria-label': 'Lobby' },
    h(
      'header',
      {},
      h('div', { class: 'code' }, h('small', {}, 'Room'), h('b', { id: 'code' }, room.code)),
      h(
        'div',
        { class: 'share' },
        h(
          'div',
          { class: 'row' },
          copyButton('Copy code', room.code),
          copyButton('Copy link', link.value, link),
        ),
        link,
      ),
      h('span', { class: 'gap' }),
      h('button', { class: 'quiet', click: on.rules }, 'Rules'),
      h('button', { class: 'quiet', click: on.settings }, 'Settings'),
    ),
    h(
      'div',
      { class: 'sheet-body scroll' },
      ...(status ? [h('p', { class: 'status', role: 'status', id: 'room-status' }, status)] : []),
      h('ol', { class: 'seats' }, ...seats.map(seatCard)),
      ...(host && choosing !== undefined ? [chooser(room, choosing, on)] : []),
      h(
        'p',
        { class: 'note', id: 'watchers' },
        watchers.length
          ? `Watching: ${watchers.map((p) => p.name).join(', ')}`
          : 'Nobody is watching',
      ),
      h('div', { class: 'terms' }, ...terms(setup, host ? on.setup : undefined)),
    ),
    h(
      'footer',
      {},
      host
        ? sure('Close the room', 'Really? Everyone has to leave', on.leave, 'quiet')
        : h('button', { class: 'quiet', click: on.leave }, 'Leave the room'),
      host
        ? h(
            'button',
            { class: 'gold', disabled: !ready, click: on.start },
            ready ? 'Rack them up' : `Needs ${need}`,
          )
        : h('p', { class: 'note' }, 'The host starts the match.'),
    ),
  );
}

/** Copies some text. `field` is selected too, for browsers that do not allow it. */
function copyButton(text: string, what: string, field?: HTMLInputElement): HTMLElement {
  const b = h('button', { type: 'button', title: what }, text);
  b.addEventListener('click', () => {
    field?.select();
    void navigator.clipboard?.writeText(what).then(
      () => (b.textContent = 'Copied'),
      () => field?.focus(),
    );
  });
  return b;
}

/** Who can sit on a seat: people in the room, the regulars, or nobody. */
function chooser(room: RoomView, seat: number, on: LobbyActions): HTMLElement {
  const id = room.seats[seat];
  const then = (f: () => void) => () => {
    on.choose(undefined);
    f();
  };
  return h(
    'div',
    { class: 'chooser', role: 'group', 'aria-label': `Who sits on seat ${seat + 1}` },
    ...room.people
      .filter((p) => !p.bot && p.id !== id)
      .map((p) =>
        h('button', { click: then(() => on.sit(seat, p.id)) }, picture(p), h('b', {}, p.name)),
      ),
    ...LEVELS.map((level) =>
      h(
        'button',
        { click: then(() => on.addBot(seat, level)) },
        h('span', { class: 'medal' }, face(level)),
        h('b', {}, LEVEL_NAMES[level]),
      ),
    ),
    ...(id
      ? [
          h(
            'button',
            { click: then(() => on.sit(null, id)) },
            h('span', { class: 'medal' }),
            h('b', {}, 'Empty'),
          ),
        ]
      : []),
  );
}

/** What is played. Only the host can change it. */
function terms(s: RoomSetup, change: ((s: Partial<RoomSetup>) => void) | undefined): HTMLElement[] {
  const row = <T extends string | number>(
    label: string,
    options: Options<T>,
    value: T,
    key: keyof RoomSetup,
  ): HTMLElement =>
    field(
      label,
      change
        ? segmented(label, options, value, (v) => change({ [key]: v }))
        : h('b', {}, options.find(([v]) => v === value)![1]),
    );
  const cloths = CLOTH_OPTIONS.map(([k, name]) => [k, name] as const);
  return [
    change ? row('Game', GAMES, s.game, 'game') : field('Game', h('b', {}, gameName(s.game))),
    ...(s.game === 'snooker' ? [row('Reds', REDS, s.reds, 'reds')] : []),
    row('Race to', RACES, s.bestOf, 'bestOf'),
    row('Aim help', AIM_LEVELS, s.aimHelp, 'aimHelp'),
    change
      ? field(
          'Cloth',
          swatches<Cloth>('Cloth', CLOTH_OPTIONS, s.cloth, (cloth) => change({ cloth })),
        )
      : row('Cloth', cloths, s.cloth, 'cloth'),
  ];
}
