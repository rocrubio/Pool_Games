import type { Level } from '../bots/level';
import { Online } from '../net/online';
import type { LinkState } from '../net/peer';
import type { RoomSetup, RoomView } from '../net/protocol';
import {
  holdHost,
  isCode,
  loadHost,
  loadName,
  readCode,
  releaseHost,
  saveName,
} from '../net/store';
import type { ChatBox } from '../ui/chat';
import type { RoomContext } from '../ui/decisions';
import { lobbyPanel, onlinePanel, type OnlineState } from '../ui/lobby';
import type { Screens } from '../ui/screens';
import type { Play, Snapshot } from './matchCore';
import type { MatchSession } from './matchSession';
import type { RemoteAim } from './remoteAim';
import type { Settings } from './settings';

const LINK_TEXT = {
  'not-found': 'No room with that code is open. Check the code, or ask the host to open it again.',
  'no-connection':
    'Could not connect. Some strict networks block direct links between browsers, and there is no relay server. Try another network or a phone hotspot.',
  unsupported: 'This browser cannot connect directly to other players.',
};

/** What a room needs from the rest of the game. */
export interface RoomPort {
  settings(): Settings;
  match(): MatchSession | undefined;
  inGame(): boolean;
  news(n: { play: Play } | { snap: Snapshot }): void;
  forgetNews(): void;
  /** Goes back to the club without leaving the room. */
  stopGame(): void;
  endMatch(): void;
  leave(): void;
  /** Settings of the room or who sits where changed. */
  changed(): void;
}

/** Our place in an online room, from typing the code to leaving. */
export class RoomClient {
  online: Online | undefined;
  /** Terms for a room opened from a game table. */
  wanted: Partial<RoomSetup> = {};
  private link: LinkState = { s: 'connecting' };
  private choosing: number | undefined;
  private joining: OnlineState = {
    name: loadName(),
    code: '',
    message: '',
    busy: false,
    saved: undefined,
  };

  constructor(
    private readonly port: RoomPort,
    private readonly screens: () => Screens,
    private readonly chat: ChatBox,
    private readonly remote: RemoteAim,
  ) {
    window.addEventListener('hashchange', () => this.readLink());
    // A page brought back from the browser's cache has lost its connections.
    window.addEventListener('pageshow', (e) => {
      if (e.persisted && this.online) location.reload();
    });
  }

  get room(): RoomView | undefined {
    return this.online?.room;
  }

  /** The regular on each seat of the match. */
  get levels(): (Level | undefined)[] {
    const { players, people } = this.room ?? {};
    return players?.map((id) => people!.find((p) => p.id === id)?.bot) ?? [];
  }

  get leaveWarning(): string | undefined {
    if (!this.online) return undefined;
    return this.online.isHost ? 'Really? This closes it for everyone' : 'Really leave?';
  }

  /** Follows a room link in the address bar. */
  readLink(): void {
    const code = readCode(location.hash);
    if (!location.hash.includes('room=') || !code || code === this.online?.code) return;
    if (this.online) this.port.leave();
    this.joining = { ...this.joining, code, message: '' };
    if (loadHost()?.code === code || this.joining.name) {
      void this.enter(this.joining.name, code);
    }
    this.screens().show('online', 'hub');
  }

  joinScreen(): HTMLElement {
    const saved = this.joining.busy ? undefined : loadHost()?.code;
    return onlinePanel(
      { ...this.joining, saved },
      {
        create: (name) => void this.enter(name, saved),
        join: (name, code) => void this.enter(name, code),
        back: () => {
          this.online?.leave();
          this.close();
          this.screens().dismiss();
        },
      },
    );
  }

  lobbyScreen(): HTMLElement {
    const { online } = this;
    if (!online?.room) return this.joinScreen();
    const status =
      this.link.s === 'open'
        ? ''
        : this.link.s === 'failed'
          ? LINK_TEXT[this.link.why]
          : online.isHost
            ? 'Opening the room. Friends can join in a moment…'
            : 'Waiting for the host to come back…';
    return lobbyPanel(online.room, online.you, status, this.choosing, {
      setup: (setup) => online.send({ t: 'setup', setup }),
      addBot: (seat, level) => online.send({ t: 'bot', seat, level }),
      sit: (seat, person) => online.send({ t: 'seat', seat, ...(person ? { person } : {}) }),
      choose: (seat) => {
        this.choosing = seat;
        this.screens().redraw('lobby');
      },
      start: () => online.send({ t: 'start' }),
      rules: () => this.screens().showRules(online.room!.setup.game, undefined, 'lobby'),
      settings: () => this.screens().show('settings', 'lobby'),
      leave: () => this.port.leave(),
    });
  }

