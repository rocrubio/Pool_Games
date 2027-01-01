import { workerBrain } from '../bots/brain';
import type { AvatarLook } from '../characters/look';
import type { Held, Standing } from '../game/drinks';
import type { Action, Play, ShotRequest, Snapshot } from '../game/matchCore';
import { FoosMatch } from './foosMatch';
import { DEFAULT_ROOM, HostRoom, type SavedRoom } from './hostRoom';
import { GuestPeer, HostPeer, type LinkState } from './peer';
import {
  PROTOCOL,
  readToClient,
  type AimPose,
  type Place,
  type RoomSetup,
  type RoomView,
  type ToClient,
  type ToHost,
} from './protocol';
import { loadToken, newCode, newToken, saveHost, saveToken } from './store';

export interface OnlineEvents {
  room(r: RoomView): void;
  snap(s: Snapshot): void;
  play(p: Play): void;
  aim(seat: number, pose: AimPose): void;
  walk(id: string, place: Place): void;
  chat(name: string, text: string, mine: boolean): void;
  react(name: string, n: number): void;
  link(s: LinkState): void;
  /** News of a darts or foosball match. */
  side(m: ToClient): void;
  ended(text: string): void;
}

const REFUSED = {
  full: 'That room is full: at most 4 people can be in it.',
  version: 'The host has another version of the game. Everyone should reload the page.',
  replaced: 'You joined this room from another tab, so this one was disconnected.',
};

/** Milliseconds between two steps sent, and between two looks while somebody is choosing. */
const STEP_EVERY = 100;
const LOOK_EVERY = 700;
const REST_AFTER = 1500;
/** Milliseconds between two ticks of the host's matches, and between two timings of the line. */
const TICK = 16;
const TIME_EVERY = 500;

const moved = (a: Place, b: Place): boolean =>
  Math.hypot(a.x - b.x, a.z - b.z) > 0.01 ||
  Math.abs(Math.sin((a.turn - b.turn) / 2)) > 0.005 ||
  Math.abs(a.gait - b.gait) > 0.04;

const newSeed = (): number => crypto.getRandomValues(new Uint32Array(1))[0]!;

/** One person's place in a room. The host uses the same path as everyone else. */
export class Online {
  room: RoomView | undefined;
  you = '';
  private stopped = false;
  private place: Place | undefined;
  private steppedAt = 0;
  private rested = false;
  private glasses: { hand: Held | null; standing: Standing[] } = { hand: null, standing: [] };
  private lookTimer: number | undefined;
  /** The way to the host and back, in milliseconds, smoothed. 0 for the host. */
  rtt = 0;
  /** The room itself, on the host's computer. */
  private hosted: HostRoom | undefined;
  private timers: number[] = [];

  private constructor(
    readonly code: string,
    readonly isHost: boolean,
    private name: string,
    private look: AvatarLook,
    private readonly on: OnlineEvents,
  ) {}

  private post: (text: string) => void = () => undefined;
  private shut: () => void = () => undefined;

  static host(
    name: string,
    look: AvatarLook,
    on: OnlineEvents,
    saved?: SavedRoom,
    setup?: Partial<RoomSetup>,
  ): Online {
    const code = saved?.code ?? newCode();
    const me = new Online(code, true, name, look, on);
    const room = new HostRoom(saved ?? { code, setup: { ...DEFAULT_ROOM, ...setup } }, {
      token: newToken,
      seed: newSeed,
      now: () => Date.now(),
      save: saveHost,
      brain: workerBrain,
    });
    const line = room.connect(
      { send: (m) => me.receive(JSON.stringify(m)), close: () => undefined },
      true,
    );
    me.post = (text) => line.receive(text);
    me.hosted = room;
    me.timers.push(window.setInterval(() => room.tick(), TICK));
    // A hidden page hardly runs at all: foosball waits.
    const hidden = (): void => {
      if (document.hidden && room.current instanceof FoosMatch) room.current.pauseForAll(me.seat);
    };
    document.addEventListener('visibilitychange', hidden);
    const peer = new HostPeer(room, (s) => me.stopped || on.link(s));
    me.shut = () => {
      document.removeEventListener('visibilitychange', hidden);
      room.close();
      // Long enough for "room closed" to reach the guests.
      window.setTimeout(peer.stop, 500);
    };
    // The caller needs the object before the first messages arrive.
    queueMicrotask(() => me.hello());
    return me;
  }

