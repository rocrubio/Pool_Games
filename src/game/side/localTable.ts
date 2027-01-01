/* A darts or foosball match on this computer: the same authority as a room's, without one. */
import type { Level } from '../../bots/level';
import type { DartsMatch } from '../../net/dartsMatch';
import { FoosMatch } from '../../net/foosMatch';
import type { SideMessage, ToClient } from '../../net/protocol';
import type { MatchIo } from '../../net/roomMatch';
import type { SideLink } from './types';

const newSeed = (): number => crypto.getRandomValues(new Uint32Array(1))[0]!;
/** Milliseconds between two ticks of the match, apart from those of the pictures and keys. */
const TICK = 16;

export interface LocalTable<M extends DartsMatch | FoosMatch> {
  readonly match: M;
  readonly link: SideLink;
  /** Holds the regulars back while the game is paused. */
  hold(on: boolean): void;
  stop(): void;
}

export function localTable<M extends DartsMatch | FoosMatch>(
  make: (io: MatchIo) => M,
  mine: number,
  levels: readonly (Level | undefined)[],
  to: (m: ToClient) => void,
  save: () => void,
): LocalTable<M> {
  let held = false;
  const match = make({
    send: to,
    to: (_, m) => to(m),
    others: () => undefined,
    save,
    seed: newSeed,
    clock: () => performance.now(),
    level: (seat) => levels[seat],
    away: () => held,
  });
  const timer = window.setInterval(() => match.tick(), TICK);
  const link: SideLink = {
    online: false,
    rtt: () => 0,
    get foos() {
      return match instanceof FoosMatch ? match : undefined;
    },
    send(m: SideMessage, at?: number) {
      if (match instanceof FoosMatch) match.message(mine, m, at);
      else match.message(mine, m);
    },
  };
  return {
    match,
    link,
    hold(on) {
      // Foosball pauses by itself, with its countdown.
      if (match instanceof FoosMatch || held === on) return;
      held = on;
      if (!on) match.reseat();
    },
    stop() {
      window.clearInterval(timer);
      match.stop();
    },
  };
}
