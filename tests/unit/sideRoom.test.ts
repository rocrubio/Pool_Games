import { describe, expect, it } from 'vitest';
import { DEFAULT_LOOK } from '../../src/characters/look';
import { activeSeat, type DartsState } from '../../src/darts/match';
import { FoosballMatch, readKeptFoosball, type FoosState } from '../../src/foosball/match';
import { unpackSim } from '../../src/foosball/pack';
import type { SimState } from '../../src/foosball/types';
import { FoosPredictor, fromBase64 } from '../../src/game/side/foosPredict';
import { parseKeptSide, worthKeeping } from '../../src/game/side/kept';
import { noStats, parseStats, recordSide } from '../../src/game/stats';
import { FoosMatch } from '../../src/net/foosMatch';
import { DEFAULT_ROOM, HostRoom, type SavedRoom } from '../../src/net/hostRoom';
import {
  PROTOCOL,
  readToClient,
  readToHost,
  type RoomSetup,
  type RoomView,
  type ToClient,
  type ToHost,
} from '../../src/net/protocol';
import { readSideSnap } from '../../src/net/side';
import { readSavedRoom } from '../../src/net/store';
import { createRng } from '../../src/physics/dmath';
import { parseSide, sideBots, sideNames, DEFAULT_SIDE } from '../../src/ui/sideSetup';

class Net {
  saved: SavedRoom | undefined;
  /** Milliseconds on the host's clock. */
  ms = 1000;
  private n = 0;
  readonly room: HostRoom;
  constructor(setup: Partial<RoomSetup>, from?: SavedRoom) {
    const rng = createRng(5);
    this.room = new HostRoom(from ?? { code: 'ABC234', setup: { ...DEFAULT_ROOM, ...setup } }, {
      token: () => `token-${from ? 'b' : 'a'}${this.n++}`.padEnd(12, 'x'),
      seed: () => Math.floor(rng() * 2 ** 32),
      now: () => this.ms,
      clock: () => this.ms,
      save: (s) => (this.saved = s && (JSON.parse(JSON.stringify(s)) as SavedRoom)),
    });
  }
  run(seconds: number, step = 16): void {
    for (let t = 0; t < seconds * 1000; t += step) {
      this.ms += step;
      this.room.tick();
    }
  }
}

class Guest {
  you = '';
  token = '';
  room!: RoomView;
  got: ToClient[] = [];
  private line;
  constructor(
    readonly net: Net,
    name: string,
    o: { host?: boolean; token?: string } = {},
  ) {
    this.line = net.room.connect(
      { send: (m) => this.receive(readToClient(JSON.stringify(m))!), close: () => undefined },
      o.host,
    );
    const token = o.token ? { token: o.token } : {};
    this.say({ t: 'hello', v: PROTOCOL, name, look: DEFAULT_LOOK, ...token });
  }
  say(m: ToHost): void {
    this.line.receive(JSON.stringify(m));
  }
  ready(): void {
    this.say({ t: 'ready', yes: true, rev: this.room.rev });
  }
  drop(): void {
    this.line.closed();
  }
  get darts(): DartsState {
    const m = [...this.got].reverse().find((g) => g.t === 'dsnap' || g.t === 'darts')!;
    return m.t === 'dsnap' ? m.state : (m as ToClient & { t: 'darts' }).throws.at(-1)!.after;
  }
  get foos(): { state: Omit<FoosState, 'sim'>; sim: SimState } {
    const m = [...this.got].reverse().find((g) => g.t === 'fsnap') as ToClient & { t: 'fsnap' };
    return { state: m.state, sim: unpackSim(fromBase64(m.sim))! };
  }
  private receive(m: ToClient): void {
    this.got.push(m);
    if (m.t === 'welcome') [this.you, this.token] = [m.you, m.token];
    if (m.t === 'room') this.room = m.room;
  }
}

/** Two friends, and the rest of the seats as asked. */
function sit(setup: Partial<RoomSetup>, bots = 0): { net: Net; host: Guest; friend: Guest } {
  const net = new Net(setup);
  const host = new Guest(net, 'Ann', { host: true });
  const friend = new Guest(net, 'Bo');
  for (let i = 0; i < bots; i++) host.say({ t: 'bot', seat: 2 + i, level: 'medium' });
  host.ready();
  friend.ready();
  return { net, host, friend };
}

const release = { aim: { x: 0, y: 0.1 }, error: { x: 0, y: 0 } };