  static join(code: string, name: string, look: AvatarLook, on: OnlineEvents): Online {
    const me = new Online(code, false, name, look, on);
    const peer = new GuestPeer(code, {
      opened: () => me.hello(),
      receive: (raw) => me.receive(raw),
      status: (s) => me.stopped || on.link(s),
    });
    me.post = (text) => peer.send(text);
    me.timers.push(
      window.setInterval(() => {
        // Only a foosball match needs to know.
        if (me.room?.players && me.room.setup.game === 'foosball') {
          me.send({ t: 'ping', n: Math.round(performance.now()) });
        }
      }, TIME_EVERY),
    );
    me.shut = () => {
      peer.send(JSON.stringify({ t: 'bye' }));
      window.setTimeout(peer.stop, 300);
    };
    return me;
  }

  send(m: ToHost): void {
    this.post(JSON.stringify(m));
  }
  shoot(r: ShotRequest): void {
    this.send({ t: 'shot', r });
  }
  act(a: Action): void {
    this.send({ t: 'act', a });
  }

  /**
   * May be called in every frame: sends about ten steps a second while something moves, and the
   * resting place once more, in case the host was too busy for the last step.
   */
  move(place: Place): void {
    const wait = performance.now() - this.steppedAt;
    const still = !!this.place && !moved(this.place, place);
    if (still ? this.rested || wait < REST_AFTER : wait < STEP_EVERY) return;
    this.rested = still;
    this.steppedAt = performance.now();
    this.place = { ...place, turn: place.turn % (2 * Math.PI) };
    if (this.you) this.send({ t: 'walk', place: this.place });
  }

  /** Call it whenever a glass changed, or in every frame: it sends only what is new. */
  setGlasses(hand: Held | undefined, standing: readonly Standing[]): void {
    const now = {
      hand: hand ?? null,
      standing: standing.map(({ id, sips, x, y, z }) => ({ id, sips, x, y, z })),
    };
    if (JSON.stringify(now) === JSON.stringify(this.glasses)) return;
    this.glasses = now;
    if (this.you) this.send({ t: 'glasses', ...now });
  }

  setLook(look: AvatarLook): void {
    this.look = look;
    this.lookTimer ??= window.setTimeout(() => {
      this.lookTimer = undefined;
      if (!this.stopped) this.send({ t: 'look', look: this.look });
    }, LOOK_EVERY);
  }

  leave(): void {
    if (this.stopped) return;
    this.stopped = true;
    this.timers.forEach((t) => window.clearInterval(t));
    this.shut();
  }

  /** The foosball match, on the host's computer. */
  get foos(): FoosMatch | undefined {
    const match = this.hosted?.current;
    return match instanceof FoosMatch ? match : undefined;
  }

  /** The seat of the match this person plays from, or -1 for a watcher. */
  get seat(): number {
    return this.room?.players?.indexOf(this.you) ?? -1;
  }

  private hello(): void {
    const token = this.isHost ? undefined : loadToken(this.code);
    this.send({
      t: 'hello',
      v: PROTOCOL,
      name: this.name,
      look: this.look,
      ...(token ? { token } : {}),
    });
  }

  private receive(raw: unknown): void {
    const m = this.stopped ? undefined : readToClient(raw);
    if (m) this.dispatch(m);
  }

  private dispatch(m: ToClient): void {
    switch (m.t) {
      case 'welcome':
        this.you = m.you;
        if (!this.isHost) saveToken(this.code, m.token);
        // A host who reloaded has forgotten what is never saved.
        if (this.place) this.send({ t: 'walk', place: this.place });
        if (this.glasses.hand || this.glasses.standing.length) {
          this.send({ t: 'glasses', ...this.glasses });
        }
        return;
      case 'room':
        this.room = m.room;
        this.name = m.room.people.find((p) => p.id === this.you)?.name ?? this.name;
        return this.on.room(m.room);
      case 'snap':
        return this.on.snap(m.snap);
      case 'play':
        return this.on.play(m.play);
      case 'aim':
        return this.on.aim(m.seat, m.pose);
      case 'walk':
        return this.on.walk(m.id, m.place);
      case 'chat':
        return this.on.chat(m.name, m.text, m.from === this.you);
      case 'react':
        return this.on.react(m.name, m.n);
      case 'refused':
        this.leave();
        return this.on.ended(REFUSED[m.why]);
      case 'closed':
        this.leave();
        return this.on.ended('The host closed the room.');
      case 'pong':
        if (m.n !== undefined) {
          const took = Math.max(0, performance.now() - m.n);
          this.rtt = this.rtt ? this.rtt + (took - this.rtt) * 0.2 : took;
        }
        return;
      case 'dsnap':
      case 'darts':
      case 'dartAim':
      case 'fsnap':
      case 'fev':
        return this.on.side(m);
    }
  }
}
