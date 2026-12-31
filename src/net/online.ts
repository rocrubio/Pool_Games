import { workerBrain } from '../bots/brain';
import type { Action, Play, ShotRequest, Snapshot } from '../game/matchCore';
import { DEFAULT_ROOM, HostRoom, type SavedRoom } from './hostRoom';
import { GuestPeer, HostPeer, type LinkState } from './peer';
import {
  PROTOCOL,
  readToClient,
  type AimPose,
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
  chat(name: string, text: string, mine: boolean): void;
  react(name: string, n: number): void;
  link(s: LinkState): void;
  ended(text: string): void;
}

const REFUSED = {
  full: 'That room is full: at most 4 people can be in it.',
  version: 'The host has another version of the game. Everyone should reload the page.',
  replaced: 'You joined this room from another tab, so this one was disconnected.',
};

const newSeed = (): number => crypto.getRandomValues(new Uint32Array(1))[0]!;

/** One person's place in a room. The host uses the same path as everyone else. */
export class Online {
  room: RoomView | undefined;
  you = '';
  private stopped = false;

  private constructor(
    readonly code: string,
    readonly isHost: boolean,
    private name: string,
    private readonly on: OnlineEvents,
  ) {}

  private post: (text: string) => void = () => undefined;
  private shut: () => void = () => undefined;

  static host(
    name: string,
    on: OnlineEvents,
    saved?: SavedRoom,
    setup?: Partial<RoomSetup>,
  ): Online {
    const code = saved?.code ?? newCode();
    const me = new Online(code, true, name, on);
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
    const peer = new HostPeer(room, (s) => me.stopped || on.link(s));
    me.shut = () => {
      room.close();
      // Long enough for "room closed" to reach the guests.
      window.setTimeout(peer.stop, 500);
    };
    // The caller needs the object before the first messages arrive.
    queueMicrotask(() => me.hello());
    return me;
  }

  static join(code: string, name: string, on: OnlineEvents): Online {
    const me = new Online(code, false, name, on);
    const peer = new GuestPeer(code, {
      opened: () => me.hello(),
      receive: (raw) => me.receive(raw),
      status: (s) => me.stopped || on.link(s),
    });
    me.post = (text) => peer.send(text);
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

  leave(): void {
    if (this.stopped) return;
    this.stopped = true;
    this.shut();
  }

  /** The seat of the match this person plays from, or -1 for a watcher. */
  get seat(): number {
    return this.room?.players?.indexOf(this.you) ?? -1;
  }

  private hello(): void {
    const token = this.isHost ? undefined : loadToken(this.code);
    this.send({ t: 'hello', v: PROTOCOL, name: this.name, ...(token ? { token } : {}) });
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
        return;
    }
  }
}
