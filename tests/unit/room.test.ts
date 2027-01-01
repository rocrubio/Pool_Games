import { describe, expect, it } from 'vitest';
import { DEFAULT_LOOK } from '../../src/characters/look';
import type { Snapshot } from '../../src/game/matchCore';
import { DEFAULT_ROOM, HostRoom, type SavedRoom } from '../../src/net/hostRoom';
import {
  cleanText,
  PROTOCOL,
  readToClient,
  readToHost,
  type RoomSetup,
  type RoomView,
  type ToClient,
  type ToHost,
} from '../../src/net/protocol';
import { readCode, readSavedRoom } from '../../src/net/store';
import { createRng } from '../../src/physics/dmath';
import { aimRay } from '../../src/physics/predict';
import { playShot } from '../../src/physics/shot';
import { getTable } from '../../src/physics/table';
import { obviousCall } from '../../src/rules/autoCall';
import {
  activeSeat,
  callableBalls,
  legalBalls,
  needsCall,
  needsColour,
} from '../../src/rules/match';
import { tableFor } from '../../src/rules/racks';

/** A room with fake wires: messages really go through JSON, as they do on the network. */
class Net {
  saved: SavedRoom | undefined;
  clock = 0;
  private n = 0;
  readonly room: HostRoom;
  constructor(from?: SavedRoom, setup: Partial<RoomSetup> = {}) {
    const rng = createRng(77);
    this.room = new HostRoom(from ?? { code: 'ABC234', setup: { ...DEFAULT_ROOM, ...setup } }, {
      token: () => `token-${from ? 'b' : 'a'}${this.n++}`.padEnd(12, 'x'),
      seed: () => Math.floor(rng() * 2 ** 32),
      now: () => this.clock,
      save: (s) => (this.saved = s && (JSON.parse(JSON.stringify(s)) as SavedRoom)),
    });
  }
}

class Guest {
  you = '';
  token = '';
  room!: RoomView;
  snap!: Snapshot;
  got: ToClient[] = [];
  closed = false;
  private line;
  constructor(
    readonly net: Net,
    name: string,
    o: { host?: boolean; token?: string; v?: number } = {},
  ) {
    this.line = net.room.connect(
      {
        send: (m) => this.receive(readToClient(JSON.stringify(m))!),
        close: () => (this.closed = true),
      },
      o.host,
    );
    const token = o.token ? { token: o.token } : {};
    this.say({ t: 'hello', v: o.v ?? PROTOCOL, name, look: DEFAULT_LOOK, ...token });
  }
  say(m: ToHost): void {
    this.line.receive(JSON.stringify(m));
  }
  ready(yes = true): void {
    this.say({ t: 'ready', yes, rev: this.room.rev });
  }
  raw(text: unknown): void {
    this.line.receive(text);
  }
  drop(): void {
    this.line.closed();
  }
  get seat(): number {
    return this.room.players?.indexOf(this.you) ?? -1;
  }
  count(t: ToClient['t']): number {
    return this.got.filter((m) => m.t === t).length;
  }
  private receive(m: ToClient): void {
    this.got.push(m);
    if (m.t === 'welcome') [this.you, this.token] = [m.you, m.token];
    if (m.t === 'room') this.room = m.room;
    if (m.t === 'snap') this.snap = m.snap;
    if (m.t === 'play') {
      // Every client replays the shot from the broadcast alone and must agree with the host.
      const { before, shot, chalk, seed, after } = m.play;
      const table = getTable(tableFor(after.match.config.game));
      const sim = playShot(table, before, { shot, chalk, seed });
      const spotted = JSON.stringify(after.match.balls);
      for (const b of sim.balls) {
        const end = after.match.balls.find((x) => x.id === b.id)!;
        if (
          b.state === 'on' &&
          b.id !== 0 &&
          end.state === 'on' &&
          after.match.frame.phase === 'play'
        ) {
          expect([end.x, end.y], spotted).toEqual([b.x, b.y]);
        }
      }
      this.snap = after;
    }
  }
}

/** A room in which everybody has sat down. */
const table = (n: number, setup: Partial<RoomSetup> = {}) => {
  const net = new Net(undefined, setup);
  const people = Array.from(
    { length: n },
    (_, i) => new Guest(net, `P${i + 1}`, { host: i === 0 }),
  );
  for (const p of people) {
    const { seats } = p.room;
    if (!seats.includes(p.you)) p.say({ t: 'seat', seat: seats.indexOf(null) });
  }
  return { net, people, host: people[0]! };
};
/** Everyone who has a seat agrees to start. */
const agree = (people: Guest[]): void => {
  for (const p of people) if (p.room.seats.includes(p.you)) p.ready();
};
const SOFT = { angle: Math.PI, power: 0.02, side: 0, top: 0, elevation: 0 };
const cueOf = (s: Snapshot) => {
  const { x, y } = s.match.balls.find((b) => b.id === 0)!;
  return { x, y };
};

