import type { Level } from '../bots/level';
import { Online } from '../net/online';
import type { LinkState } from '../net/peer';
import type { AvatarLook } from '../characters/look';
import type { Place, RoomSetup, RoomView, ToClient } from '../net/protocol';
import { slotFor } from '../render/room/plan';
import type { Station } from '../render/station';
import type { Game } from '../rules/types';
import { isCue, isSide, type RoomGame, type SideKind } from '../net/side';
import type { SideWho } from './side/types';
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
import { waitingFor } from '../ui/roomWords';
import { RoomBar } from '../ui/roomBar';
import type { Screen, Screens } from '../ui/screens';
import type { Held, Standing } from './drinks';
import type { Play, Snapshot } from './matchCore';
import type { MatchSession } from './matchSession';
import type { RemoteAim } from './remoteAim';
import type { Settings } from './settings';
import { loadYou } from './you';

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
  /** Whether a match of any kind is shown here. */
  hasMatch(): boolean;
  /** A darts or foosball match is on: sets it up, and says who plays. */
  sideMatch(kind: SideKind, who: SideWho): void;
  sideNews(m: ToClient): void;
  inGame(): boolean;
  news(n: { play: Play } | { snap: Snapshot }): void;
  forgetNews(): void;
  /** Goes back to the club without leaving the room. */
  stopGame(): void;
  /** Leaves the table while the others play on. */
  stepAway(): void;
  /** Steps up to the table where the match is. */
  enterMatch(): void;
  endMatch(): void;
  leave(): void;
  /** Settings of the room or who sits where changed. */
  changed(): void;
  /** We have come into a room, as the `i`th of the people in it. */
  arrive(i: number): void;
}

/** Somebody else in the room, as the club shows them. */
export interface Other {
  id: string;
  name: string;
  look: AvatarLook;
  glass: Held | undefined;
  standing: readonly Standing[];
  place: Place;
}

/** Where people are until they take their first step: in a row by the door. */
const arrival = (i: number): Place => ({ x: -3 + 0.7 * i, z: 6.9, turn: 2.7, gait: 0 });

export const isGame = (place: Station): place is Game =>
  place === '8-ball' || place === '9-ball' || place === 'snooker' || place === 'cutthroat';

/** Everything in the club that is played in a room. */
const isPlay = (place: Station): place is RoomGame => isGame(place) || isSide(place);

/** Our place in an online room, from typing the code to leaving. */
export class RoomClient {
  online: Online | undefined;
  /** Terms for a room opened from a game table. */
  wanted: Partial<RoomSetup> = {};
  /** The room and the last news, at the top of the picture while walking about. */
  readonly bar = new RoomBar({
    open: () => this.openPanel('online'),
    ready: (yes) => this.ready(yes),
    watch: () => this.watch(),
  });
  /** Where the camera goes when the panel opens; undefined leaves it where it is. */
  station: Station | undefined = 'online';
  private readonly places = new Map<string, Place>();
  /** Looks on at the table instead of walking about. */
  private watching = false;
  /** We asked to leave the table, so we do not need the panel afterwards. */
  private leaving = false;
  private drawn = '';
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

  // --- what the club needs ----------------------------------------------------------------

  /** Everyone else who is here now, for the club to draw. Empty without a room. */
  others(): Other[] {
    const people = this.room?.people ?? [];
    return people.flatMap(({ id, name, look, glass, standing = [], bot, connected }, i) =>
      bot || !connected || id === this.online!.you
        ? []
        : [{ id, name, look, glass, standing, place: this.places.get(id) ?? arrival(i) }],
    );
  }

  /** Tells the others where we stand. Call it in every frame: it sends only what is needed. */
  move(place: Place): void {
    this.online?.move(place);
  }

  /** What we hold in our hand and what we have put down. */
  setGlasses(hand: Held | undefined, standing: readonly Standing[]): void {
    this.online?.setGlasses(hand, standing);
  }

  setLook(look: AvatarLook): void {
    this.online?.setLook(look);
  }

  /** 0 for the first person in the room, 1 for the next. */
  get number(): number {
    return Math.max(0, this.room?.people.findIndex((p) => p.id === this.online!.you) ?? 0);
  }

  setName(name: string): void {
    this.joining = { ...this.joining, name };
    if (name) this.online?.send({ t: 'name', name });
  }