describe('protocol for darts and foosball', () => {
  const ok = (m: unknown): boolean => !!readToHost(JSON.stringify(m));
  it('takes what is well formed', () => {
    expect(ok({ t: 'dartThrow', release })).toBe(true);
    expect(ok({ t: 'fin', n: 3, input: { role: 2, key: 'shoot', down: true, t: 4.5 } })).toBe(true);
    expect(ok({ t: 'fin', input: { key: 'fine', down: false } })).toBe(true);
    expect(ok({ t: 'fpause', yes: true })).toBe(true);
    expect(ok({ t: 'setup', setup: { game: 'darts' } })).toBe(true);
  });
  it('refuses the rest', () => {
    expect(ok({ t: 'dartThrow', release: { aim: { x: 9, y: 0 }, error: { x: 0, y: 0 } } })).toBe(
      false,
    );
    expect(ok({ t: 'dartThrow' })).toBe(false);
    expect(ok({ t: 'fin', input: { role: 7, key: 'up', down: true } })).toBe(false);
    expect(ok({ t: 'fin', input: { key: 'up', down: true } })).toBe(false);
    expect(ok({ t: 'fin', input: { role: 1, key: 'spin', down: true } })).toBe(false);
    expect(ok({ t: 'fin', n: -1, input: { key: 'tilt', down: true } })).toBe(false);
    expect(ok({ t: 'dartAim', x: 5, y: 0, ring: 0 })).toBe(false);
    expect(readSideSnap({ kind: 'darts', darts: {} })).toBeUndefined();
    expect(readSideSnap({ kind: 'foosball', foos: { goals: [1] } })).toBeUndefined();
  });
});

describe('darts in a room', () => {
  const darts = { game: '501', doubleOut: true, legs: 1, pairs: false } as const;

  it('only the thrower throws, and everyone gets the same score', () => {
    const { host, friend } = sit({ game: 'darts', darts });
    const first = activeSeat(host.darts);
    const [on, off] = first === 0 ? [host, friend] : [friend, host];
    off.say({ t: 'dartThrow', release });
    expect(host.darts.visit).toHaveLength(0);
    for (let i = 0; i < 3; i++) on.say({ t: 'dartThrow', release });
    expect(host.darts).toEqual(friend.darts);
    expect(activeSeat(host.darts)).not.toBe(first);
  });

  it('plays a regular, a visit at a time', () => {
    const net = new Net({ game: 'darts', darts });
    const host = new Guest(net, 'Ann', { host: true });
    host.say({ t: 'bot', seat: 1, level: 'hard' });
    host.ready();
    for (let i = 0; i < 30 && activeSeat(host.darts) === 0; i++)
      host.say({ t: 'dartThrow', release });
    net.run(3);
    expect(host.darts.stats[1]!.darts).toBeGreaterThan(0);
  });

  it('is put aside, survives a reload of the host and goes on where it was', () => {
    const { net, host, friend } = sit({ game: 'darts', darts: { ...darts, legs: 3 } });
    const order = [host, friend];
    // A visit each and one dart of the next.
    for (let i = 0; i < 7; i++) order[activeSeat(host.darts)]!.say({ t: 'dartThrow', release });
    const before = host.darts;
    host.say({ t: 'aside' });
    expect(host.room.kept.map((k) => k.game)).toEqual(['darts']);
    const again = new Net({}, readSavedRoom(JSON.parse(JSON.stringify(net.saved)))!);
    const h = new Guest(again, 'Ann', { host: true });
    const g = new Guest(again, 'Bo', { token: friend.token });
    g.say({ t: 'resume', id: h.room.kept[0]!.id });
    h.ready();
    g.ready();
    const after = JSON.parse(JSON.stringify(before)) as DartsState;
    expect(h.darts).toEqual(after);
    expect(h.darts.visit).toHaveLength(1);
    expect(activeSeat(g.darts)).toBe(activeSeat(before));
  });

  it('answers a throw refused because somebody is away', () => {
    const { host, friend } = sit({ game: 'darts', darts });
    const [on, off] = activeSeat(host.darts) === 0 ? [host, friend] : [friend, host];
    off.drop();
    const count = on.got.length;
    on.say({ t: 'dartThrow', release });
    expect(on.got.slice(count).map((m) => m.t)).toContain('dsnap');
  });

  it('keeps the regulars going however much is said', () => {
    const net = new Net({ game: 'darts', darts });
    const host = new Guest(net, 'Ann', { host: true });
    host.say({ t: 'bot', seat: 1, level: 'fair' });
    host.ready();
    for (let i = 0; i < 3 && activeSeat(host.darts) === 0; i++)
      host.say({ t: 'dartThrow', release });
    const { length } = host.got.filter((m) => m.t === 'darts');
    for (let i = 0; i < 12; i++) {
      net.run(0.5);
      net.room.current!.reseat();
    }
    expect(host.got.filter((m) => m.t === 'darts').length).toBeGreaterThan(length);
  });

  it('waits for a player who drops, and a regular may take over', () => {
    const { net, host, friend } = sit({ game: 'darts', darts });
    friend.drop();
    const visit = host.darts.visit.length;
    host.say({ t: 'dartThrow', release });
    expect(host.darts.visit).toHaveLength(visit);
    host.say({ t: 'bot', seat: 1, level: 'fair' });
    for (let i = 0; i < 3 && activeSeat(host.darts) === 0; i++)
      host.say({ t: 'dartThrow', release });
    net.run(4);
    expect(host.darts.stats[1]!.darts).toBeGreaterThan(0);
  });
});