describe('rooms', () => {
  it('seats whoever comes only if the game can then still start', () => {
    const { net, host } = table(1);
    const a = new Guest(net, 'P2');
    expect(host.room.seats).toEqual([host.you, a.you, null, null]);
    const b = new Guest(net, 'P3');
    expect(host.room.seats).toEqual([host.you, a.you, null, null]);
    // They may still sit down, and then a fourth makes it two pairs.
    b.say({ t: 'seat', seat: 2 });
    const c = new Guest(net, 'P4');
    expect(host.room.seats).toEqual([host.you, a.you, b.you, c.you]);
  });
  it('a third friend gets a seat in cutthroat, a fourth looks on', () => {
    const { net, host } = table(1, { game: 'cutthroat' });
    const [a, b] = [new Guest(net, 'P2'), new Guest(net, 'P3')];
    new Guest(net, 'P4');
    expect(host.room.seats).toEqual([host.you, a.you, b.you, null]);
  });
  it('has up to 4 people; a fifth is refused', () => {
    const { net, people } = table(4);
    expect(people[0]!.room.seats).toEqual(people.map((p) => p.you));
    const fifth = new Guest(net, 'P5');
    expect(fifth.got).toEqual([{ t: 'refused', why: 'full' }]);
    fifth.say({ t: 'chat', text: 'hi' });
    expect(people[0]!.count('chat')).toBe(0);
  });
  it('refuses another protocol version', () => {
    const { net } = table(1);
    expect(new Guest(net, 'Old', { v: 99 }).got).toEqual([{ t: 'refused', why: 'version' }]);
  });
  it('keeps names apart and never sends tokens to others', () => {
    const { net, host } = table(1);
    const a = new Guest(net, 'P1');
    expect(a.room.people.map((p) => p.name)).toEqual(['P1', 'P1 2']);
    expect(JSON.stringify(host.got.filter((m) => m.t === 'room'))).not.toContain(a.token);
  });
  it('lets people sit, watch and be moved only as allowed', () => {
    const { people } = table(3);
    const [host, a, b] = people as [Guest, Guest, Guest];
    a.say({ t: 'seat', seat: 3 });
    expect(host.room.seats).toEqual([host.you, null, b.you, a.you]);
    a.say({ t: 'seat', seat: 0 });
    a.say({ t: 'seat', seat: 1, person: b.you });
    expect(host.room.seats).toEqual([host.you, null, b.you, a.you]);
    b.say({ t: 'seat', seat: null });
    host.say({ t: 'seat', seat: 0, person: a.you });
    expect(host.room.seats).toEqual([a.you, null, null, host.you]);
  });
  it('anyone proposes; the match starts when everyone seated agrees and the seats fit', () => {
    const { people } = table(3);
    const [host, a, b] = people as [Guest, Guest, Guest];
    agree(people);
    expect(host.room.players).toBeUndefined();
    a.say({ t: 'setup', setup: { game: 'cutthroat', aimHelp: 5 } });
    expect(host.room.setup.game).toBe('cutthroat');
    expect(host.room.change).toMatchObject({ by: 'P2', k: 'terms', terms: { game: 'cutthroat' } });
    host.ready();
    a.ready();
    expect(host.room.players).toBeUndefined();
    expect(host.room.ready).toEqual([host.you, a.you]);
    b.ready();
    expect(a.room.players).toHaveLength(3);
    expect(a.room.ready).toEqual([]);
    expect(a.room.setup.aimHelp).toBe(5);
    expect(a.snap.match.config.teams).toEqual([[0], [1], [2]]);
  });
  it('4 seats make two teams: seats 1 and 3 against 2 and 4', () => {
    const { host, people } = table(4);
    agree(people);
    expect(host.snap.match.config.teams).toEqual([
      [0, 2],
      [1, 3],
    ]);
  });
});

