import { DEFAULT_LOOK, type AvatarLook } from '../characters/look';
import type { Brain } from '../bots/brain';
import { botName, type Level } from '../bots/level';
import type { Held, Standing } from '../game/drinks';
import { DartsCore } from '../darts/match';
import { FoosballMatch } from '../foosball/match';
import { MatchCore } from '../game/matchCore';
import { CueMatch } from './cueMatch';
import { DartsMatch } from './dartsMatch';
import { FoosMatch } from './foosMatch';
import { configFor, fits, keptView, type Kept } from './kept';
import type { MatchIo, MatchSnap, RoomMatch } from './roomMatch';
import { DEFAULT_DARTS, DEFAULT_FOOS, foosSeat, isCue, sidesFor } from './side';
import {
  MAX_KEPT,
  MAX_PEOPLE,
  PROTOCOL,
  readToHost,
  SEATS,
  type Change,
  type Place,
  type RoomSetup,
  type RoomView,
  type SideMessage,
  type ToClient,
  type ToHost,
} from './protocol';

export interface Connection {
  /** `droppable` news may be left out when the link is slow. */
  send(m: ToClient, droppable?: boolean): void;
  close(): void;
}

/** What is counted so that nobody can flood the room: how many, in how many milliseconds. */
const LIMITS = {
  talk: [5, 5000],
  walk: [20, 1000],
  look: [10, 5000],
  ask: [40, 5000],
  /** Keys and aim in a darts or foosball match: many, and quick. */
  play: [1500, 5000],
} as const;
type Limited = keyof typeof LIMITS;
/** The same for pings, counted by connection: a player sends two or three a second. */
const PINGS = [30, 5000] as const;

/** How many changes back we remember who made them. */
const AUTHORS = 20;

type What = Change extends infer C ? (C extends Change ? Omit<C, 'by'> : never) : never;

interface Member {
  id: string;
  name: string;
  token: string;
  host: boolean;
  look: AvatarLook;
  conn: Connection | undefined;
  glass?: Held | undefined;
  standing?: Standing[] | undefined;
  place?: Place | undefined;
  /** Times of recent messages that are limited. */
  recent: Partial<Record<Limited, number[]>>;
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
  members: { id: string; name: string; token: string; host: boolean; look: AvatarLook }[];
  bots: Bot[];
  seats: (string | null)[];
  rev: number;
  /** The match that is being played by the first seats. */
  snap?: MatchSnap;
  kept: Kept[];
}

export interface HostTools {
  /** Unpredictable text for ids and tokens. */
  token(): string;
  seed(): number;
  now(): number;
  save(s: SavedRoom | undefined): void;
  brain?: Brain;
  /** Milliseconds that only go forwards, for the matches that run in real time. */
  clock?(): number;
}

export const DEFAULT_ROOM: RoomSetup = {
  game: '8-ball',
  bestOf: 1,
  reds: 15,
  aimHelp: 3,
  cloth: 'house',
  darts: DEFAULT_DARTS,
  foos: DEFAULT_FOOS,
};

const padded = (ids: (string | null)[]): (string | null)[] =>
  Array.from({ length: SEATS }, (_, i) => ids[i] ?? null);

/**
 * The host's side of a room: people, seats and the match. It knows nothing about the
 * network: every connection, the host's own screen included, is just a way to send messages.
 */
export class HostRoom {
  readonly code: string;
  private setup: RoomSetup;
  private members: Member[] = [];
  private bots: Bot[] = [];
  /** During a match its players have the first seats, in order. */
  private seats: (string | null)[] = padded([]);
  private match: RoomMatch | undefined;
  /** Newest first. */
  private kept: Kept[] = [];
  private resuming: string | undefined;
  private readonly ready = new Set<string>();
  private rev = 0;
  private change: Change | undefined;
  /** Who made the latest changes, the newest last. */
  private authors: string[] = [];

