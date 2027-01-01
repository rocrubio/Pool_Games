/**
 * How long the other side has said nothing. Ask `tooLong` once every PING. A page that was stalled
 * itself could not hear anybody, so that time does not count against them.
 */
export function listening(now: () => number = Date.now): { heard(): void; tooLong(): boolean } {
  let heard = now();
  let asked = heard;
  return {
    heard() {
      heard = now();
    },
    tooLong() {
      const t = now();
      if (t - asked > 2 * PING) heard = t;
      asked = t;
      return t - heard > SILENCE;
    },
  };
}

/** Bytes waiting on a link beyond which droppable news is left out. */
const BACKLOG = 1500;
import type { DataConnection, Peer as PeerType, PeerOptions } from 'peerjs';
import type { HostRoom } from './hostRoom';

export type LinkState =
  | { s: 'connecting' }
  | { s: 'open' }
  | { s: 'waiting' }
  | { s: 'failed'; why: 'not-found' | 'no-connection' | 'unsupported' };

const PREFIX = 'last-frame-room-';
const RETRY = 2000;
const PING = 2500;
/** Silence after which the other side is taken to be gone. */
const SILENCE = 12000;
const OPEN_TIMEOUT = 10000;
const FIRST_TRIES = 3;

function options(): PeerOptions {
  const o: PeerOptions = {
    debug: 0,
    config: { iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] },
  };
  const local = import.meta.env.VITE_PEER_PORT as string | undefined;
  // Tests bring their own broker.
  return local ? { ...o, host: '127.0.0.1', port: Number(local), path: '/', secure: false } : o;
}

async function newPeer(id?: string): Promise<PeerType> {
  const { Peer } = await import('peerjs');
  return id === undefined ? new Peer(options()) : new Peer(id, options());
}

/** Lets guests into a room. Keeps asking the broker for the room's id until it is free. */
export class HostPeer {
  private peer: PeerType | undefined;
  private stopped = false;
  private timer = 0;

  constructor(
    private readonly room: HostRoom,
    private readonly status: (s: LinkState) => void,
  ) {
    window.addEventListener('pagehide', this.stop);
    void this.open();
  }

  readonly stop = (): void => {
    this.stopped = true;
    window.clearTimeout(this.timer);
    window.removeEventListener('pagehide', this.stop);
    this.peer?.destroy();
  };

  private async open(): Promise<void> {
    this.status({ s: 'connecting' });
    const peer = await newPeer(PREFIX + this.room.code);
    if (this.stopped) return peer.destroy();
    this.peer = peer;
    const again = (): void => {
      if (this.stopped || this.peer !== peer) return;
      this.peer = undefined;
      peer.destroy();
      this.timer = window.setTimeout(() => void this.open(), RETRY);
    };
    peer.on('open', () => this.status({ s: 'open' }));
    peer.on('connection', (c) => this.accept(c));
    // Guests already connected stay connected while the broker is away.
    peer.on('disconnected', () => {
      if (this.stopped || this.peer !== peer || peer.destroyed) return;
      this.timer = window.setTimeout(() => {
        if (!this.stopped && !peer.destroyed && peer.disconnected) peer.reconnect();
      }, RETRY);
    });
    peer.on('error', (e) => {
      if (e.type === 'browser-incompatible') this.status({ s: 'failed', why: 'unsupported' });
      // After a reload the broker may still hold the old id for a while.
      else if (e.type === 'unavailable-id' || !peer.open) again();
    });
  }

  private accept(c: DataConnection): void {
    const silent = listening();
    let done = false;
    const link = this.room.connect({
      send: (m, droppable) => {
        // Pictures of a table are not worth queueing behind what the link has not sent yet.
        if (droppable && (c.dataChannel?.bufferedAmount ?? 0) > BACKLOG) return;
        if (c.open) void c.send(JSON.stringify(m));
      },
      // A moment for the last message to leave.
      close: () => window.setTimeout(() => c.close(), 300),
    });
    const end = (): void => {
      if (done) return;
      done = true;
      window.clearInterval(watch);
      link.closed();
      c.close();
    };
    const watch = window.setInterval(() => {
      if (silent.tooLong()) end();
    }, PING);
    c.on('data', (raw) => {
      silent.heard();
      link.receive(raw);
    });
    c.on('close', end);
    c.on('error', end);
  }
}

export interface GuestHandlers {
  opened(): void;
  receive(raw: unknown): void;
  status(s: LinkState): void;
}

/** A guest's line to the host, dialled again whenever it drops. */
export class GuestPeer {
  private peer: PeerType | undefined;
  private conn: DataConnection | undefined;
  private stopped = false;
  private everOpen = false;
  private tries = 0;
  private readonly silent = listening();
  private timer = 0;
  private readonly watch: number;

  constructor(
    private readonly code: string,
    private readonly on: GuestHandlers,
  ) {
    window.addEventListener('pagehide', this.stop);
    this.watch = window.setInterval(() => {
      if (!this.conn?.open) return;
      if (this.silent.tooLong()) this.lost('no-connection');
      else this.send(JSON.stringify({ t: 'ping' }));
    }, PING);
    this.on.status({ s: 'connecting' });
    void this.dial();
  }

  send(text: string): void {
    if (this.conn?.open) void this.conn.send(text);
  }

  readonly stop = (): void => {
    this.stopped = true;
    window.clearInterval(this.watch);
    window.clearTimeout(this.timer);
    window.removeEventListener('pagehide', this.stop);
    this.peer?.destroy();
  };

  private async dial(): Promise<void> {
    const peer = await newPeer();
    if (this.stopped) return peer.destroy();
    this.peer = peer;
    this.timer = window.setTimeout(() => this.lost('no-connection', peer), OPEN_TIMEOUT);
    peer.on('open', () => {
      if (this.peer !== peer || this.conn) return;
      const c = peer.connect(PREFIX + this.code, { reliable: true });
      this.conn = c;
      c.on('open', () => {
        window.clearTimeout(this.timer);
        this.everOpen = true;
        this.tries = 0;
        this.silent.heard();
        this.on.status({ s: 'open' });
        this.on.opened();
      });
      c.on('data', (raw) => {
        this.silent.heard();
        this.on.receive(raw);
      });
      c.on('close', () => this.lost('no-connection', peer));
      c.on('error', () => this.lost('no-connection', peer));
    });
    peer.on('error', (e) => {
      if (e.type === 'browser-incompatible') {
        this.on.status({ s: 'failed', why: 'unsupported' });
        this.stop();
      } else if (!this.conn?.open) {
        this.lost(e.type === 'peer-unavailable' ? 'not-found' : 'no-connection', peer);
      }
    });
  }

  private lost(why: 'not-found' | 'no-connection', from = this.peer): void {
    if (this.stopped || this.peer !== from) return;
    window.clearTimeout(this.timer);
    this.peer = undefined;
    this.conn = undefined;
    from?.destroy();
    this.tries++;
    if (!this.everOpen && this.tries >= FIRST_TRIES) {
      this.stop();
      this.on.status({ s: 'failed', why });
      return;
    }
    this.on.status(this.everOpen ? { s: 'waiting' } : { s: 'connecting' });
    this.timer = window.setTimeout(() => void this.dial(), RETRY);
  }
}
