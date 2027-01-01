import type { Brain } from '../bots/brain';
import { BotDriver } from '../bots/driver';
import { botName, type Level } from '../bots/level';
import { MatchCore, type Action, type ShotRequest, type Snapshot } from '../game/matchCore';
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

interface Bot {
  id: string;
  name: string;
  level: Level;
}

/** What the host's browser keeps so that a reload does not end the match. */
export interface SavedRoom {
  v: number;
  code: string;
  setup: RoomSetup;
  members: { id: string; name: string; token: string; host: boolean }[];
  bots?: Bot[];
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
  brain?: Brain;
}

export const DEFAULT_ROOM: RoomSetup = {
  game: '8-ball',
  bestOf: 1,
  reds: 15,
  aimHelp: 3,
  cloth: 'house',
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
  private bots: Bot[] = [];
  private readonly driver: BotDriver | undefined;
  private seats: (string | null)[] = Array<string | null>(SEATS).fill(null);
  private players: (string | null)[] | undefined;
  private core: MatchCore | undefined;

  constructor(
    from: { code: string; setup: RoomSetup } | SavedRoom,
    private readonly tools: HostTools,
  ) {
    this.code = from.code;
    this.setup = from.setup;
    if (tools.brain) {
      this.driver = new BotDriver(
        {
          snapshot: () => this.core?.snapshot,
          level: (seat) => this.bot(this.players?.[seat])?.level,
          paused: () => this.paused,
          seed: tools.seed,
          shoot: (seat, r) => this.shoot(seat, r),
          act: (seat, a) => this.act(seat, a),
          aim: (seat, pose) => this.broadcast({ t: 'aim', seat, pose }),
        },
        tools.brain,
      );
    }
    if (!('members' in from)) return;
    this.members = from.members.map((m) => ({ ...m, conn: undefined, talk: [] }));
    this.bots = from.bots ?? [];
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
    this.driver?.stop();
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
    const taken = [...this.members.filter((p) => p !== self), ...this.bots].map((p) => p.name);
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
    return !!this.players?.some(
      (id) => !this.bot(id) && !this.members.find((m) => m.id === id)?.conn,
    );
  }

  private bot(id: string | null | undefined): Bot | undefined {
    return this.bots.find((b) => b.id === id);
  }

  /** Puts a computer player on a seat of the lobby, or on one whose player dropped out. */
  private addBot(seat: number, level: Level): void {
    if (this.players) {
      const id = this.players[seat];
      if (id === undefined || this.bot(id) || this.members.find((p) => p.id === id)?.conn) return;
    }
    const name = botName(
      level,
      [...this.members, ...this.bots].map((p) => p.name),
    );
    const bot = { id: `bot-${this.tools.token().slice(-8)}`, name, level };
    this.bots.push(bot);
    if (this.players) this.players[seat] = bot.id;
    else this.seats[seat] = bot.id;
    this.dropBots();
    this.announce();
  }

  /** Forgets computer players that no longer sit anywhere. */
  private dropBots(): void {
    const used = [...this.seats, ...(this.players ?? [])];
    this.bots = this.bots.filter((b) => used.includes(b.id));
  }

  private get betweenFrames(): boolean {
    return this.core?.match.frame.phase === 'over';
  }

  private shoot(seat: number, r: ShotRequest): boolean {
    const play = this.paused ? undefined : this.core?.shoot(seat, r, this.tools.seed());
    if (!play) return false;
    this.driver?.played(play);
    this.broadcast({ t: 'play', play });
    this.save();
    this.driver?.update();
    return true;
  }

  private act(seat: number, a: Action): boolean {
    if (this.paused || !this.core?.act(seat, a, this.tools.seed())) return false;
    this.sendSnap();
    this.save();
    this.driver?.update();
    return true;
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
        this.seats = this.seats.map((id) => (this.isHere(id) ? id : null));
        this.dropBots();
        return this.announce();
      case 'bot':
        if (me.host) this.addBot(m.seat, m.level);
        return;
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
        // A refused shot is answered with the real state, so the sender is never stuck.
        if (!this.shoot(seat, m.r)) me.conn?.send({ t: 'snap', snap: this.core.snapshot });
        return;
      }
      case 'act': {
        const seat = this.seatOf(me);
        // With only computers playing, the host moves the match on.
        const alone = me.host && m.a.k === 'next' && !!this.players?.every((id) => this.bot(id));
        if (seat >= 0 || alone) this.act(Math.max(0, seat), m.a);
        return;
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
    if (!who) {
      // The host may also clear or move a computer player.
      if (me.host && !this.players && this.bot(m.person)) this.place(m.person!, m.seat);
      return;
    }
    if (who !== me && !me.host) return;
    if (this.players) {
      // During a match a watcher may take an empty seat, or a computer's between frames.
      if (m.seat === null || this.players.includes(who.id)) return;
      const now = this.players[m.seat];
      if (now !== null && !(this.bot(now) && this.betweenFrames)) return;
      this.players[m.seat] = who.id;
      this.seats = this.seats.map((id) => (id === who.id ? null : id));
      const free = this.seats.indexOf(null);
      if (free >= 0) this.seats[free] = who.id;
      this.dropBots();
      return this.announce();
    }
    const there = m.seat === null ? null : this.seats[m.seat]!;
    if (there && !this.bot(there) && !me.host) return;
    this.place(who.id, m.seat);
  }

  /** Seats someone in the lobby. Whoever sat there takes the seat that becomes free. */
  private place(id: string, seat: number | null): void {
    const from = this.seats.indexOf(id);
    const there = seat === null ? null : this.seats[seat]!;
    if (from >= 0) this.seats[from] = there;
    if (seat !== null) this.seats[seat] = id;
    this.dropBots();
    this.announce();
  }

  private isHere(id: string | null): boolean {
    return !!this.bot(id) || this.members.some((p) => p.id === id);
  }

  private start(): void {
    if (this.core && this.core.match.winner === undefined) return;
    const ready = this.seats.filter(
      (id) => this.bot(id) || this.members.find((p) => p.id === id)?.conn,
    );
    const players = this.core ? this.players! : ready;
    if (!fits(this.setup.game, players.length) || players.includes(null)) return;
    if (!this.core && ready.length !== this.seats.filter(Boolean).length) return;
    this.players = [...players];
    this.core = MatchCore.start(configFor(this.setup, players.length), this.tools.seed());
    this.announce();
    this.sendSnap();
    this.driver?.update();
  }

  // --- output -----------------------------------------------------------------------------

  private view(): RoomView {
    return {
      code: this.code,
      setup: this.setup,
      people: [
        ...this.members.map((m) => ({
          id: m.id,
          name: m.name,
          connected: !!m.conn,
          host: m.host,
        })),
        ...this.bots.map((b) => ({
          id: b.id,
          name: b.name,
          connected: true,
          host: false,
          bot: b.level,
        })),
      ],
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
    this.driver?.update();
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
      bots: this.bots,
      seats: this.seats,
      ...(this.players && this.core ? { players: this.players, snap: this.core.snapshot } : {}),
    });
  }
}
