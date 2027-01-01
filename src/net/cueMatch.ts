/* Pool and snooker in a room: the rules core, and the regulars who play. */
import type { Brain } from '../bots/brain';
import { BotDriver } from '../bots/driver';
import { MatchCore, type Action, type ShotRequest, type Snapshot } from '../game/matchCore';
import type { SideMessage, ToClient } from './protocol';
import type { MatchIo, RoomMatch } from './roomMatch';

export class CueMatch implements RoomMatch {
  private readonly driver: BotDriver | undefined;

  constructor(
    readonly core: MatchCore,
    private readonly io: MatchIo,
    brain: Brain | undefined,
  ) {
    if (!brain) return;
    this.driver = new BotDriver(
      {
        snapshot: () => this.core.snapshot,
        level: (seat) => io.level(seat),
        paused: () => io.away(),
        seed: () => io.seed(),
        shoot: (seat, r) => this.shoot(seat, r),
        act: (seat, a) => this.act(seat, a),
        aim: (seat, pose) => io.send({ t: 'aim', seat, pose }),
      },
      brain,
    );
  }

  get game(): Snapshot['match']['config']['game'] {
    return this.core.match.config.game;
  }
  get players(): number {
    return this.core.match.config.teams.flat().length;
  }
  get over(): boolean {
    return this.core.match.winner !== undefined;
  }
  get betweenRounds(): boolean {
    return this.core.match.frame.phase === 'over';
  }

  keep(): Snapshot {
    return this.core.snapshot;
  }

  greet(to: (m: ToClient) => void): void {
    to({ t: 'snap', snap: this.core.snapshot });
  }

  private shoot(seat: number, r: ShotRequest): boolean {
    const play = this.io.away() ? undefined : this.core.shoot(seat, r, this.io.seed());
    if (!play) return false;
    this.driver?.played(play);
    this.io.send({ t: 'play', play });
    this.io.save();
    this.driver?.update();
    return true;
  }

  private act(seat: number, a: Action): boolean {
    if (this.io.away() || !this.core.act(seat, a, this.io.seed())) return false;
    this.sendSnap();
    this.io.save();
    this.driver?.update();
    return true;
  }

  private sendSnap(): void {
    this.io.send({ t: 'snap', snap: this.core.snapshot });
  }

  message(seat: number, m: SideMessage): void {
    switch (m.t) {
      case 'shot':
        // A refused shot is answered with the real state, so the sender is never stuck.
        if (!this.shoot(seat, m.r)) this.greet((s) => this.io.to(seat, s));
        return;
      case 'act':
        this.act(seat, m.a);
        return;
      case 'aim':
        if (this.io.away() || !this.core.isActive(seat)) return;
        return this.io.others(seat, { t: 'aim', seat, pose: m.pose });
    }
  }

  reseat(): void {
    if (this.io.away() && this.core.snapshot.vote) {
      this.core.cancelVote();
      this.sendSnap();
    }
    this.driver?.update();
  }

  tick(): void {}

  stop(): void {
    this.driver?.stop();
  }
}
