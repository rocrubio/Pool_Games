import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { think } from '../../src/bots/think';
import { DEFAULT_LOOK } from '../../src/characters/look';
import type { Snapshot } from '../../src/game/matchCore';
import { localMatch } from '../../src/game/matchSession';
import { DEFAULT_ROOM, HostRoom, type SavedRoom } from '../../src/net/hostRoom';
import { PROTOCOL, type RoomView, type ToClient, type ToHost } from '../../src/net/protocol';
import { createRng } from '../../src/physics/dmath';

const brain: Parameters<typeof localMatch>[5] = (m, chalk, level, seed) =>
  Promise.resolve(think(m, chalk, level, seed));

function open(from?: SavedRoom, n = 0) {
  const rng = createRng(5);
  let saved: SavedRoom | undefined;
  const room = new HostRoom(from ?? { code: 'ABC234', setup: { ...DEFAULT_ROOM, bestOf: 3 } }, {
    token: () => `token-${n++}`.padEnd(12, 'x').split('').reverse().join(''),
    seed: () => Math.floor(rng() * 2 ** 32),
    now: () => 0,
    save: (s) => (saved = s && (JSON.parse(JSON.stringify(s)) as SavedRoom)),
    brain,
  });
  const join = (name: string, host = false, token?: string) => {
    const got: ToClient[] = [];
    const line = room.connect({ send: (m) => got.push(m), close: () => undefined }, host);
    const say = (m: ToHost) => line.receive(JSON.stringify(m));
    say({ t: 'hello', v: PROTOCOL, name, look: DEFAULT_LOOK, ...(token ? { token } : {}) });
    const welcome = got.find((m) => m.t === 'welcome')!;
    const last = <T extends ToClient['t']>(t: T) =>
      got.filter((m): m is ToClient & { t: T } => m.t === t).at(-1);
    return {
      got,
      say,
      ready: () => say({ t: 'ready', yes: true, rev: last('room')!.room.rev }),
      drop: () => line.closed(),
      you: welcome.you,
      token: welcome.token,
      get room(): RoomView {
        return last('room')!.room;
      },
      get snap(): Snapshot {
        const m = got.filter((q) => q.t === 'snap' || q.t === 'play').at(-1)!;
        return m.t === 'snap' ? m.snap : (m as ToClient & { t: 'play' }).play.after;
      },
      plays: () => got.filter((m) => m.t === 'play').length,
    };
  };
  return { room, join, saved: () => saved };
}

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());
const pass = (s: number) => vi.advanceTimersByTimeAsync(s * 1000);