  /** The people on the seats of the match; undefined for a regular. */
  get looks(): (AvatarLook | undefined)[] {
    const { players, people } = this.room ?? {};
    return (players ?? []).map((id) => {
      const p = people!.find((q) => q.id === id);
      return p?.bot ? undefined : p?.look;
    });
  }

  /** Suggests a game to everyone. Nothing happens during a match or if it is the one on offer. */
  propose(game: RoomGame): void {
    const { room } = this;
    if (room && !room.players && room.setup.game !== game) {
      this.online!.send({ t: 'setup', setup: { game } });
    }
  }

  /** Whether the friends play at this table right now. */
  isOn(place: Station | undefined): boolean {
    const { players, setup } = this.room ?? {};
    if (!players || !place) return false;
    const { game } = setup!;
    if (isSide(place)) return place === game;
    return isGame(place) && isCue(game) && slotFor(place) === slotFor(game);
  }

  /** What a table stands for: the purple one is not for 9-ball while cutthroat is on offer. */
  meant(place: Station | undefined): Station | undefined {
    return place === '9-ball' && this.room?.setup.game === 'cutthroat' ? 'cutthroat' : place;
  }

  /** Something in the club was chosen. True if the room deals with it. */
  visit(place: Station): boolean {
    if (!this.room || (place !== 'online' && !isPlay(place))) return false;
    if (this.isOn(place)) {
      this.watch();
      return true;
    }
    if (isPlay(place)) this.propose(place);
    this.openPanel(place);
    return true;
  }

  /** At the table of the match, as a player or to look on. */
  get atTable(): boolean {
    return !!this.room?.players && (this.online!.seat >= 0 || this.watching);
  }

  watch(): void {
    if (!this.room?.players || !this.port.hasMatch()) return;
    this.watching = true;
    this.port.enterMatch();
  }

  /** The host who only watches regulars. */
  private get referee(): boolean {
    const players = this.room?.players;
    return (
      !!this.online?.isHost && this.online.seat < 0 && !!players && this.levels.every((l) => !!l)
    );
  }

  /** Done with this match: it is put away for everyone, if that is ours to say. */
  endTable(): void {
    if (!this.referee) return this.leaveTable();
    this.leaving = true;
    this.online!.send({ t: 'aside' });
  }

  /** A player puts the match aside for everyone; who only looks on just walks away. */
  leaveTable(): void {
    if (this.online?.seat === -1 && this.watching) {
      this.watching = false;
      this.port.stepAway();
      this.screens().show('hub');
      return;
    }
    this.leaving = true;
    this.online?.send({ t: 'aside' });
  }

  ready(yes: boolean): void {
    const { rev } = this.room ?? {};
    if (rev !== undefined) this.online!.send({ t: 'ready', yes, rev });
  }

  /** The app says which screen is up, so that chat and news fit around it. */
  shown(screen: Screen | undefined): void {
    this.bar.el.hidden = !this.room || screen !== 'hub';
    if (this.room) this.chat.show(true, screen === 'lobby');
  }

  private openPanel(station: Station | undefined): void {
    this.station = station;
    this.screens().show('lobby', 'hub');
  }