  constructor(
    from: { code: string; setup: RoomSetup } | SavedRoom,
    private readonly tools: HostTools,
  ) {
    this.code = from.code;
    this.setup = from.setup;
    if (!('members' in from)) return;
    this.members = from.members.map((m) => ({ ...m, conn: undefined, recent: {} }));
    this.bots = from.bots;
    this.seats = padded(from.seats);
    this.kept = from.kept;
    this.rev = from.rev + 1;
    if (from.snap) this.match = this.resume(from.snap);
  }

  /** The match that is being played, whatever its kind. */
  get current(): RoomMatch | undefined {
    return this.match;
  }

  /** Runs the matches that go by the clock. Call it often. */
  tick(): void {
    this.match?.tick();
  }

  private readonly io: MatchIo = {
    send: (m, droppable) => this.broadcast(m, droppable),
    to: (seat, m) => this.member(this.players?.[seat])?.conn?.send(m),
    others: (seat, m) => {
      const me = this.member(this.players?.[seat]);
      for (const p of this.members) if (p !== me) p.conn?.send(m);
    },
    save: () => this.save(),
    seed: () => this.tools.seed(),
    clock: () => this.tools.clock?.() ?? performance.now(),
    level: (seat) => this.bot(this.players?.[seat])?.level,
    away: () => this.paused,
  };

  private member(id: string | null | undefined): Member | undefined {
    return this.members.find((m) => m.id === id);
  }

  private resume(snap: MatchSnap): RoomMatch {
    if ('match' in snap) return new CueMatch(MatchCore.resume(snap), this.io, this.tools.brain);
    if (snap.kind === 'darts') return new DartsMatch(DartsCore.resume(snap.darts), this.io);
    return new FoosMatch(FoosballMatch.resume(snap.foos, this.tools.seed()), this.io);
  }

  private fresh(players: number): RoomMatch {
    const { setup, io } = this;
    const { game, darts, foos } = setup;
    const seed = this.tools.seed();
    if (isCue(game)) {
      const core = MatchCore.start(configFor({ ...setup, game }, players), seed);
      return new CueMatch(core, io, this.tools.brain);
    }
    if (game === 'darts') {
      const teams = sidesFor(players, darts.pairs);
      const config = { game: darts.game, doubleOut: darts.doubleOut, bestOf: darts.legs, teams };
      return new DartsMatch(DartsCore.start(config, seed), io);
    }
    const mode = players === 4 ? '2v2' : '1v1';
    const computer = Array.from(
      { length: players },
      (_, i) => !!this.bot(this.seats[foosSeat(i, players)]),
    );
    return new FoosMatch(FoosballMatch.start({ mode, ...foos, computer }, seed), io);
  }

  /** Who plays the match, by seat. */
  private get players(): (string | null)[] | undefined {
    return this.match && this.seats.slice(0, this.match.players);
  }

  private get proposed(): Kept | undefined {
    return this.kept.find((k) => k.id === this.resuming);
  }

  /** Attaches a connection. Returns what to call with its raw messages and when it closes. */
  connect(conn: Connection, host = false): { receive(raw: unknown): void; closed(): void } {
    let me: Member | undefined;
    let pings: number[] = [];
    const active = (m: Member | undefined): m is Member => m?.conn === conn;
    return {
      receive: (raw) => {
        const m = readToHost(raw);
        if (!m) return;
        if (m.t === 'ping') {
          const now = this.tools.now();
          pings = pings.filter((t) => now - t < PINGS[1]);
          if (pings.length >= PINGS[0]) return;
          pings.push(now);
          conn.send(m.n === undefined ? { t: 'pong' } : { t: 'pong', n: m.n });
        } else if (m.t === 'hello') me ??= this.enter(conn, m, host);
        else if (active(me)) this.handle(me, m);
      },
      closed: () => {
        if (active(me)) this.dropped(me);
      },
    };
  }

