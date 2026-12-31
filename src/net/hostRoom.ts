import { MatchCore, type Snapshot } from '../game/matchCore';
import type { MatchConfig } from '../rules/match';
import type { Game } from '../rules/types';
import {
  MAX_PEOPLE,
  PROTOCOL,
  readToHost,
  SEATS,
  type RoomSetup,
  type RoomView,
  type ToClient,
  type ToHost,
} from './protocol';

export interface Connection {
  send(m: ToClient): void;
  close(): void;
}

interface Member {
  id: string;
  name: string;
  token: string;
  host: boolean;
  conn: Connection | undefined;
  /** Times of recent chat messages and reactions. */
  talk: number[];
}

/** What the host's browser keeps so that a reload does not end the match. */
export interface SavedRoom {
  v: number;
  code: string;
  setup: RoomSetup;
  members: { id: string; name: string; token: string; host: boolean }[];
  seats: (string | null)[];
  players?: (string | null)[];
  snap?: Snapshot;
}

export interface HostTools {
  /** Unpredictable text for ids and tokens. */
  token(): string;
  seed(): number;
  now(): number;
  save(s: SavedRoom | undefined): void;
}

export const DEFAULT_ROOM: RoomSetup = {
  game: '8-ball',
  bestOf: 1,
  reds: 15,
  aimHelp: 3,
  cloth: 'green',
};

const TALK_LIMIT = 5;
const TALK_WINDOW = 5000;

/** How many filled seats a game can start with. */
export const fits = (game: Game, players: number): boolean =>
  game === 'cutthroat' ? players === 3 : players === 2 || players === 4;

export function configFor(s: Pick<RoomSetup, 'game' | 'bestOf' | 'reds'>, n: number): MatchConfig {
  const teams =
    n === 4
      ? [
          [0, 2],
          [1, 3],
        ]
      : Array.from({ length: n }, (_, i) => [i]);
  return {
    game: s.game,
    bestOf: s.bestOf,
    teams,
    ...(s.game === 'snooker' ? { reds: s.reds } : {}),
  };
}

/**
 * The host's side of a room: people, seats and the match. It knows nothing about the
 * network: every connection, the host's own screen included, is just a way to send messages.
 */
export class HostRoom {
  readonly code: string;
  private setup: RoomSetup;
  private members: Member[] = [];
  private seats: (string | null)[] = Array<string | null>(SEATS).fill(null);
  private players: (string | null)[] | undefined;
  private core: MatchCore | undefined;

  constructor(
    from: { code: string; setup: RoomSetup } | SavedRoom,
    private readonly tools: HostTools,
  ) {
    this.code = from.code;
    this.setup = from.setup;
    if (!('members' in from)) return;
    this.members = from.members.map((m) => ({ ...m, conn: undefined, talk: [] }));
    this.seats = from.seats;
    if (from.players && from.snap) {
      this.players = from.players;
      this.core = MatchCore.resume(from.snap);
    }
  }

  /** Attaches a connection. Returns what to call with its raw messages and when it closes. */
  connect(conn: Connection, host = false): { receive(raw: unknown): void; closed(): void } {
    let me: Member | undefined;
    const active = (m: Member | undefined): m is Member => m?.conn === conn;
    return {
      receive: (raw) => {
        const m = readToHost(raw);
        if (!m) return;
        if (m.t === 'ping') conn.send({ t: 'pong' });
        else if (m.t === 'hello') me ??= this.enter(conn, m, host);
        else if (active(me)) this.handle(me, m);
      },
      closed: () => {
        if (active(me)) this.dropped(me);
      },
    };
  }

  close(): void {
    for (const m of this.members) {
      m.conn?.send({ t: 'closed' });
      m.conn?.close();
    }
    this.members = [];
    this.tools.save(undefined);
  }

  // --- people ---------------------------------------------------------------------------