describe('authority', () => {
  const started = () => {
    const t = table(3, { game: '9-ball' });
    const [host, a, w] = t.people as [Guest, Guest, Guest];
    w.say({ t: 'seat', seat: null });
    agree(t.people);
    const active = [host, a].find((p) => p.seat === activeSeat(host.snap.match))!;
    const idle = active === host ? a : host;
    return { ...t, host, a, w, active, idle };
  };
  const shot = (g: Guest, over = {}): ToHost => ({
    t: 'shot',
    r: { shot: { ...SOFT, ...over }, call: {}, cue: cueOf(g.snap) },
  });

  it('plays shots only from the seat whose turn it is; watchers never', () => {
    const { active, idle, w } = started();
    idle.say(shot(idle));
    w.say(shot(w));
    expect(active.count('play')).toBe(0);
    active.say(shot(active));
    for (const g of [active, idle, w]) expect(g.count('play')).toBe(1);
    expect(w.snap).toEqual(active.snap);
  });
  it('answers a refused shot with the real state', () => {
    const { active } = started();
    const before = active.count('snap');
    active.say({ t: 'shot', r: { shot: SOFT, call: {}, cue: { x: 1, y: 0 } } });
    expect(active.count('play')).toBe(0);
    expect(active.count('snap')).toBe(before + 1);
  });
  it('drops malformed or out-of-range messages', () => {
    const { active } = started();
    const bad = [
      'nonsense',
      '[]',
      'null',
      '{"t":"shot"}',
      '{"t":"toString"}',
      42,
      JSON.stringify(shot(active, { power: 1.5 })),
      JSON.stringify(shot(active, { power: null })),
      JSON.stringify(shot(active, { side: 0.6, top: 0.6 })),
      JSON.stringify(shot(active, { elevation: 3 })),
      JSON.stringify({ t: 'chat', text: 'x'.repeat(5000) }),
      JSON.stringify({ t: 'act', a: { k: 'choose', id: '__proto__' } }),
    ];
    for (const m of bad) {
      expect(readToHost(m)).toBeUndefined();
      active.raw(m);
    }
    expect(active.count('play') + active.count('chat')).toBe(0);
  });
  it('only the right seat can choose, and others cannot claim or go on early', () => {
    const { active, idle } = started();
    idle.say({ t: 'act', a: { k: 'choose', id: 'accept' } });
    idle.say({ t: 'act', a: { k: 'next' } });
    idle.say({ t: 'act', a: { k: 'claim' } });
    active.say({ t: 'act', a: { k: 'spot' } });
    expect(idle.count('snap')).toBe(1);
  });
  it('streams the aim of the active player to everyone else', () => {
    const { active, idle, w } = started();
    const aim = (g: Guest): ToHost => ({ t: 'aim', pose: { shot: SOFT, cue: cueOf(g.snap) } });
    active.say(aim(active));
    idle.say(aim(idle));
    expect([active, idle, w].map((g) => g.count('aim'))).toEqual([0, 1, 1]);
  });
  it('a re-rack needs everyone; one no cancels it', () => {
    const { active, idle } = started();
    active.say(shot(active));
    active.say({ t: 'act', a: { k: 'ask', what: 'rerack' } });
    expect(idle.snap.vote).toMatchObject({ what: 'rerack', waiting: [idle.seat] });
    idle.say(shot(idle));
    expect(idle.count('play')).toBe(1);
    idle.say({ t: 'act', a: { k: 'answer', yes: false } });
    expect(idle.snap.vote).toBeUndefined();
    expect(idle.snap.match.frame.phase).toBe('play');
    active.say({ t: 'act', a: { k: 'ask', what: 'rerack' } });
    idle.say({ t: 'act', a: { k: 'answer', yes: true } });
    expect(idle.snap.match.frame.phase).toBe('break');
  });
  it('in doubles both partners must agree to concede', () => {
    const { people, host } = table(4);
    agree(people);
    host.say({ t: 'act', a: { k: 'ask', what: 'concede' } });
    people[1]!.say({ t: 'act', a: { k: 'answer', yes: true } });
    expect(host.snap.match.winner).toBeUndefined();
    people[2]!.say({ t: 'act', a: { k: 'answer', yes: true } });
    expect(host.snap.match.winner).toBe(1);
  });
  it('a rematch needs both; leaving a finished match keeps the room but not the game', () => {
    const { host, a, w } = started();
    a.say({ t: 'act', a: { k: 'ask', what: 'concede' } });
    expect(host.snap.match.winner).toBe(host.seat);
    host.ready();
    expect(a.snap.match.winner).toBe(host.seat);
    a.ready();
    expect(a.snap.match.winner).toBeUndefined();
    a.say({ t: 'act', a: { k: 'ask', what: 'concede' } });
    a.say({ t: 'aside' });
    expect(w.room.kept).toEqual([]);
    expect(w.room.change).toMatchObject({ by: 'P2', k: 'left', kept: false });
    expect(w.room.players).toBeUndefined();
    expect(w.room.people).toHaveLength(3);
  });
});