describe('foosball in a room', () => {
  const foos = { goals: 3, games: 1 } as const;

  it('keeps real time however rarely it is ticked, and sends about 30 pictures a second', () => {
    const { net, friend } = sit({ game: 'foosball', foos });
    const count = (): number => friend.got.filter((m) => m.t === 'fsnap').length;
    const before = count();
    const at = friend.foos.sim.tick;
    net.run(2);
    expect(count() - before).toBeGreaterThan(40);
    expect(count() - before).toBeLessThan(75);
    net.run(3, 250);
    expect((friend.foos.sim.tick - at) / 1000).toBeGreaterThan(4.8);
  });

  it('takes keys from the sender, acknowledges them and pauses for everyone', () => {
    const { net, host, friend } = sit({ game: 'foosball', foos });
    friend.say({ t: 'fin', n: 1, input: { role: 1, key: 'up', down: true } });
    net.run(0.5);
    const last = friend.got.filter((m) => m.t === 'fsnap').at(-1) as ToClient & { t: 'fsnap' };
    expect(last.ack).toEqual([0, 1]);
    // Bar 6 is the defence of the side of seat 1.
    expect(Math.abs(friend.foos.sim.bars[6]!.s)).toBeGreaterThan(0.01);
    friend.say({ t: 'fpause', yes: true });
    expect(host.foos.state.pausedBy).toBe(1);
    const tick = host.foos.sim.tick;
    net.run(1);
    expect(host.foos.sim.tick).toBe(tick);
    host.say({ t: 'fpause', yes: false });
    net.run(4);
    expect(host.foos.state.pausedBy).toBe(-1);
  });

  it('pauses when somebody drops and when the host page hangs', () => {
    const { net, host, friend } = sit({ game: 'foosball', foos });
    net.run(1);
    friend.drop();
    expect(host.foos.state.pausedBy).toBeGreaterThanOrEqual(0);
    host.say({ t: 'bot', seat: 1, level: 'fair' });
    net.run(5);
    expect(host.foos.state.pausedBy).toBe(-1);
    net.ms += 5000;
    net.room.tick();
    expect(host.foos.state.pausedBy).toBeGreaterThanOrEqual(0);
  });

  it('plays two a side with regulars, and partners can swap', () => {
    const { net, host, friend } = sit({ game: 'foosball', foos }, 2);
    // Seats 0 and 2 of the room are one team: the defence and attack of side 0.
    expect(host.foos.state.seats.map((s) => s.side)).toEqual([0, 0, 1, 1]);
    expect(host.foos.state.seats[0]!.half).toBe('defence');
    net.run(2);
    host.say({ t: 'fswap' });
    for (let i = 0; i < 400 && host.foos.state.seats[0]!.half === 'defence'; i++) net.run(0.5);
    expect(host.foos.state.seats[0]!.half).toBe('attack');
    expect(friend.foos.state.seats).toEqual(host.foos.state.seats);
  }, 30_000);

  it('goes on with the same score, games and places after the host reloads', () => {
    const { net, host, friend } = sit({ game: 'foosball', foos: { goals: 5, games: 3 } }, 2);
    // As if some of it had been played, with the partners swapped.
    const match = (net.room.current as FoosMatch).match;
    match.state.goals = [3, 2];
    match.state.games = [1, 0];
    for (const i of [0, 1]) match.state.seats[i]!.half = i ? 'defence' : 'attack';
    friend.drop();
    expect(net.saved?.snap).toBeTruthy();
    const again = new Net({}, readSavedRoom(JSON.parse(JSON.stringify(net.saved)))!);
    const h = new Guest(again, 'Ann', { host: true });
    const g = new Guest(again, 'Bo', { token: friend.token });
    const now = (again.room.current as FoosMatch).state;
    expect([now.goals, now.games, now.config.goals, now.config.games]).toEqual([
      [3, 2],
      [1, 0],
      5,
      3,
    ]);
    expect(now.seats.map((s) => `${s.side} ${s.half}`)).toEqual([
      '0 attack',
      '0 defence',
      '1 defence',
      '1 attack',
    ]);
    // After the countdown a new ball comes through the side hole.
    again.run(5);
    expect([now.phase, now.pausedBy]).toEqual(['play', -1]);
    expect(g.foos.state.goals).toEqual([3, 2]);
    expect(h.room.players).toHaveLength(4);
    expect(host.room.players).toHaveLength(4);
  });

  it('stays finished, with its score, after the host reloads', () => {
    const { net, friend } = sit({ game: 'foosball', foos });
    const match = (net.room.current as FoosMatch).match;
    Object.assign(match.state, { phase: 'over', winner: 1, goals: [1, 3], games: [0, 1] });
    friend.say({ t: 'fpause', yes: true });
    const again = new Net(
      {},
      readSavedRoom(JSON.parse(JSON.stringify({ ...net.saved, snap: net.room.current!.keep() })))!,
    );
    const h = new Guest(again, 'Ann', { host: true });
    const { state } = h.foos;
    expect([state.phase, state.winner, state.goals, state.games]).toEqual([
      'over',
      1,
      [1, 3],
      [0, 1],
    ]);
    expect(state.seed).toBe(match.state.seed);
  });

  it('keeps a pause somebody asked for when a player comes back', () => {
    const { net, host, friend } = sit({ game: 'foosball', foos });
    net.run(1);
    friend.drop();
    const back = new Guest(net, 'Bo', { token: friend.token });
    net.run(5);
    // Only the absence had stopped play.
    expect(host.foos.state.pausedBy).toBe(-1);
    host.say({ t: 'fpause', yes: true });
    back.drop();
    new Guest(net, 'Bo', { token: friend.token });
    net.run(5);
    expect(host.foos.state.pausedBy).toBe(0);
  });

  it('lets a host who only watches regulars go on after a pause', () => {
    const net = new Net({ game: 'foosball', foos });
    const host = new Guest(net, 'Ann', { host: true });
    for (const seat of [0, 1]) host.say({ t: 'seat', seat });
    for (const seat of [0, 1]) host.say({ t: 'bot', seat, level: 'fair' });
    host.ready();
    net.run(1);
    (net.room.current as FoosMatch).pauseForAll();
    host.say({ t: 'fpause', yes: false });
    net.run(5);
    expect((net.room.current as FoosMatch).state.pausedBy).toBe(-1);
  });

  it('stops the match of regulars when the watching host asks or hides the page', () => {
    const net = new Net({ game: 'foosball', foos });
    const host = new Guest(net, 'Ann', { host: true });
    for (const seat of [0, 1]) host.say({ t: 'seat', seat });
    for (const seat of [0, 1]) host.say({ t: 'bot', seat, level: 'fair' });
    host.ready();
    net.run(1);
    const match = net.room.current as FoosMatch;
    for (const stop of [
      () => host.say({ t: 'fpause', yes: true }),
      // What the page does when it is hidden: the host has no seat.
      () => match.pauseForAll(-1),
    ]) {
      stop();
      const { tick } = host.foos.sim;
      net.run(1);
      expect(match.state.pausedBy).toBeGreaterThanOrEqual(0);
      expect(host.foos.sim.tick).toBe(tick);
      host.say({ t: 'fpause', yes: false });
      net.run(5);
      expect(match.state.pausedBy).toBe(-1);
    }
  });

  it('answers only so many pings', () => {
    const net = new Net({});
    const guest = new Guest(net, 'Ann', { host: true });
    for (let i = 0; i < 100; i++) guest.say({ t: 'ping', n: i });
    expect(guest.got.filter((m) => m.t === 'pong')).toHaveLength(30);
  });
});