  leave(): void {
    this.online?.leave();
    this.close();
  }

  /** Opens a new room without a code, goes back to our own, or joins someone else's. */
  private async enter(typed: string, code?: string): Promise<void> {
    if (this.joining.busy) return;
    const name = typed.trim() || 'Player';
    saveName(name);
    this.joining = { ...this.joining, name, code: code ?? '', busy: true, message: 'Connecting…' };
    this.screens().redraw('online');
    const saved = loadHost();
    const own = code !== undefined && saved?.code === code;
    const hosting = (code === undefined || own) && (await holdHost());
    if (!this.joining.busy) return;
    if (code === undefined && !hosting) {
      this.joining = {
        ...this.joining,
        busy: false,
        message: 'This browser is already hosting a room in another tab.',
      };
      this.screens().redraw('online');
      return;
    }
    const events = {
      room: (r: RoomView) => this.onRoom(r),
      snap: (snap: Snapshot) => this.port.news({ snap }),
      play: (play: Play) => this.port.news({ play }),
      aim: this.remote.set.bind(this.remote),
      chat: (from: string, text: string) => this.chat.add(from, text),
      react: (from: string, n: number) => this.chat.react(from, n),
      link: (s: LinkState) => this.onLink(s),
      ended: (text: string) => this.ended(text),
    };
    this.port.endMatch();
    const { aimHelp, cloth } = this.port.settings();
    this.online = hosting
      ? Online.host(name, events, own ? saved : undefined, { aimHelp, cloth, ...this.wanted })
      : Online.join(code!, name, events);
  }

  private onRoom(r: RoomView): void {
    const screens = this.screens();
    if (this.joining.busy) {
      this.joining = { ...this.joining, busy: false, message: '' };
      history.replaceState(null, '', `#room=${r.code}`);
    }
    if (r.players) this.seatPlayers();
    else {
      if (this.port.match() || this.port.inGame()) {
        this.port.stopGame();
        this.port.endMatch();
      }
      this.port.forgetNews();
      if (screens.screen === 'lobby') screens.redraw('lobby');
      else if (!screens.inside('lobby')) screens.show('lobby');
      this.chat.show(true, true);
    }
    this.port.changed();
  }

  private onLink(s: LinkState): void {
    this.link = s;
    // A guest whose first attempts failed is not in the room at all.
    if (s.s === 'failed' && !this.online?.isHost) return this.ended(LINK_TEXT[s.why]);
    this.seatPlayers();
    this.screens().redraw('lobby');
    this.port.changed();
  }

  private ended(message: string): void {
    const { code } = this.online ?? { code: '' };
    this.online?.leave();
    this.close();
    this.port.stopGame();
    this.joining = { ...this.joining, code: isCode(code) ? code : '', message };
    this.screens().show('online', 'hub');
  }

  private close(): void {
    this.joining = { ...this.joining, busy: false, message: '', code: '' };
    this.choosing = undefined;
    if (!this.online) return;
    this.online = undefined;
    releaseHost();
    this.link = { s: 'connecting' };
    this.remote.clear();
    this.chat.show(false);
    this.port.endMatch();
    if (location.hash) history.replaceState(null, '', location.pathname + location.search);
    this.port.changed();
  }

  /** Puts the people of the room on the seats of the match. */
  seatPlayers(): void {
    const { online, room } = this;
    const match = this.port.match();
    if (!online || !room?.players || !match) return;
    const person = (id: string | null) => room.people.find((p) => p.id === id);
    match.names = room.players.map((id) => person(id)?.name ?? 'Empty seat');
    match.mine = online.seat >= 0 ? [online.seat] : [];
    match.paused =
      (!online.isHost && this.link.s !== 'open') ||
      room.players.some((id) => !person(id)?.connected);
  }

  get context(): RoomContext | undefined {
    const { online, room } = this;
    const players = room?.players;
    if (!online || !room || !players) return undefined;
    const { people } = room;
    const seat = players.findIndex((id) => !people.find((p) => p.id === id)?.connected);
    return {
      isHost: online.isHost,
      hostLost: !online.isHost && this.link.s !== 'open',
      watching: online.seat < 0,
      bots: players.flatMap((id, i) => {
        const p = people.find((q) => q.id === id);
        return p?.bot ? [{ seat: i, name: p.name }] : [];
      }),
      ...(seat < 0
        ? {}
        : { missing: { seat, name: people.find((p) => p.id === players[seat])?.name } }),
    };
  }
}
