/*
 * Foosball: the authority in real time. It runs the table by the clock and not by the picture,
 * lets the regulars play, and tells the guests about 30 times a second.
 */
import { createFoosBot, thinkFoos, type FoosBot } from '../foosball/bot';
import { FoosballMatch, type FoosEvent, type FoosState } from '../foosball/match';
import { packSim } from '../foosball/pack';
import type { SideMessage, ToClient } from './protocol';
import type { MatchIo, RoomMatch } from './roomMatch';
import { foosSeat, type FoosSnap } from './side';

/** Milliseconds between two pictures of the table sent to the guests. */
const SEND_EVERY = 30;
/** Longest wait between two ticks before the page counts as hung: play pauses. */
export const HUNG = 700;
/** Seconds of play between two looks of the regulars. */
const SLICE = 0.01;
/** Events that change what would be saved. */
const WORTH_SAVING = ['goal', 'game', 'match', 'swap', 'pause', 'dead'];

export function toBase64(bytes: Uint8Array): string {
  return btoa(String.fromCharCode(...bytes));
}

export class FoosMatch implements RoomMatch {
  readonly game = 'foosball';
  private readonly bots = new Map<number, FoosBot>();
  private last: number;
  private sentAt = -Infinity;
  /** The last numbered key change taken from each seat of the table. */
  private readonly ack: number[];
  /** Events since the last call of `events`, for the screen at this computer. */
  private heard: FoosEvent[] = [];
  private wasAway = false;
  /** Play stands because somebody is missing, and for nothing else. */
  private absent = false;

  constructor(
    readonly match: FoosballMatch,
    private readonly io: MatchIo,
  ) {
    this.last = io.clock();
    this.ack = match.state.seats.map(() => 0);
    this.reseat();
  }

  get state(): FoosState {
    return this.match.state;
  }
  get players(): number {
    return this.state.seats.length;
  }
  get over(): boolean {
    return this.state.phase === 'over';
  }
  get betweenRounds(): boolean {
    return this.match.stopped;
  }

  /** The seat of the table for a seat of the room, and the other way round. */
  seatOf(seat: number): number {
    return foosSeat(seat, this.players);
  }

  keep(): FoosSnap {
    return { kind: 'foosball', foos: this.match.keep() };
  }

  private picture(): ToClient {
    const { sim, ...state } = this.state;
    return { t: 'fsnap', state, sim: toBase64(packSim(sim)), ack: this.ack };
  }

  greet(to: (m: ToClient) => void): void {
    to(this.picture());
  }

  /** `when` is when a key really moved: the match runs on to then and no further first. */
  message(seat: number, m: SideMessage, when?: number): void {
    const at = this.seatOf(seat);
    this.tick(when);
    switch (m.t) {
      case 'fin':
        this.match.input(at, m.input);
        if (m.n !== undefined) this.ack[at] = m.n;
        break;
      case 'fpause':
        if (m.yes) {
          // A pause somebody asked for stays, whoever comes back.
          const { pausedBy, countdown } = this.state;
          if (pausedBy < 0 || countdown > 0 || this.absent) this.match.pause(at);
          this.absent = false;
        } else if (!this.io.away()) this.match.unpause(at);
        break;
      case 'fswap':
        this.match.askSwap(at);
        break;
      case 'fback':
        this.match.putBack();
        break;
      default:
        return;
    }
    this.flush();
    if (m.t !== 'fin') this.publish();
  }

  /** Runs on to the present. */
  tick(upTo?: number): void {
    const clock = this.io.clock();
    const now = upTo === undefined ? clock : Math.min(upTo, clock);
    let passed = (now - this.last) / 1000;
    if (passed <= 0) return;
    this.last = now;
    if (passed * 1000 > HUNG) {
      // The page hung or slept: nothing happened meanwhile, and play waits.
      this.pauseForAll();
      passed = 0;
    }
    while (passed > 1e-9) {
      const step = Math.min(SLICE, passed);
      passed -= step;
      if (this.state.pausedBy < 0) {
        for (const bot of this.bots.values()) {
          for (const input of thinkFoos(bot, this.match)) this.match.input(bot.seat, input);
        }
      }
      for (const e of this.match.advance(step)) this.heard.push(e);
    }
    this.flush();
    if (now - this.sentAt >= SEND_EVERY) this.publish();
  }

  /** Stops play for everyone, as when the host's page is hidden. */
  pauseForAll(seat = 0): void {
    const s = this.state;
    if (s.config.mode === 'practice' || this.over || (s.pausedBy >= 0 && !s.countdown)) return;
    // A host who only watches has no seat: the table takes it as the first one's.
    this.match.pause(this.seatOf(Math.max(0, seat)));
    this.flush();
    this.publish();
  }

  private publish(): void {
    this.sentAt = this.io.clock();
    this.io.send(this.picture(), true);
  }

  /** Passes on what happened. */
  private flush(): void {
    // What `input`, `pause` and the like emit only comes out of `advance`.
    for (const e of this.match.advance(0)) this.heard.push(e);
    const events = this.heard.splice(0);
    if (!events.length) return;
    this.io.send({ t: 'fev', events });
    if (events.some((e) => WORTH_SAVING.includes(e.type))) {
      this.publish();
      this.io.save();
    }
  }

  reseat(): void {
    const n = this.players;
    for (let seat = 0; seat < n; seat++) {
      const at = this.seatOf(seat);
      const level = this.io.level(seat);
      this.match.setComputer(at, !!level);
      if (!level) this.bots.delete(at);
      else if (this.bots.get(at)?.level !== level) {
        this.bots.set(at, createFoosBot(at, level, this.io.seed()));
      }
    }
    const away = this.io.away();
    if (away && !this.wasAway) {
      const { pausedBy, countdown } = this.state;
      this.pauseForAll();
      this.absent = (pausedBy < 0 || countdown > 0) && this.state.pausedBy >= 0;
    } else if (away) this.pauseForAll();
    else if (this.absent) {
      // Whoever was missing is back: on after the countdown.
      this.absent = false;
      this.match.unpause(0);
      this.publish();
    }
    this.wasAway = away;
  }

  stop(): void {}
}