describe('a guest at foosball with 100 ms of delay', () => {
  it('moves its own bar at once and shows no jumps', () => {
    const rng = createRng(3);
    let now = 10_000;
    const wire: { at: number; run: () => void }[] = [];
    const guest = new FoosPredictor();
    const later = (run: () => void): number => wire.push({ at: now + 40 + rng() * 25, run });
    const match = new FoosMatch(
      // A match of two, driven by the clock of this test.
      startMatch(),
      {
        send: (m) => {
          if (m.t !== 'fsnap') return;
          const text = JSON.stringify(m);
          later(() => {
            const p = JSON.parse(text) as typeof m;
            guest.picture(p.state, fromBase64(p.sim), p.ack[1]!, 0.1, now / 1000);
          });
        },
        to: () => undefined,
        others: () => undefined,
        save: () => undefined,
        seed: () => 1,
        clock: () => now,
        level: (seat) => (seat === 0 ? 'strong' : undefined),
        away: () => false,
      },
    );
    let last: SimState | undefined;
    let worstBar = 0;
    let held = false;
    for (let frame = 0; frame < 900; frame++) {
      now += 16;
      wire.sort((a, b) => a.at - b.at);
      while (wire.length && wire[0]!.at <= now) wire.shift()!.run();
      match.tick();
      if (frame % 60 === 30) {
        held = !held;
        const input = { role: 1 as const, key: 'up' as const, down: held };
        const { n, t } = guest.input(1, input, now / 1000);
        later(() => match.message(1, { t: 'fin', n, input: { ...input, t } }));
      }
      if (!guest.state) continue;
      const shown = guest.view(now / 1000);
      // Bar 6 is ours: at full speed it moves some 15 mm in one picture.
      if (last) worstBar = Math.max(worstBar, Math.abs(shown.bars[6]!.s - last.bars[6]!.s));
      if (frame === 31) expect(shown.bars[6]!.s).not.toBe(0);
      last = shown;
    }
    expect(worstBar).toBeLessThan(0.03);
    expect(Math.abs(last!.bars[6]!.s - match.state.sim.bars[6]!.s)).toBeLessThan(0.02);
  }, 30_000);
});

