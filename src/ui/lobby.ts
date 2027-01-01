import type { Cloth } from '../game/settings';
import {
  NAME_LENGTH,
  type KeptView,
  type Person,
  type RoomSetup,
  type RoomView,
} from '../net/protocol';
import { readCode } from '../net/store';
import { LEVEL_NAMES, LEVELS, type Level } from '../bots/level';
import { field, h, segmented, sure, swatches, type Options, title } from './dom';
import { face, medal } from './face';
import { AIM_LEVELS, gameName, RACES, REDS, ROOM_GAMES } from './matchSetup';
import { LEG_CHOICES } from '../darts/match';
import { RULES } from '../foosball/config';
import { DARTS_ROOM_GAMES, isSide, type DartsTerms, type FoosTerms } from '../net/side';
import { DARTS_NAMES } from './dartsHud';
import { nowPlaying } from './roomBar';
import { ago, changeText, lineUp, listOf, missing, scoreOf, waitingFor } from './roomWords';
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
    { class: 'line-card plate' },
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
    { class: 'sheet right online scroll cab arch', 'aria-label': 'Play online' },
    title('Play online'),
    h('p', { class: 'lead' }, 'Up to four people, straight from browser to browser.'),
    h('label', { class: 'name-plate' }, h('span', {}, 'Your name'), name),
    h(
      'div',
      { class: 'line-card plate' },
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
  ready(yes: boolean): void;
  /** Proposes a kept game, or a new one instead of it. */
  resume(id: string | null): void;
  drop(id: string): void;
  watch(): void;
  rules(): void;
  settings(): void;
  /** Back to walking about the club. */
  close(): void;
  leave(): void;
}

const shareLink = (code: string): string => `${location.origin}${location.pathname}#room=${code}`;

/** Everyone in the room, what is played next, who is ready, and the games that were left. */
export function lobbyPanel(
  room: RoomView,
  you: string,
  status: string,
  choosing: number | undefined,
  on: LobbyActions,
): HTMLElement {
  const { people, seats } = room;
  const me = people.find((p) => p.id === you);
  const host = !!me?.host;
  const playing = !!room.players;
  const watchers = people.filter((p) => !seats.includes(p.id));
  const kept = room.kept.find((k) => k.id === room.resuming);
  const news = !playing && room.change ? changeText(room.change, me?.name) : undefined;

  return h(
    'section',
    { class: 'sheet right lobby cab arch', 'aria-label': 'Lobby' },
    lobbyHead(room.code, on),
    h(
      'div',
      { class: 'sheet-body scroll' },
      ...(status ? [h('p', { class: 'status', role: 'status', id: 'room-status' }, status)] : []),
      ...(news ? [h('p', { class: 'news', role: 'status', id: 'room-news' }, news)] : []),
      ...(playing ? [running(room, on)] : []),
      h('ol', { class: 'seats' }, ...seatCards(room, you, host, choosing, on)),
      ...(!playing && choosing !== undefined ? [chooser(room, choosing, you, host, on)] : []),
      ...(watchers.length
        ? [
            h(
              'p',
              { class: 'note', id: 'watchers' },
              `Watching: ${watchers.map((p) => p.name).join(', ')}`,
            ),
          ]
        : []),
      ...(kept ? [goingOn(kept, room.setup, on)] : []),
      ...keptGames(room, you, host, on),
      ...(playing ? [] : [h('div', { class: 'terms' }, ...terms(room.setup, !!kept, on.setup))]),
    ),
    h(
      'footer',
      {},
      host
        ? sure('Close the room', 'Really? Everyone has to leave', on.leave, 'quiet')
        : h('button', { class: 'quiet', click: on.leave }, 'Leave the room'),
      h('button', { click: on.close }, 'Walk about'),
      ...(playing ? [] : decide(room, you, host, on)),
    ),
  );
}

function lobbyHead(code: string, on: LobbyActions): HTMLElement {
  const link = h('input', {
    type: 'text',
    readonly: true,
    value: shareLink(code),
    id: 'link',
    'aria-label': 'Link to this room',
  });
  link.addEventListener('focus', () => link.select());
  return h(
    'header',
    {},
    h('div', { class: 'code' }, h('small', {}, 'Room'), h('b', { id: 'code' }, code)),
    h(
      'div',
      { class: 'share' },
      h(
        'div',
        { class: 'row' },
        copyButton('Copy code', code),
        copyButton('Copy link', link.value, link),
      ),
      link,
    ),
    h('span', { class: 'gap' }),
    h('button', { class: 'quiet', click: on.rules }, 'Rules'),
    h('button', { class: 'quiet', click: on.settings }, 'Settings'),
  );
}