describe('disconnects', () => {
  const pair = () => {
    const t = table(3, { game: '9-ball' });
    t.people[2]!.say({ t: 'seat', seat: null });
    agree(t.people);
    return { ...t, a: t.people[1]!, w: t.people[2]! };
  };
  it('a dropped player keeps the seat, play stops, and the token brings them back', () => {
    const { net, host, a } = pair();
    a.drop();
    expect(host.room.people.find((p) => p.id === a.you)?.connected).toBe(false);
    const active = activeSeat(host.snap.match) === host.seat;
    if (active) host.say({ t: 'shot', r: { shot: SOFT, call: {}, cue: cueOf(host.snap) } });
    expect(host.count('play')).toBe(0);
    const back = new Guest(net, 'P2', { token: a.token });
    expect(back.you).toBe(a.you);
    expect(back.seat).toBe(a.seat);
    expect(back.snap).toEqual(host.snap);
    const stranger = new Guest(net, 'X', { token: 'wrong' });
    expect(stranger.seat).toBe(-1);
  });
  it('a second tab takes over from the first', () => {
    const { net, a } = pair();
    const tab = new Guest(net, 'P2', { token: a.token });
    expect(a.got.at(-1)).toEqual({ t: 'refused', why: 'replaced' });
    expect(a.closed).toBe(true);
    a.drop();
    expect(tab.room.people.find((p) => p.id === tab.you)?.connected).toBe(true);
  });
  it('a watcher who leaves is forgotten', () => {
    const { host, w } = pair();
    w.drop();
    expect(host.room.people).toHaveLength(2);
  });
  it('the host can free a seat and a watcher can take it; nobody can take a full one', () => {
    const { host, a, w } = pair();
    w.say({ t: 'seat', seat: 1 });
    expect(w.seat).toBe(-1);
    host.say({ t: 'free', seat: 1 });
    expect(host.room.players).not.toContain(null);
    a.drop();
    host.say({ t: 'free', seat: a.seat });
    expect(host.room.players).toContain(null);
    w.say({ t: 'seat', seat: 1 });
    expect(w.seat).toBe(1);
    expect(net_paused(host)).toBe(false);
  });
  it('the host restores the room after a reload and guests come back', () => {
    const { net, host, a } = pair();
    const again = new Net(net.saved);
    const h = new Guest(again, 'P1', { host: true });
    expect(h.you).toBe(host.you);
    expect(h.snap).toEqual(host.snap);
    expect(net_paused(h)).toBe(true);
    const g = new Guest(again, 'P2', { token: a.token });
    expect(g.seat).toBe(a.seat);
    expect(net_paused(h)).toBe(false);
  });
  it('someone else cannot come in as the host with a guest line', () => {
    const { net, host } = pair();
    const fake = new Guest(net, 'P1', { token: host.token });
    expect(fake.you).not.toBe(host.you);
  });
  it('closing the room tells everyone and forgets it', () => {
    const { net, a } = pair();
    net.room.close();
    expect(a.got.at(-1)).toEqual({ t: 'closed' });
    expect(net.saved).toBeUndefined();
  });
});
const net_paused = (g: Guest): boolean =>
  g.room.players!.some((id) => !g.room.people.find((p) => p.id === id)?.connected);

describe('chat', () => {
  it('passes text on untouched, limits length and rate', () => {
    const { net, people } = table(2);
    const [host, a] = people as [Guest, Guest];
    a.say({ t: 'chat', text: '<img src=x onerror=alert(1)>' });
    expect(host.got.at(-1)).toMatchObject({ name: 'P2', text: '<img src=x onerror=alert(1)>' });
    a.say({ t: 'chat', text: 'y'.repeat(300) });
    expect((host.got.at(-1) as { text: string }).text).toHaveLength(200);
    for (let i = 0; i < 9; i++) a.say({ t: 'react', n: 1 });
    expect(host.count('react')).toBe(3);
    net.clock = 6000;
    a.say({ t: 'react', n: 99 });
    a.say({ t: 'react', n: 2 });
    expect(host.count('react')).toBe(4);
  });
  it('cleans control characters and direction marks', () => {
    expect(cleanText(' a\n\u202eb\u0000  c ', 20)).toBe('a b c');
    expect(cleanText(5, 20)).toBe('');
  });
  it('reads room codes from text and links', () => {
    expect(readCode(' abc-234 ')).toBe('ABC234');
    expect(readCode('https://x.test/Pool_Games/#room=ABC234')).toBe('ABC234');
    expect(readCode('ABC')).toBeUndefined();
  });
});