describe('computer players in a room', () => {
  it('fills seats, aims in public, and plays until a frame is won', async () => {
    const { join } = open();
    const host = join('Ann', true);
    host.say({ t: 'bot', seat: 0, level: 'easy' });
    host.say({ t: 'bot', seat: 1, level: 'medium' });
    expect(host.room.people.filter((p) => p.bot).map((p) => p.name)).toEqual(['Tilly', 'Noor']);
    host.ready();
    for (let i = 0; i < 80 && host.snap.match.frame.phase !== 'over'; i++) await pass(20);
    expect(host.snap.match.frame.phase).toBe('over');
    expect(host.got.filter((m) => m.t === 'aim').length).toBeGreaterThan(host.plays() * 15);
    // Nobody but the host can move a match of computers on.
    host.say({ t: 'act', a: { k: 'next' } });
    expect(host.snap.match.frame.phase).toBe('break');
  });

  it.each(['8-ball', '9-ball', 'cutthroat', 'snooker'] as const)(
    'finishes a frame of %s with the same result on two screens',
    { timeout: 60_000 },
    async (game) => {
      const { join } = open();
      const host = join('Ann', true);
      const guest = join('Bo');
      host.say({ t: 'setup', setup: { game, reds: 6, bestOf: 1 } });
      host.say({ t: 'bot', seat: 0, level: 'medium' });
      host.say({ t: 'bot', seat: 1, level: 'medium' });
      if (game === 'cutthroat') host.say({ t: 'bot', seat: 2, level: 'medium' });
      host.ready();
      for (let i = 0; i < 300 && host.snap.match.winner === undefined; i++) {
        await pass(20);
        // Watchers cannot get in between.
        guest.say({
          t: 'shot',
          r: {
            shot: { angle: 0, power: 1, side: 0, top: 0, elevation: 0 },
            call: {},
            cue: { x: 0, y: 0 },
          },
        });
      }
      expect(host.snap.match.winner).toBeDefined();
      expect(guest.plays()).toBe(host.plays());
      expect(guest.snap).toEqual(host.snap);
    },
  );

  it('takes over from a player who dropped, who gets the seat back between frames', async () => {
    const { join, saved } = open();
    const host = join('Ann', true);
    const bo = join('Bo');
    host.ready();
    bo.ready();
    bo.drop();
    bo.say({ t: 'bot', seat: 1, level: 'hard' });
    expect(host.room.people).toHaveLength(2);
    await pass(60);
    expect(host.plays()).toBe(0);
    host.say({ t: 'bot', seat: 1, level: 'hard' });
    host.say({ t: 'bot', seat: 0, level: 'hard' });
    expect(host.room.people.filter((p) => p.bot)).toHaveLength(1);

    const back = join('Bo', false, bo.token);
    back.say({ t: 'seat', seat: 1 });
    expect(back.room.players).not.toContain(back.you);

    // The computer keeps its seat when the host reloads.
    const again = open(saved(), 100);
    const ann = again.join('Ann', true);
    const bo2 = again.join('Bo', false, bo.token);
    expect(ann.room.people.find((p) => p.id === ann.room.players![1])?.bot).toBe('hard');
    ann.say({ t: 'act', a: { k: 'ask', what: 'concede' } });
    expect(ann.snap.match.winner).toBe(1);
    bo2.say({ t: 'seat', seat: 1 });
    expect(bo2.room.players![1]).toBe(bo2.you);
    expect(bo2.room.people.some((p) => p.bot)).toBe(false);
  });

  it('a kept game brings its computer back, who plays on', async () => {
    const { join, saved } = open();
    const host = join('Ann', true);
    host.say({ t: 'bot', seat: 1, level: 'medium' });
    host.ready();
    const noor = host.room.players![1];
    host.say({ t: 'aside' });
    const before = host.snap;
    host.say({ t: 'bot', seat: 1, level: 'easy' });
    expect(host.room.people.some((p) => p.id === noor)).toBe(false);
    await pass(60);
    expect(host.plays()).toBe(0);

    const again = open(saved(), 100);
    const ann = again.join('Ann', true);
    ann.say({ t: 'bot', seat: 0, level: 'easy' });
    ann.say({ t: 'resume', id: ann.room.kept[0]!.id });
    expect(ann.room.seats.slice(0, 2)).toEqual([ann.you, noor]);
    ann.ready();
    expect(ann.snap).toEqual(before);
    if (ann.snap.match.frame.team === 0) {
      ann.say({
        t: 'shot',
        r: {
          shot: { angle: 0, power: 0.02, side: 0, top: 0, elevation: 0 },
          call: {},
          cue: ann.snap.match.balls.find((b) => b.id === 0)!,
        },
      });
    }
    for (let i = 0; i < 20 && ann.plays() < 2; i++) await pass(10);
    expect(ann.got.some((m) => m.t === 'aim' && m.seat === 1)).toBe(true);
  });

  it('declines a re-rack early on and follows a partner who concedes', async () => {
    const snaps: Snapshot[] = [];
    const { session, stop } = localMatch(
      {
        game: '8-ball',
        bestOf: 1,
        teams: [
          [0, 2],
          [1, 3],
        ],
      },
      ['a', 'b', 'c', 'd'],
      [undefined, 'easy', 'easy', 'easy'],
      () => 4,
      { play: (p) => snaps.push(p.after), snap: (s) => snaps.push(s), aim: () => undefined },
      brain,
    );
    if (!session.isMine) for (let i = 0; i < 40 && snaps.length === 0; i++) await pass(5);
    session.link.act({ k: 'ask', what: 'rerack' }, 0);
    expect([...(snaps.at(-1)!.vote?.waiting ?? [])].sort()).toEqual([1, 2, 3]);
    await pass(30);
    expect(snaps.at(-1)!.vote).toBeUndefined();
    session.link.act({ k: 'ask', what: 'concede' }, 0);
    await pass(30);
    expect(snaps.at(-1)!.match.winner).toBe(1);
    stop();
  });
});
