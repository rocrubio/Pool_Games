/*
 * Darts: the rules core and the regulars. A regular's whole visit is worked out at once and each
 * screen shows it a dart at a time, so that anyone may skip ahead in their own picture.
 */
import type { Level } from '../bots/level';
import { botThrow } from '../darts/bots';
import { activeSeat, DartsCore, type DartsState, type Throw } from '../darts/match';
import { createRng } from '../physics/dmath';
import type { SideMessage, ToClient } from './protocol';
import type { MatchIo, RoomMatch } from './roomMatch';
import type { DartsSnap } from './side';

/** Milliseconds a dart of a regular takes to be shown, and the pause between two players. */
export const DART_TIME = 1000;
export const BETWEEN = 1200;

export class DartsMatch implements RoomMatch {
  readonly game = 'darts';
  /** Nothing of a regular starts before this. */
  private readyAt: number;
  /** Who plays and who is missing, as last seen. */
  private seated = '';

  constructor(
    private readonly core: DartsCore,
    private readonly io: MatchIo,
  ) {
    this.readyAt = io.clock() + BETWEEN;
  }

  get state(): DartsState {
    return this.core.state;
  }
  get players(): number {
    return this.state.config.teams.flat().length;
  }
  get over(): boolean {
    return this.state.winner !== undefined;
  }
  get betweenRounds(): boolean {
    return this.state.phase === 'over';
  }

  keep(): DartsSnap {
    return { kind: 'darts', darts: this.state };
  }

  greet(to: (m: ToClient) => void): void {
    to({ t: 'dsnap', state: this.state });
  }

  message(seat: number, m: SideMessage): void {
    if (this.io.away()) {
      // Answered like any refused throw, or the thrower's hand stays locked.
      if (m.t === 'dartThrow') this.greet((s) => this.io.to(seat, s));
      return;
    }
    switch (m.t) {
      case 'dartThrow': {
        const thrown = this.core.throwDart(seat, m.release);
        // A refused throw is answered with the real state.
        if (!thrown) return this.greet((s) => this.io.to(seat, s));
        // The visit is over: the regulars wait until it has been seen.
        if (!thrown.after.visit.length) this.readyAt = this.io.clock() + BETWEEN + DART_TIME;
        this.io.send({ t: 'darts', throws: [thrown] });
        this.io.save();
        return;
      }
      case 'dartAim':
        if (this.state.phase === 'play' && seat === activeSeat(this.state)) {
          this.io.others(seat, { t: 'dartAim', seat, x: m.x, y: m.y, ring: m.ring });
        }
        return;
      case 'dartNext':
        if (!this.core.nextLeg()) return;
        this.readyAt = this.io.clock() + BETWEEN;
        this.greet((s) => this.io.send(s));
        this.io.save();
        return;
      case 'dartTarget':
        if (this.core.setTarget(m.target)) this.greet((s) => this.io.send(s));
        return;
      case 'dartReset':
        if (this.core.reset()) this.greet((s) => this.io.send(s));
        return;
    }
  }

  reseat(): void {
    const levels = this.state.config.teams.flat().map((_, seat) => this.io.level(seat) ?? '');
    const seated = `${levels.join()} ${this.io.away()}`;
    // Only news about the seats makes the regulars wait again.
    if (seated === this.seated) return;
    this.seated = seated;
    this.readyAt = Math.max(this.readyAt, this.io.clock() + BETWEEN);
  }

  tick(): void {
    const now = this.io.clock();
    if (now < this.readyAt || this.io.away() || this.state.phase !== 'play') return;
    const seat = activeSeat(this.state);
    const level: Level | undefined = this.io.level(seat);
    if (!level) return;
    const random = createRng(this.io.seed());
    const throws: Throw[] = [];
    while (this.state.phase === 'play') {
      const thrown = this.core.throwDart(seat, botThrow(this.state, level, random));
      if (!thrown) break;
      throws.push(thrown);
      if (!thrown.after.visit.length) break;
    }
    if (!throws.length) return;
    this.readyAt = now + throws.length * DART_TIME + BETWEEN;
    this.io.send({ t: 'darts', throws });
    this.io.save();
  }

  stop(): void {}
}