  private enter(conn: Connection, m: ToHost & { t: 'hello' }, host: boolean): Member | undefined {
    if (m.v !== PROTOCOL) {
      conn.send({ t: 'refused', why: 'version' });
      return undefined;
    }
    let member = this.members.find((p) =>
      host ? p.host : !p.host && m.token !== undefined && p.token === m.token,
    );
    if (member) {
      // The same person came back, perhaps in another tab.
      const old = member.conn;
      member.conn = conn;
      if (old && old !== conn) {
        old.send({ t: 'refused', why: 'replaced' });
        old.close();
      }
      if (m.name) member.name = this.uniqueName(m.name, member);
    } else {
      if (this.members.length >= MAX_PEOPLE && !this.makeRoom()) {
        conn.send({ t: 'refused', why: 'full' });
        return undefined;
      }
      member = {
        id: this.tools.token().slice(0, 8),
        token: this.tools.token(),
        name: '',
        host,
        conn,
        talk: [],
      };
      member.name = this.uniqueName(m.name || 'Player', member);
      this.members.push(member);
      const seat = this.seats.indexOf(null);
      if (!this.players && seat >= 0) this.seats[seat] = member.id;
    }
    conn.send({ t: 'welcome', v: PROTOCOL, you: member.id, token: member.token });
    this.announce();
    if (this.core) conn.send({ t: 'snap', snap: this.core.snapshot });
    return member;
  }

  /** Lets a newcomer have the place of someone who left the lobby without saying so. */
  private makeRoom(): boolean {
    const gone = this.members.find((p) => !p.conn && !p.host && !this.players?.includes(p.id));
    if (gone) this.remove(gone);
    return !!gone;
  }

  private uniqueName(name: string, self: Member): string {
    const taken = this.members.filter((p) => p !== self).map((p) => p.name);
    let out = name;
    for (let n = 2; taken.includes(out); n++) out = `${name} ${n}`;
    return out;
  }

  private remove(m: Member): void {
    this.members = this.members.filter((p) => p !== m);
    this.seats = this.seats.map((id) => (id === m.id ? null : id));
    this.players = this.players?.map((id) => (id === m.id ? null : id));
  }

  private dropped(m: Member): void {
    m.conn = undefined;
    const seated = this.players ? this.players.includes(m.id) : this.seats.includes(m.id);
    // Players keep their seat; someone who only watched simply leaves.
    if (!seated && !m.host) this.remove(m);
    this.pauseVote();
    this.announce();
  }

  private pauseVote(): void {
    if (!this.paused || !this.core?.snapshot.vote) return;
    this.core.cancelVote();
    this.sendSnap();
  }

  get paused(): boolean {
    return !!this.players?.some((id) => !this.members.find((m) => m.id === id)?.conn);
  }

  // --- requests ---------------------------------------------------------------------------

  private handle(me: Member, m: ToHost): void {
    switch (m.t) {
      case 'name':
        if (!m.name) return;
        me.name = this.uniqueName(m.name, me);
        return this.announce();
      case 'seat':
        return this.sit(me, m);
      case 'setup':
        if (!me.host || this.core) return;
        this.setup = { ...this.setup, ...m.setup };
        return this.announce();
      case 'start':
        if (me.host) this.start();
        return;
      case 'lobby':
        if (!me.host || !this.core) return;
        this.core = undefined;
        this.players = undefined;
        this.seats = this.seats.map((id) => (this.members.some((p) => p.id === id) ? id : null));
        return this.announce();
      case 'free': {
        // Gives up the seat of a player who dropped out, so that someone else can take it.
        const id = this.players?.[m.seat];
        const who = this.members.find((p) => p.id === id);
        if (!me.host || !who || who.conn) return;
        this.remove(who);
        return this.announce();
      }
      case 'shot': {
        const seat = this.seatOf(me);
        if (seat < 0 || !this.core) return;
        const play = this.paused ? undefined : this.core.shoot(seat, m.r, this.tools.seed());
        // A refused shot is answered with the real state, so the sender is never stuck.
        if (!play) return me.conn?.send({ t: 'snap', snap: this.core.snapshot });
        this.broadcast({ t: 'play', play });
        return this.save();
      }
      case 'act': {
        const seat = this.seatOf(me);
        if (seat < 0 || !this.core || this.paused) return;
        if (!this.core.act(seat, m.a, this.tools.seed())) return;
        this.sendSnap();
        return this.save();
      }
      case 'aim': {
        const seat = this.seatOf(me);
        if (seat < 0 || this.paused || !this.core?.isActive(seat)) return;
        for (const p of this.members) {
          if (p !== me) p.conn?.send({ t: 'aim', seat, pose: m.pose });
        }
        return;
      }
      case 'chat':
        if (this.mayTalk(me)) {
          this.broadcast({ t: 'chat', from: me.id, name: me.name, text: m.text });
        }
        return;
      case 'react':
        if (this.mayTalk(me)) {
          this.broadcast({ t: 'react', from: me.id, name: me.name, n: m.n });
        }
        return;
      case 'bye':
        me.conn = undefined;
        this.remove(me);
        this.pauseVote();
        return this.announce();
    }
  }

