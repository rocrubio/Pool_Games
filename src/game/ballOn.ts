import { legalBalls, type MatchState } from '../rules/match';
import { lowestBall } from '../rules/nineBall';
import type { RackKind } from '../rules/racks';
import type { Call } from '../rules/types';
import type { Ball } from '../physics/types';

const only = (ids: readonly number[], balls: readonly Ball[]): number | undefined => {
  const [id] = ids;
  if (ids.length !== 1 || !balls.some((b) => b.id === id && b.state === 'on')) return undefined;
  return id;
};

/** The one ball that has to be hit first, or nothing when the player has a choice. */
export function ballOn(m: MatchState, call: Call = {}): number | undefined {
  const { frame, balls } = m;
  if (frame.phase !== 'break' && frame.phase !== 'play') return undefined;
  if (call.pushOut || frame.snooker?.freeBall) return undefined;
  const named = frame.snooker?.on === 'colour' ? call.ball : undefined;
  return only(named === undefined ? legalBalls(m, call) : [named], balls);
}

/** Practice has no turns, but 9-ball always goes by the lowest ball. */
export const practiceBallOn = (rack: RackKind, balls: readonly Ball[]): number | undefined =>
  rack === '9-ball' ? only([lowestBall(balls)], balls) : undefined;