/** Straightest open pot of a legal ball, by the ghost-ball method. */
function potAngle(m: Snapshot['match'], cue: { x: number; y: number }): number | undefined {
  const t = getTable(tableFor(m.config.game));
  const R = t.spec.ballRadius;
  let best: [number, number] = [0.45, NaN];
  for (const id of legalBalls(m)) {
    const b = m.balls.find((q) => q.id === id)!;
    for (const p of t.pockets) {
      const out = Math.atan2(p.y - b.y, p.x - b.x);
      const [gx, gy] = [b.x - 2 * R * Math.cos(out), b.y - 2 * R * Math.sin(out)];
      const angle = Math.atan2(gy - cue.y, gx - cue.x);
      const cos = Math.cos(out - angle);
      if (cos > best[0] && aimRay(t, m.balls, angle)?.target === id) best = [cos, angle];
    }
  }
  return Number.isNaN(best[1]) ? undefined : best[1];
}

/** Plays with the obvious call and simple aim until the match is over. */
function playOut(people: Guest[], limit: number): number {
  const rng = createRng(5);
  let shots = 0;
  for (; shots < limit; shots++) {
    const { snap } = people[0]!;
    const { match } = snap;
    if (match.winner !== undefined) break;
    const who = people.find((p) => p.seat === activeSeat(match))!;
    if (match.frame.phase === 'choice') {
      who.say({ t: 'act', a: { k: 'choose', id: match.frame.choice!.options[0]! } });
      continue;
    }
    const pool = getTable(tableFor(match.config.game));
    const cue = cueOf(snap);
    const isBreak = match.frame.phase === 'break';
    const targets = match.balls.filter((b) => b.id > 0 && b.state === 'on');
    const t = targets[Math.floor(rng() * targets.length)]!;
    const angle = isBreak ? 0 : (potAngle(match, cue) ?? Math.atan2(t.y - cue.y, t.x - cue.x));
    const allowed = callableBalls(match);
    let call = {};
    if (needsCall(match.frame)) {
      call = obviousCall(pool, match.balls, angle, allowed) ?? { safety: true };
    } else if (needsColour(match.frame)) call = { ball: allowed[0]! };
    who.say({
      t: 'shot',
      r: { shot: { ...SOFT, angle, power: isBreak ? 0.9 : 0.25 + 0.3 * rng() }, call, cue },
    });
  }
  return shots;
}

describe('whole frames stay in step for everyone', () => {
  it.each([
    ['8-ball', 2],
    ['8-ball', 4],
    ['9-ball', 2],
    ['cutthroat', 3],
  ] as const)('%s with %i players', { timeout: 60_000 }, (game, n) => {
    const { people, host } = table(n, { game });
    agree(people);
    const shots = playOut(people, 400);
    expect(host.snap.match.winner, `${shots} shots`).toBeDefined();
    for (const p of people) expect(p.snap).toEqual(host.snap);
  });
  it('snooker with 6 reds', { timeout: 60_000 }, () => {
    const { people, host } = table(2, { game: 'snooker', reds: 6 });
    agree(people);
    playOut(people, 250);
    expect(host.snap.match.frame.snooker!.points.some((p) => p > 0)).toBe(true);
    for (const p of people) expect(p.snap).toEqual(host.snap);
  });
});