  private seatOf(m: Member): number {
    return this.players?.indexOf(m.id) ?? -1;
  }

  private mayTalk(m: Member): boolean {
    const now = this.tools.now();
    m.talk = m.talk.filter((t) => now - t < TALK_WINDOW);
    if (m.talk.length >= TALK_LIMIT) return false;
    m.talk.push(now);
    return true;
  }

  /** In the lobby everyone picks a free seat and the host may move people. */
  private sit(me: Member, m: ToHost & { t: 'seat' }): void {
    const who = m.person === undefined ? me : this.members.find((p) => p.id === m.person);
    if (!who || (who !== me && !me.host)) return;
    if (this.players) {
      // During a match: only an empty seat, and only for someone who is watching.
      if (m.seat === null || this.players[m.seat] !== null || this.players.includes(who.id)) return;
      this.players[m.seat] = who.id;
      this.seats = this.seats.map((id) => (id === who.id ? null : id));
      const free = this.seats.indexOf(null);
      if (free >= 0) this.seats[free] = who.id;
      return this.announce();
    }
    if (m.seat !== null && this.seats[m.seat] !== null) {
      if (!me.host) return;
      // The host swaps two people.
      const from = this.seats.indexOf(who.id);
      const other = this.seats[m.seat]!;
      if (from >= 0) this.seats[from] = other;
      this.seats[m.seat] = who.id;
      return this.announce();
    }
    this.seats = this.seats.map((id) => (id === who.id ? null : id));
    if (m.seat !== null) this.seats[m.seat] = who.id;
    this.announce();
  }

  private start(): void {
    if (this.core && this.core.match.winner === undefined) return;
    const ready = this.seats.filter((id) => this.members.find((p) => p.id === id)?.conn);
    const players = this.core ? this.players! : ready;
    if (!fits(this.setup.game, players.length) || players.includes(null)) return;
    if (!this.core && ready.length !== this.seats.filter(Boolean).length) return;
    this.players = [...players];
    this.core = MatchCore.start(configFor(this.setup, players.length), this.tools.seed());
    this.announce();
    this.sendSnap();
  }

  // --- output -----------------------------------------------------------------------------

  private view(): RoomView {
    return {
      code: this.code,
      setup: this.setup,
      people: this.members.map((m) => ({
        id: m.id,
        name: m.name,
        connected: !!m.conn,
        host: m.host,
      })),
      seats: this.seats,
      ...(this.players ? { players: this.players } : {}),
    };
  }

  private broadcast(m: ToClient): void {
    for (const p of [...this.members]) p.conn?.send(m);
  }
  private announce(): void {
    this.broadcast({ t: 'room', room: this.view() });
    this.save();
  }
  private sendSnap(): void {
    if (this.core) this.broadcast({ t: 'snap', snap: this.core.snapshot });
  }

  private save(): void {
    this.tools.save({
      v: PROTOCOL,
      code: this.code,
      setup: this.setup,
      members: this.members.map(({ id, name, token, host }) => ({ id, name, token, host })),
      seats: this.seats,
      ...(this.players && this.core ? { players: this.players, snap: this.core.snapshot } : {}),
    });
  }
}