function seatCards(
  room: RoomView,
  you: string,
  host: boolean,
  choosing: number | undefined,
  on: LobbyActions,
): HTMLElement[] {
  const { setup, people, seats, players, ready } = room;
  const kept = room.kept.find((k) => k.id === room.resuming);
  const shown = seats.slice(0, players?.length ?? kept?.ids.length ?? seats.length);
  const filled = shown.filter(Boolean).length;
  const count = players || kept ? shown.length : filled;
  const doubles =
    setup.game === 'darts' ? setup.darts.pairs : setup.game !== 'cutthroat' && count > 2;
  const watching = !seats.includes(you);

  const actions = (p: Person | undefined, i: number): HTMLElement[] => {
    if (players) return [];
    if (p && !p.connected && p.id !== you) {
      return [h('button', { click: () => on.sit(null, p.id) }, 'Free')];
    }
    if (p && !p.bot && p.id !== you && !host) return [];
    const sit = h('button', { click: () => on.sit(i) }, 'Sit here');
    const change = h(
      'button',
      {
        'aria-label': `Change seat ${i + 1}`,
        'aria-expanded': String(choosing === i),
        click: () => on.choose(choosing === i ? undefined : i),
      },
      p ? 'Change' : 'Fill',
    );
    return !p && watching ? [sit, change] : [change];
  };

  return shown.map((id, i) => {
    const p = people.find((q) => q.id === id);
    const agreed = !!p && (!!p.bot || ready.includes(p.id));
    const team = doubles ? ` · Team ${i % 2 ? 'B' : 'A'}` : '';
    const empty = kept && !players ? `Was ${kept.players[i]}` : 'Empty';
    const state = !p || players ? '' : !p.connected ? 'Offline' : agreed ? 'Ready' : 'Not ready';
    return h(
      'li',
      {
        class: [p ? '' : 'empty', doubles ? (i % 2 ? 'team-b' : 'team-a') : ''].join(' '),
        'data-ready': String(agreed && !players),
      },
      medal(p),
      h(
        'div',
        {},
        h('small', { class: 'seat-no' }, `Seat ${i + 1}${team}`),
        h('b', { class: 'seat-name' }, p ? p.name + (p.id === you ? ' (you)' : '') : empty),
        ...(state ? [h('small', { class: 'seat-state' }, state)] : []),
      ),
      ...actions(p, i),
    );
  });
}

/** The button that starts the match once everyone has pressed it. */
function decide(room: RoomView, you: string, host: boolean, on: LobbyActions): HTMLElement[] {
  const need = missing(room);
  const seated = room.seats.includes(you);
  const alone = !room.people.some((p) => !p.bot && p.id !== you && room.seats.includes(p.id));
  if (!seated && !(host && alone)) {
    const free = room.seats.includes(null);
    const text = free ? 'You look on. Sit on a free seat to play too.' : 'You look on.';
    return [h('p', { class: 'note' }, text)];
  }
  if (need) return [h('button', { class: 'gold', disabled: true }, need)];
  if (room.ready.includes(you)) {
    return [
      h('p', { class: 'note waiting' }, `Waiting for ${listOf(waitingFor(room, you))}`),
      h('button', { click: () => on.ready(false) }, 'Not yet'),
    ];
  }
  const text = alone ? 'Rack them up' : "I'm ready";
  return [h('button', { class: 'gold', click: () => on.ready(true), 'data-focus': true }, text)];
}

const running = (room: RoomView, on: LobbyActions): HTMLElement =>
  h(
    'div',
    { class: 'game-card' },
    h('div', {}, h('small', {}, 'At the table now'), h('b', {}, nowPlaying(room))),
    h('button', { class: 'gold', click: on.watch }, 'Watch'),
  );

/** The kept game that is proposed. */
const goingOn = (k: KeptView, s: RoomSetup, on: LobbyActions): HTMLElement =>
  h(
    'div',
    { class: 'game-card' },
    h(
      'div',
      {},
      h(
        'small',
        {},
        isSide(k.game)
          ? `Going on with ${gameName(k.game)}`
          : `Going on with ${gameName(k.game)}, race to ${(s.bestOf + 1) / 2}`,
      ),
      h('b', {}, lineUp(k.players, k.teams)),
      h('small', {}, `So far: ${scoreOf(k)}`),
    ),
    h('button', { click: () => on.resume(null) }, 'A new game instead'),
  );