describe('deciding together', () => {
  it('any change clears the ticks, and nobody agrees to what they have not seen', () => {
    const { people } = table(2);
    const [host, a] = people as [Guest, Guest];
    host.ready();
    const seen = a.room.rev;
    host.say({ t: 'setup', setup: { game: '9-ball' } });
    expect(a.room.ready).toEqual([]);
    host.ready();
    a.say({ t: 'ready', yes: true, rev: seen });
    expect(a.room.players).toBeUndefined();
    a.ready();
    expect(a.room.players).toEqual([host.you, a.you]);
  });
  it('who changes something and agrees in one go is taken at their word', () => {
    const { people } = table(2);
    const [host, a] = people as [Guest, Guest];
    const { rev } = a.room;
    a.say({ t: 'setup', setup: { game: '9-ball' } });
    a.say({ t: 'setup', setup: { bestOf: 5 } });
    a.say({ t: 'ready', yes: true, rev });
    expect(host.room.ready).toEqual([a.you]);
    expect(host.room.change).toEqual({
      by: 'P2',
      k: 'terms',
      terms: { game: '9-ball', bestOf: 5 },
    });
    host.say({ t: 'ready', yes: true, rev });
    expect(host.room.players).toBeUndefined();
  });
  it('asking for what is already on offer changes nothing', () => {
    const { people } = table(2);
    const [host, a] = people as [Guest, Guest];
    host.ready();
    const { rev } = a.room;
    a.say({ t: 'setup', setup: { game: '8-ball' } });
    a.say({ t: 'seat', seat: 1 });
    expect(a.room.rev).toBe(rev);
    expect(a.room.ready).toEqual([host.you]);
  });
  it('a tick can be taken back, and is lost with the connection', () => {
    const { people, net } = table(2);
    const [host, a] = people as [Guest, Guest];
    a.ready();
    a.ready(false);
    host.ready();
    expect(host.room.players).toBeUndefined();
    host.ready(false);
    a.ready();
    a.drop();
    host.ready();
    expect(host.room.players).toBeUndefined();
    new Guest(net, 'P2', { token: a.token }).ready();
    expect(host.room.players).toBeDefined();
  });
  it('a guest fills free seats with computers but never moves people', () => {
    const { people } = table(3);
    const [host, a, b] = people as [Guest, Guest, Guest];
    a.say({ t: 'bot', seat: 0, level: 'hard' });
    a.say({ t: 'seat', seat: null, person: b.you });
    expect(a.room.seats).toEqual([host.you, a.you, b.you, null]);
    a.say({ t: 'bot', seat: 3, level: 'hard' });
    expect(a.room.people.at(-1)).toMatchObject({ bot: 'hard' });
    agree(people);
    expect(a.room.players).toHaveLength(4);
  });
  it('anyone can free the seat of somebody who lost the connection before the match', () => {
    const { people } = table(3);
    const [host, a, b] = people as [Guest, Guest, Guest];
    host.say({ t: 'seat', seat: 3 });
    b.drop();
    a.say({ t: 'seat', seat: null, person: b.you });
    agree([host, a]);
    expect(host.room.players).toEqual([a.you, host.you]);
  });
  it('a host who only watches computers starts alone; a guest cannot', () => {
    const { people } = table(2);
    const [host, a] = people as [Guest, Guest];
    host.say({ t: 'bot', seat: 0, level: 'easy' });
    host.say({ t: 'bot', seat: 1, level: 'fair' });
    a.ready();
    expect(host.room.players).toBeUndefined();
    host.ready();
    expect(host.room.players).toHaveLength(2);
  });
});