  // --- screens ------------------------------------------------------------------------------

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
    return lobbyPanel(online.room, online.you, this.status, this.choosing, {
      setup: (setup) => online.send({ t: 'setup', setup }),
      addBot: (seat, level) => online.send({ t: 'bot', seat, level }),
      sit: (seat, person) => online.send({ t: 'seat', seat, ...(person ? { person } : {}) }),
      choose: (seat) => {
        this.choosing = seat;
        this.screens().redraw('lobby');
      },
      ready: (yes) => this.ready(yes),
      resume: (id) => online.send({ t: 'resume', id }),
      drop: (id) => online.send({ t: 'drop', id }),
      watch: () => this.watch(),
      rules: () => this.screens().showRules(online.room!.setup.game, undefined, 'lobby'),
      settings: () => this.screens().show('settings', 'lobby'),
      close: () => this.screens().dismiss(),
      leave: () => this.port.leave(),
    });
  }

  /** What is wrong with the connection, if anything. */
  private get status(): string {
    if (this.link.s === 'open') return '';
    if (this.link.s === 'failed') return LINK_TEXT[this.link.why];
    return this.online?.isHost
      ? 'Opening the room. Friends can join in a moment…'
      : 'Waiting for the host to come back…';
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
      walk: (id: string, place: Place) => void this.places.set(id, place),
      chat: (from: string, text: string) => this.chat.add(from, text),
      react: (from: string, n: number) => this.chat.react(from, n),
      side: (m: ToClient) => this.port.sideNews(m),
      link: (s: LinkState) => this.onLink(s),
      ended: (text: string) => this.ended(text),
    };
    this.port.endMatch();
    const { aimHelp, cloth } = this.port.settings();
    this.online = hosting
      ? Online.host(name, loadYou(), events, own ? saved : undefined, {
          aimHelp,
          cloth,
          ...this.wanted,
        })
      : Online.join(code!, name, loadYou(), events);
  }

  private onRoom(r: RoomView): void {
    const arrived = this.joining.busy;
    if (arrived) {
      this.joining = { ...this.joining, busy: false, message: '' };
      history.replaceState(null, '', `#room=${r.code}`);
    }
    if (arrived) {
      const people = r.people.filter((p) => !p.bot);
      this.port.arrive(people.findIndex((p) => p.id === this.online!.you));
    }
    const seated = this.online!.seat >= 0;
    if (r.players) {
      this.seatPlayers();
      if (this.port.hasMatch() && this.atTable && !this.port.inGame()) this.port.enterMatch();
    } else this.matchIsOver();
    // The panel is shown once; after that it is there for whoever wants it.
    if (arrived && !seated) this.openPanel('online');
    this.leaving = false;
    this.redraw();
    this.port.changed();
  }

  /** There is no match, or no longer: whoever was at the table is back in the club. */
  private matchIsOver(): void {
    this.watching = false;
    const wasThere = this.port.inGame();
    if (wasThere) this.port.stopGame();
    if (this.port.hasMatch()) this.port.endMatch();
    this.port.forgetNews();
    if (!wasThere) return;
    if (this.leaving) this.screens().show('hub');
    else this.openPanel(undefined);
  }

  /** Draws the panel and the bar again, but not for every sip somebody takes. */
  private redraw(): void {
    const { online, room } = this;
    if (!online || !room) return;
    const people = room.people.map((p) => ({ ...p, glass: undefined, standing: undefined }));
    const now = JSON.stringify([{ ...room, people }, this.status]);
    if (now === this.drawn) return;
    this.drawn = now;
    this.bar.update(room, online.you, this.status);
    this.shown(this.screens().screen);
    this.screens().redraw('lobby');
  }

  private onLink(s: LinkState): void {
    this.link = s;
    // A guest whose first attempts failed is not in the room at all.
    if (s.s === 'failed' && !this.online?.isHost) return this.ended(LINK_TEXT[s.why]);
    this.seatPlayers();
    this.redraw();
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
    this.places.clear();
    this.watching = this.leaving = false;
    this.drawn = '';
    this.bar.el.hidden = true;
    this.chat.show(false);
    this.port.endMatch();
    if (location.hash) history.replaceState(null, '', location.pathname + location.search);
    this.port.changed();
  }

  /** Puts the people of the room on the seats of the match. */
  seatPlayers(): void {
    const { online, room } = this;
    if (online && room?.players && isSide(room.setup.game)) {
      return this.port.sideMatch(room.setup.game, this.sideWho);
    }
    const match = this.port.match();
    if (!online || !room?.players || !match) return;
    const person = (id: string | null) => room.people.find((p) => p.id === id);
    match.names = room.players.map((id) => person(id)?.name ?? 'Empty seat');
    match.mine = online.seat >= 0 ? [online.seat] : [];
    match.paused =
      (!online.isHost && this.link.s !== 'open') ||
      room.players.some((id) => !person(id)?.connected);
  }

  private get sideWho(): SideWho {
    const online = this.online!;
    const { players = [], people, ready } = this.room!;
    const here = players.map((id) => people.find((p) => p.id === id));
    return {
      names: here.map((p) => p?.name ?? 'Empty seat'),
      mine: online.seat,
      levels: this.levels,
      looks: this.looks,
      away: (!online.isHost && this.link.s !== 'open') || here.some((p) => !p?.connected),
      agreed: ready.includes(online.you),
      referee: this.referee,
    };
  }

  get context(): RoomContext | undefined {
    const { online, room } = this;
    const players = room?.players;
    if (!online || !room || !players) return undefined;
    const { people } = room;
    const seat = players.findIndex((id) => !people.find((p) => p.id === id)?.connected);
    return {
      isHost: online.isHost,
      agreed: room.ready.includes(online.you),
      keen: people
        .filter((p) => p.id !== online.you && room.ready.includes(p.id))
        .map((p) => p.name),
      waiting: waitingFor(room, online.you),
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