function keptGames(room: RoomView, you: string, host: boolean, on: LobbyActions): HTMLElement[] {
  const list = room.kept.filter((k) => k.id !== room.resuming);
  if (!list.length) return [];
  return [
    h('h3', { class: 'left-title' }, 'Games you left'),
    h(
      'ul',
      { class: 'left-games' },
      ...list.map((k) =>
        h(
          'li',
          {},
          h(
            'div',
            {},
            h('b', {}, `${gameName(k.game)} · ${scoreOf(k)}`),
            h('small', {}, `${lineUp(k.players, k.teams)}, ${ago(Date.now() - k.when)}`),
          ),
          ...(room.players
            ? []
            : [
                ...(host || k.ids.includes(you)
                  ? [sure('Throw away', 'Really?', () => on.drop(k.id), 'quiet')]
                  : []),
                h('button', { click: () => on.resume(k.id) }, 'Go on with it'),
              ]),
        ),
      ),
    ),
  ];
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

/** Who can sit on a seat: ourselves, the regulars, nobody, and for the host anyone here. */
function chooser(
  room: RoomView,
  seat: number,
  you: string,
  host: boolean,
  on: LobbyActions,
): HTMLElement {
  const id = room.seats[seat];
  const then = (f: () => void) => () => {
    on.choose(undefined);
    f();
  };
  return h(
    'div',
    { class: 'chooser', role: 'group', 'aria-label': `Who sits on seat ${seat + 1}` },
    ...room.people
      .filter((p) => !p.bot && p.connected && p.id !== id && (host || p.id === you))
      .map((p) =>
        h(
          'button',
          { click: then(() => on.sit(seat, p.id)) },
          medal(p),
          h('b', {}, p.id === you ? 'You' : p.name),
        ),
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
            h('b', {}, id === you ? 'Just watch' : 'Empty'),
          ),
        ]
      : []),
  );
}

/** What is played next. Anyone may change it; then everybody has to agree again. */
function terms(
  s: RoomSetup,
  resuming: boolean,
  change: (s: Partial<RoomSetup>) => void,
): HTMLElement[] {
  const row = <T extends string | number>(
    label: string,
    options: Options<T>,
    value: T,
    key: keyof RoomSetup,
  ): HTMLElement =>
    field(
      label,
      segmented(label, options, value, (v) => change({ [key]: v })),
    );
  return [
    ...(resuming
      ? []
      : [
          row('Game', ROOM_GAMES, s.game, 'game'),
          ...(s.game === 'snooker' ? [row('Reds', REDS, s.reds, 'reds')] : []),
          ...(isSide(s.game) ? [] : [row('Race to', RACES, s.bestOf, 'bestOf')]),
          ...(s.game === 'darts' ? dartsTerms(s.darts, (darts) => change({ darts })) : []),
          ...(s.game === 'foosball' ? foosTerms(s.foos, (foos) => change({ foos })) : []),
        ]),
    ...(isSide(s.game)
      ? []
      : [
          row('Aim help', AIM_LEVELS, s.aimHelp, 'aimHelp'),
          field(
            'Cloth',
            swatches<Cloth>('Cloth', CLOTH_OPTIONS, s.cloth, (cloth) => change({ cloth })),
          ),
        ]),
  ];
}

/** One choice of the darts or foosball terms, as a row of the lobby. */
function pick<T extends string>(
  label: string,
  options: Options<T>,
  value: T,
  change: (v: T) => void,
): HTMLElement {
  return field(label, segmented(label, options, value, change));
}

function dartsTerms(d: DartsTerms, change: (d: DartsTerms) => void): HTMLElement[] {
  return [
    pick(
      'Darts game',
      DARTS_ROOM_GAMES.map((g) => [g, DARTS_NAMES[g]] as const),
      d.game,
      (game) => change({ ...d, game }),
    ),
    ...(d.game === '501' || d.game === '301'
      ? [
          pick(
            'Finish',
            [
              ['double', 'Double out'],
              ['straight', 'Straight out'],
            ],
            d.doubleOut ? 'double' : 'straight',
            (v) => change({ ...d, doubleOut: v === 'double' }),
          ),
        ]
      : []),
    pick(
      'Legs',
      LEG_CHOICES.map((n) => [String(n), String(n)] as const),
      String(d.legs),
      (v) => change({ ...d, legs: Number(v) as DartsTerms['legs'] }),
    ),
    pick(
      'With four',
      [
        ['own', 'Each alone'],
        ['pairs', '2 v 2'],
      ],
      d.pairs ? 'pairs' : 'own',
      (v) => change({ ...d, pairs: v === 'pairs' }),
    ),
  ];
}

function foosTerms(f: FoosTerms, change: (f: FoosTerms) => void): HTMLElement[] {
  return [
    pick(
      'Goals',
      RULES.goals.map((n) => [String(n), String(n)] as const),
      String(f.goals),
      (v) => change({ ...f, goals: Number(v) as FoosTerms['goals'] }),
    ),
    pick(
      'Games',
      [
        ['1', 'One'],
        ['3', 'Best of 3'],
      ],
      String(f.games),
      (v) => change({ ...f, games: Number(v) as FoosTerms['games'] }),
    ),
  ];
}