describe('people in the club', () => {
  const at = (x: number, over = {}) => ({ x, z: 1, turn: 0.5, gait: 1, ...over });
  it('passes steps on to the others, tells newcomers, and saves none of it', () => {
    const { net, people } = table(2);
    const [host, a] = people as [Guest, Guest];
    a.say({ t: 'walk', place: at(1) });
    expect(host.got.at(-1)).toEqual({ t: 'walk', id: a.you, place: at(1) });
    expect(a.count('walk')).toBe(0);
    const late = new Guest(net, 'P3');
    expect(late.got.filter((m) => m.t === 'walk')).toEqual([
      { t: 'walk', id: a.you, place: at(1) },
    ]);
    expect(JSON.stringify(net.saved)).not.toContain('gait');
  });
  it('limits steps and looks', () => {
    const { net, people } = table(2);
    const [host, a] = people as [Guest, Guest];
    for (let i = 0; i < 50; i++) a.say({ t: 'walk', place: at(i / 50) });
    expect(host.count('walk')).toBe(20);
    net.clock = 1001;
    a.say({ t: 'walk', place: at(2) });
    expect(host.count('walk')).toBe(21);
    const before = host.count('room');
    for (let i = 0; i < 50; i++) a.say({ t: 'look', look: { ...DEFAULT_LOOK, hair: 'afro' } });
    expect(host.count('room') - before).toBe(10);
  });
  it('shows looks and drinks; only the look survives a reload', () => {
    const { net, people } = table(2);
    const [host, a] = people as [Guest, Guest];
    a.say({ t: 'look', look: { ...DEFAULT_LOOK, hair: 'afro' } });
    const glass = { id: 'ginger-beer', sips: 4 } as const;
    const onLedge = { id: 'beer', sips: 0, x: 2, y: 0.302, z: 8.02 } as const;
    a.say({ t: 'glasses', hand: glass, standing: [onLedge] });
    const seen = () => host.room.people.find((p) => p.id === a.you)!;
    expect(seen()).toMatchObject({ look: { hair: 'afro' }, glass, standing: [onLedge] });
    // Somebody who joins later is shown the glasses too.
    const late = new Guest(net, 'P3');
    expect(late.room.people.find((p) => p.id === a.you)).toMatchObject({
      glass,
      standing: [onLedge],
    });
    a.say({ t: 'glasses', hand: null, standing: [] });
    expect(seen().glass).toBeUndefined();
    expect(seen().standing).toBeUndefined();
    a.say({ t: 'glasses', hand: glass, standing: [onLedge] });
    const h = new Guest(new Net(net.saved), 'P1', { host: true });
    const back = h.room.people.find((p) => p.id === a.you)!;
    expect(back.look.hair).toBe('afro');
    expect(back.glass).toBeUndefined();
    expect(back.standing).toBeUndefined();
  });
  it('believes only known drinks, sips from 0 to 6 and glasses that stand on something', () => {
    const say = (hand: unknown, standing: unknown) =>
      readToHost(JSON.stringify({ t: 'glasses', hand, standing }));
    const ok = { id: 'water', sips: 6 };
    const onLedge = { ...ok, x: 2, y: 0.302, z: 8.02 };
    expect(say(ok, [onLedge])).toEqual({ t: 'glasses', hand: ok, standing: [onLedge] });
    expect(say(null, [])).toBeDefined();
    for (const hand of [
      undefined,
      {},
      { id: 'mead', sips: 1 },
      { id: 'water', sips: 7 },
      { id: 'water', sips: -1 },
      { id: 'water', sips: 1.5 },
    ]) {
      expect(say(hand, []), JSON.stringify(hand)).toBeUndefined();
    }
    for (const standing of [
      undefined,
      [null],
      [ok],
      [{ ...onLedge, y: 2 }],
      [{ ...onLedge, x: 0, y: 0, z: 4.9 }],
      [{ ...onLedge, x: '2' }],
      Array.from({ length: 9 }, () => onLedge),
    ]) {
      expect(say(null, standing), JSON.stringify(standing)).toBeUndefined();
    }
  });
  it('refuses nonsense', () => {
    const walk = (place: unknown) => readToHost(JSON.stringify({ t: 'walk', place }));
    expect(walk(at(1))).toBeDefined();
    for (const bad of [
      null,
      [],
      at(99),
      at(1, { z: -50 }),
      at(1, { turn: 1e9 }),
      at(1, { gait: 2 }),
      at(1, { gait: '1' }),
      at(1, { x: null }),
    ]) {
      expect(walk(bad)).toBeUndefined();
    }
    for (const m of [
      { t: 'drink', id: 'beer' },
      { t: 'glasses' },
      { t: 'look', look: 'tall' },
      { t: 'ready', yes: 1, rev: 0 },
      { t: 'ready', yes: true },
      { t: 'resume' },
      { t: 'drop', id: '' },
      { t: 'start' },
    ]) {
      expect(readToHost(JSON.stringify(m)), JSON.stringify(m)).toBeUndefined();
    }
    expect(readToHost('{"t":"look","look":{"hair":"__proto__","skin":7}}')).toEqual({
      t: 'look',
      look: DEFAULT_LOOK,
    });
  });
});