describe('setup, stats and kept matches', () => {
  it('refuses a kept foosball match with names out of nowhere', () => {
    const kept = FoosballMatch.start(
      { mode: 'practice', goals: 5, games: 1, computer: [] },
      1,
    ).keep();
    expect(readKeptFoosball(kept)).toBeTruthy();
    expect(readKeptFoosball({ ...kept, config: { ...kept.config, side: 7 } })).toBeUndefined();
    const odd = [{ side: 0, half: 'toString' }];
    expect(readKeptFoosball({ ...kept, seats: odd })).toBeUndefined();
  });

  it('seats the regulars round the player', () => {
    const four = { ...DEFAULT_SIDE, four: true, half: 'attack' as const };
    expect(sideBots('foosball', four)).toEqual(['medium', 'fair', undefined, 'strong']);
    expect(sideNames(sideBots('darts', DEFAULT_SIDE))).toEqual(['You', 'Noor']);
    expect(parseSide('{"players":9,"bots":["hard","x"]}').bots).toEqual(['hard', 'fair', 'strong']);
  });

  it('records darts and foosball, and old books still open', () => {
    const s = recordSide(
      noStats(),
      {
        id: 'one',
        game: 'darts',
        sides: [
          { names: 'You', score: 1 },
          { names: 'Noor', score: 0 },
        ],
        mine: 0,
        winner: 0,
        rivals: ['Noor'],
        average: 45.25,
        checkout: 40,
      },
      '2027-01-01T00:00:00.000Z',
    );
    expect(parseStats(JSON.stringify(s))).toEqual(s);
    // The same match seen ending again, as after a reload, is not counted twice.
    const again = { id: 'one', game: 'darts' as const, sides: [], mine: 0, winner: 0, rivals: [] };
    expect(recordSide(s, again, '2027-01-02T00:00:00.000Z')).toBe(s);
    expect([s.dartsAverage, s.highCheckout, s.games.darts!.matches]).toEqual([45.3, 40, [1, 0]]);
    expect(parseStats('{"highBreak":12,"games":{}}')).toMatchObject({
      highBreak: 12,
      dartsAverage: 0,
      goals: 0,
    });
  });

  it('keeps only a match that can go on', () => {
    const { net, host, friend } = sit({ game: 'darts' });
    const on = activeSeat(host.darts) === 0 ? host : friend;
    on.say({ t: 'dartThrow', release });
    const snap = net.room.current!.keep() as Parameters<typeof worthKeeping>[0];
    expect(worthKeeping(snap)).toBe(true);
    const shelf = { darts: { id: 'a', setup: DEFAULT_SIDE, snap, when: 1 } };
    expect(parseKeptSide(JSON.stringify(shelf)).darts?.id).toBe('a');
    expect(parseKeptSide('{"darts":{"id":"a","snap":{"kind":"darts"}}}')).toEqual({});
  });
});

function startMatch(): FoosballMatch {
  return FoosballMatch.start({ mode: '1v1', goals: 7, games: 1, computer: [true, false] }, 9);
}