  close(): void {
    this.match?.stop();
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
      member.look = m.look;
    } else {
      if (this.members.length >= MAX_PEOPLE && !this.makeRoom()) {
        conn.send({ t: 'refused', why: 'full' });
        return undefined;
      }
      // Someone who left and comes back may still have a seat in a kept game.
      const known = host ? undefined : this.knownSeat(m.token);
      member = {
        id: known?.id ?? this.tools.token().slice(0, 8),
        token: known?.token ?? this.tools.token(),
        name: '',
        host,
        look: m.look,
        conn,
        recent: {},
      };
      member.name = this.uniqueName(m.name || 'Player', member);
      this.members.push(member);
      const seat = this.seats.indexOf(null);
      if (!this.match && !this.resuming && seat >= 0 && this.roomForOneMore) {
        this.seats[seat] = member.id;
        this.changed(member, { k: 'joined' });
      }
    }
    this.takeKeptSeat(member);
    conn.send({ t: 'welcome', v: PROTOCOL, you: member.id, token: member.token });
    this.announce();
    for (const { id, place } of this.members) {
      if (place && id !== member.id) conn.send({ t: 'walk', id, place });
    }
    this.match?.greet((m) => conn.send(m));
    return member;
  }

  private knownSeat(token: string | undefined): { id: string; token?: string } | undefined {
    if (token === undefined) return undefined;
    const seat = this.kept.flatMap((k) => k.seats).find((s) => s.token === token);
    return seat && !this.members.some((p) => p.id === seat.id) ? seat : undefined;
  }

  /** A player of the proposed game who comes back finds their seat free. */
  private takeKeptSeat(m: Member): void {
    const seat = this.proposed?.seats.findIndex((s) => s.id === m.id) ?? -1;
    if (seat < 0 || this.match || this.seats[seat] || this.seats.includes(m.id)) return;
    this.seats[seat] = m.id;
    this.changed(m, { k: 'joined' });
  }

  /** Something about the next match is new, so everyone has to agree again. */
  private changed(who?: Member, what?: What): void {
    this.ready.clear();
    this.rev++;
    this.authors = [...this.authors, who?.id ?? ''].slice(-AUTHORS);
    const before = this.change;
    // Wishes of one person in a row are read as one: "9-ball and a race to 3".
    if (what?.k === 'terms' && before?.k === 'terms' && before.by === who?.name) {
      what = { k: 'terms', terms: { ...before.terms, ...what.terms } };
    }
    this.change = who && what ? { ...what, by: who.name } : undefined;
  }

  /** Whether somebody who last saw `rev` knows everything since: then it was all their own doing. */
  private knows(me: Member, rev: number): boolean {
    const missed = this.rev - rev;
    if (missed < 0 || missed > this.authors.length) return false;
    return missed === 0 || this.authors.slice(-missed).every((id) => id === me.id);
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
    if (!this.seats.includes(m.id)) return;
    this.seats = this.seats.map((id) => (id === m.id ? null : id));
    this.changed(m, { k: 'gone' });
  }

  private dropped(m: Member): void {
    m.conn = undefined;
    m.place = undefined;
    m.glass = m.standing = undefined;
    this.ready.delete(m.id);
    // Players keep their seat; someone who only watched simply leaves.
    if (!this.seats.includes(m.id) && !m.host) this.remove(m);
    this.announce();
  }

  get paused(): boolean {
    return !!this.players?.some((id) => !this.bot(id) && !this.isHere(id));
  }

  /** True for a person whose connection is up. */
  private isHere(id: string | null | undefined): boolean {
    return !!this.members.find((m) => m.id === id)?.conn;
  }

  private bot(id: string | null | undefined): Bot | undefined {
    return this.bots.find((b) => b.id === id);
  }

  /** Puts a computer player on a seat before a match, or on one whose player dropped out. */
  private addBot(me: Member, seat: number, level: Level): void {
    const there = this.seats[seat];
    if (seat >= this.openSeats || this.bot(there)?.level === level) return;
    if (this.match) {
      if (!me.host || this.bot(there) || this.isHere(there)) return;
    } else if (this.isHere(there) && there !== me.id && !me.host) return;
    const name = botName(
      level,
      [...this.members, ...this.bots].map((p) => p.name),
    );
    const bot = { id: `bot-${this.tools.token().slice(-8)}`, name, level };
    this.bots.push(bot);
    this.seats[seat] = bot.id;
    this.dropBots();
    this.changed(me, { k: 'seats' });
    this.announce();
  }

  /** Forgets computer players that no longer sit anywhere. */
  private dropBots(): void {
    this.bots = this.bots.filter((b) => this.seats.includes(b.id));
  }

  /** How many seats can be used: a match or a kept game has just enough for its players. */
  private get openSeats(): number {
    return this.players?.length ?? this.proposed?.seats.length ?? SEATS;
  }

  // --- requests ---------------------------------------------------------------------------

  private handle(me: Member, m: ToHost): void {
    switch (m.t) {
      case 'chat':
      case 'react':
        if (!this.may(me, 'talk')) return;
        return this.broadcast(
          m.t === 'chat'
            ? { t: 'chat', from: me.id, name: me.name, text: m.text }
            : { t: 'react', from: me.id, name: me.name, n: m.n },
        );
      case 'walk':
        if (!this.may(me, 'walk')) return;
        me.place = m.place;
        return this.others(me, { t: 'walk', id: me.id, place: m.place });
      case 'look':
        if (!this.may(me, 'look')) return;
        me.look = m.look;
        return this.announce();
      case 'shot':
      case 'act':
      case 'aim':
        return this.play(me, m);
      case 'dartThrow':
      case 'dartAim':
      case 'dartNext':
      case 'dartTarget':
      case 'dartReset':
      case 'fin':
      case 'fpause':
      case 'fswap':
      case 'fback':
        if (this.may(me, 'play')) this.play(me, m);
        return;
      case 'bye':
        me.conn = undefined;
        this.remove(me);
        return this.announce();
      default:
        if (this.may(me, 'ask')) this.request(me, m);
    }
  }

  /** What is asked for now and then: names, drinks, seats, terms and kept games. */
  private request(me: Member, m: ToHost): void {
    switch (m.t) {
      case 'name':
        if (!m.name) return;
        me.name = this.uniqueName(m.name, me);
        return this.announce();
      case 'glasses':
        me.glass = m.hand ?? undefined;
        me.standing = m.standing.length ? m.standing : undefined;
        return this.announce();
      case 'seat':
        return this.sit(me, m);
      case 'setup':
        return this.propose(me, m.setup);
      case 'ready':
        return this.agree(me, m);
      case 'aside':
        return this.putAside(me);
      case 'resume':
        return this.proposeKept(me, m.id);
      case 'drop':
        return this.dropKept(me, m.id);
      case 'bot':
        return this.addBot(me, m.seat, m.level);
      case 'free': {
        // Gives up the seat of a player who dropped out, so that someone else can take it.
        const id = this.players?.[m.seat];
        const who = this.members.find((p) => p.id === id);
        if (!me.host || !who || who.conn) return;
        this.remove(who);
        return this.announce();
      }
    }
  }

  private play(me: Member, m: SideMessage): void {
    let seat = this.seatOf(me);
    // With only computers playing, the host moves the match on.
    const moves =
      (m.t === 'act' && m.a.k === 'next') || m.t === 'dartNext' || (m.t === 'fpause' && !m.yes);
    if (seat < 0 && me.host && moves && this.players?.every((id) => this.bot(id))) seat = 0;
    if (seat >= 0) this.match?.message(seat, m);
  }

  private seatOf(m: Member): number {
    return this.players?.indexOf(m.id) ?? -1;
  }

  private may(m: Member, what: Limited): boolean {
    const [count, time] = LIMITS[what];
    const now = this.tools.now();
    const recent = (m.recent[what] ?? []).filter((t) => now - t < time);
    m.recent[what] = recent;
    if (recent.length >= count) return false;
    recent.push(now);
    return true;
  }

  // --- deciding together ------------------------------------------------------------------

  /** Anyone may change what is played next. */
  private propose(me: Member, wanted: Partial<RoomSetup>): void {
    if (this.match) return;
    const same = (k: string, v: unknown): boolean =>
      JSON.stringify(this.setup[k as keyof RoomSetup]) === JSON.stringify(v);
    const terms = Object.fromEntries(
      Object.entries(wanted).filter(([k, v]) => !same(k, v)),
    ) as Partial<RoomSetup>;
    if (!Object.keys(terms).length) return;
    this.setup = { ...this.setup, ...terms };
    // Help and cloth may change halfway; anything else makes it another game.
    if (terms.game || terms.bestOf || terms.reds || terms.darts || terms.foos) {
      this.resuming = undefined;
    }
    this.changed(me, { k: 'terms', terms });
    this.announce();
  }

  private sit(me: Member, m: ToHost & { t: 'seat' }): void {
    const id = m.person ?? me.id;
    const { seat } = m;
    if (seat !== null && seat >= this.openSeats) return;
    if (this.match) return this.join(me, id, seat);
    const known = this.bot(id) || this.members.some((p) => p.id === id);
    if (!known || (this.isHere(id) && id !== me.id && !me.host)) return;
    // Whoever lost the connection can only be taken off their seat.
    if (!this.bot(id) && !this.isHere(id) && seat !== null && !me.host) return;
    const from = this.seats.indexOf(id);
    const there = seat === null ? null : this.seats[seat]!;
    if (from === (seat ?? -1)) return;
    if (there && !this.bot(there) && !me.host) return;
    // Whoever sat there takes the seat that becomes free.
    if (from >= 0) this.seats[from] = there;
    if (seat !== null) this.seats[seat] = id;
    this.dropBots();
    this.changed(me, { k: 'seats' });
    this.announce();
  }

  /** During a match a watcher may take an empty seat, or a computer's between frames. */
  private join(me: Member, id: string, seat: number | null): void {
    if (seat === null || (id !== me.id && !me.host)) return;
    if (!this.isHere(id) || this.seats.includes(id)) return;
    const there = this.seats[seat]!;
    if (there !== null && !(this.bot(there) && this.match!.betweenRounds)) return;
    this.seats[seat] = id;
    this.dropBots();
    this.changed();
    this.announce();
  }

  private agree(me: Member, m: ToHost & { t: 'ready' }): void {
    if (!this.knows(me, m.rev) || !this.canStart) return;
    const people = this.seats.filter((id) => id !== null && !this.bot(id));
    if (!people.includes(me.id)) {
      // A host who only watches computers starts alone.
      if (me.host && m.yes && !people.length) this.start();
      return;
    }
    if (m.yes) this.ready.add(me.id);
    else this.ready.delete(me.id);
    if (people.every((id) => this.isHere(id) && this.ready.has(id!))) this.start();
    else this.announce();
  }

  /** Whoever comes in sits down, unless the game could no longer start because of it. */
  private get roomForOneMore(): boolean {
    const { game } = this.setup;
    const filled = this.seats.filter(Boolean).length;
    return !fits(game, filled) || fits(game, filled + 1);
  }

  private get canStart(): boolean {
    if (this.match) return this.match.over && !this.players!.includes(null);
    const filled = this.seats.filter(Boolean).length;
    const kept = this.proposed;
    return kept ? filled === kept.seats.length : fits(this.setup.game, filled);
  }

  private start(): void {
    const kept = this.proposed;
    if (kept && !this.match) {
      this.match = this.resume(kept.snap);
      this.kept = this.kept.filter((k) => k !== kept);
    } else {
      const players = this.players ?? this.seats.filter(Boolean);
      this.seats = padded(players);
      this.match?.stop();
      this.match = this.fresh(players.length);
    }
    this.resuming = undefined;
    this.changed();
    this.announce();
    this.match.greet((m) => this.broadcast(m));
  }

  // --- kept games -------------------------------------------------------------------------

  /** Everyone leaves the table and stays in the room. An unfinished match is kept. */
  private putAside(me: Member): void {
    const { match } = this;
    if (!match || (this.seatOf(me) < 0 && !me.host)) return;
    const unfinished = !match.over;
    if (unfinished) {
      if (match instanceof CueMatch) match.core.cancelVote();
      const seats = this.players!.map((id) => this.keptSeat(id));
      const kept = {
        id: `game-${this.tools.token()}`,
        when: this.tools.now(),
        setup: this.setup,
        seats,
        snap: match.keep(),
      };
      this.kept = [kept, ...this.kept].slice(0, MAX_KEPT);
    }
    const { game } = match;
    match.stop();
    this.match = undefined;
    this.seats = this.seats.map((id) => (this.bot(id) || this.isHere(id) ? id : null));
    this.members = this.members.filter((p) => p.conn || p.host);
    this.changed(me, { k: 'left', game, kept: unfinished });
    this.announce();
  }

  private keptSeat(id: string | null): Kept['seats'][number] {
    const bot = this.bot(id);
    if (bot) return { id: bot.id, name: bot.name, bot: bot.level };
    const p = this.members.find((q) => q.id === id);
    return p ? { id: p.id, name: p.name, token: p.token } : { id: '', name: 'Empty seat' };
  }

  private proposeKept(me: Member, id: string | null): void {
    if (this.match) return;
    if (id === null) {
      if (!this.resuming) return;
      this.resuming = undefined;
      this.changed(me, { k: 'terms', terms: { game: this.setup.game } });
      return this.announce();
    }
    const kept = this.kept.find((k) => k.id === id);
    if (!kept || this.resuming === id) return;
    this.resuming = id;
    this.setup = kept.setup;
    for (const { id, name, bot } of kept.seats) {
      if (bot && !this.bot(id)) this.bots.push({ id, name, level: bot });
    }
    this.seats = padded(kept.seats.map((s) => (this.bot(s.id) || this.isHere(s.id) ? s.id : null)));
    this.dropBots();
    this.changed(me, { k: 'resume', game: kept.setup.game });
    this.announce();
  }

  /** Only who played it, or the host, may throw a kept game away. */
  private dropKept(me: Member, id: string): void {
    const kept = this.kept.find((k) => k.id === id);
    if (!kept || (!me.host && !kept.seats.some((s) => s.id === me.id))) return;
    this.kept = this.kept.filter((k) => k !== kept);
    if (this.resuming === id) {
      this.resuming = undefined;
      this.changed(me, { k: 'terms', terms: { game: this.setup.game } });
    }
    this.announce();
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
          look: m.look,
          ...(m.glass ? { glass: m.glass } : {}),
          ...(m.standing ? { standing: m.standing } : {}),
        })),
        ...this.bots.map((b) => ({
          id: b.id,
          name: b.name,
          connected: true,
          host: false,
          bot: b.level,
          look: DEFAULT_LOOK,
        })),
      ],
      seats: this.seats,
      ...(this.players ? { players: this.players } : {}),
      ready: [...this.ready],
      rev: this.rev,
      ...(this.change ? { change: this.change } : {}),
      kept: this.kept.map((k) => keptView(k, (id) => this.members.find((m) => m.id === id)?.name)),
      ...(this.resuming ? { resuming: this.resuming } : {}),
    };
  }

  private broadcast(m: ToClient, droppable?: boolean): void {
    for (const p of [...this.members]) p.conn?.send(m, droppable);
  }
  private others(me: Member, m: ToClient): void {
    for (const p of this.members) if (p !== me) p.conn?.send(m);
  }
  private announce(): void {
    this.match?.reseat();
    this.broadcast({ t: 'room', room: this.view() });
    this.save();
  }
  private save(): void {
    this.tools.save({
      v: PROTOCOL,
      code: this.code,
      setup: this.setup,
      members: this.members.map(({ id, name, token, host, look }) => ({
        id,
        name,
        token,
        host,
        look,
      })),
      bots: this.bots,
      seats: this.seats,
      rev: this.rev,
      ...(this.match ? { snap: this.match.keep() } : {}),
      kept: this.kept,
    });
  }
}