describe('kept games', () => {
  const play = (people: Guest[], shots: number): void => {
    playOut(people, shots);
  };
  const left = (n = 2, setup: Partial<RoomSetup> = { game: '9-ball', bestOf: 5 }) => {
    const t = table(n, setup);
    for (const w of t.people.slice(2)) w.say({ t: 'seat', seat: null });
    agree(t.people);
    play(t.people, 4);
    const before = t.host.snap;
    t.people[1]!.say({ t: 'aside' });
    return { ...t, a: t.people[1]!, before };
  };

  it('a player leaves the table, everyone stays, and it goes on exactly as it was', () => {
    const { people, host, a, before } = left();
    expect(host.room.players).toBeUndefined();
    expect(host.room.seats.slice(0, 2)).toEqual([host.you, a.you]);
    expect(host.room.change).toEqual({ by: 'P2', k: 'left', game: '9-ball', kept: true });
    const [kept] = host.room.kept;
    expect(kept).toMatchObject({ game: '9-ball', players: ['P1', 'P2'], score: [0, 0] });

    host.say({ t: 'setup', setup: { game: '8-ball', bestOf: 1 } });
    agree(people);
    expect(host.snap.match.config.game).toBe('8-ball');
    host.say({ t: 'aside' });
    expect(host.room.kept.map((k) => k.game)).toEqual(['8-ball', '9-ball']);

    a.say({ t: 'resume', id: kept!.id });
    expect(host.room).toMatchObject({ resuming: kept!.id, setup: { game: '9-ball', bestOf: 5 } });
    agree(people);
    expect(host.snap).toEqual(before);
    expect(host.snap.tips).toEqual(before.tips);
    expect(host.room.kept.map((k) => k.game)).toEqual(['8-ball']);
    play(people, 3);
    expect(a.snap).toEqual(host.snap);
  });
  it('a watcher cannot break up a match', () => {
    const { people, host } = table(3, { game: '9-ball' });
    people[2]!.say({ t: 'seat', seat: null });
    agree(people);
    people[2]!.say({ t: 'aside' });
    expect(host.room.players).toHaveLength(2);
  });
  it('someone else or a computer takes the seat of a player who is gone', () => {
    const { people, host, a, before } = left(3);
    a.say({ t: 'bye' });
    const [kept] = host.room.kept;
    host.say({ t: 'resume', id: kept!.id });
    expect(host.room.seats).toEqual([host.you, null, null, null]);
    host.ready();
    expect(host.room.players).toBeUndefined();
    // A kept game has no more seats than players.
    people[2]!.say({ t: 'seat', seat: 2 });
    people[2]!.say({ t: 'bot', seat: 1, level: 'fair' });
    expect(host.room.people.at(-1)?.bot).toBe('fair');
    people[2]!.say({ t: 'seat', seat: 1 });
    agree([host, people[2]!]);
    expect(host.room.players).toEqual([host.you, people[2]!.you]);
    expect(host.snap).toEqual(before);
  });
  it('a player who left the room and comes back gets the seat again', () => {
    const { net, host, a } = left();
    a.say({ t: 'bye' });
    host.say({ t: 'resume', id: host.room.kept[0]!.id });
    const back = new Guest(net, 'Bo', { token: a.token });
    expect(back.you).toBe(a.you);
    expect(host.room.seats.slice(0, 2)).toEqual([host.you, a.you]);
    expect(host.room.kept[0]!.players).toEqual(['P1', 'Bo']);
    expect(JSON.stringify(host.got)).not.toContain(a.token);
  });
  it('survives a reload of the host, also through storage', () => {
    const { net, a, before } = left();
    const saved = readSavedRoom(JSON.parse(JSON.stringify(net.saved)));
    expect(saved?.kept).toHaveLength(1);
    const again = new Net(saved);
    const h = new Guest(again, 'P1', { host: true });
    const g = new Guest(again, 'P2', { token: a.token });
    g.say({ t: 'resume', id: h.room.kept[0]!.id });
    agree([h, g]);
    expect(h.snap).toEqual(before);
  });
  it('a damaged kept game is dropped, the room is not', () => {
    const { net } = left();
    const saved = JSON.parse(JSON.stringify(net.saved)) as SavedRoom;
    (saved.kept[0]!.snap as Snapshot).tips = [1];
    expect(readSavedRoom(saved)?.kept).toEqual([]);
    expect(readSavedRoom({ ...saved, v: 4 })).toBeUndefined();
    expect(readSavedRoom({ ...saved, kept: 'x' })?.kept).toEqual([]);
  });
  it('keeps six at most, the newest first', () => {
    const { people, host } = left();
    for (let i = 0; i < 7; i++) {
      agree(people);
      host.say({ t: 'aside' });
    }
    expect(host.room.kept).toHaveLength(6);
    expect(new Set(host.room.kept.map((k) => k.id)).size).toBe(6);
  });
  it('only its players or the host throw it away, and a new game can be chosen instead', () => {
    const { people, host, a } = left(3);
    const { id } = host.room.kept[0]!;
    people[2]!.say({ t: 'drop', id });
    expect(host.room.kept).toHaveLength(1);
    host.say({ t: 'resume', id });
    a.say({ t: 'setup', setup: { aimHelp: 1 } });
    expect(host.room.resuming).toBe(id);
    a.say({ t: 'setup', setup: { game: '8-ball' } });
    expect(host.room.resuming).toBeUndefined();
    host.say({ t: 'resume', id });
    a.say({ t: 'drop', id });
    expect(host.room).toMatchObject({ kept: [] });
    expect(host.room.resuming).toBeUndefined();
  });
  it('a question that was open is gone when the game goes on', () => {
    const { people, host } = table(2, { game: '9-ball' });
    agree(people);
    play(people, 2);
    host.say({ t: 'act', a: { k: 'ask', what: 'rerack' } });
    expect(host.snap.vote).toBeDefined();
    people[1]!.say({ t: 'aside' });
    host.say({ t: 'resume', id: host.room.kept[0]!.id });
    agree(people);
    expect(host.snap.vote).toBeUndefined();
  });
  it('when a player drops out, the other can keep the game for later', () => {
    const { net, people, host } = table(2, { game: '9-ball' });
    agree(people);
    const a = people[1]!;
    a.drop();
    host.say({ t: 'aside' });
    expect(host.room.seats).toEqual([host.you, null, null, null]);
    host.say({ t: 'resume', id: host.room.kept[0]!.id });
    const back = new Guest(net, 'P2', { token: a.token });
    agree([host, back]);
    expect(host.room.players).toEqual([host.you, a.you]);
  });
});
