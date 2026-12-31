import type { Level } from '../../src/bots/level';
import { think } from '../../src/bots/think';
import { MatchCore } from '../../src/game/matchCore';
import { createRng } from '../../src/physics/dmath';
import { getTable } from '../../src/physics/table';
import { makeBall } from '../../src/physics/types';
import { activeSeat, startMatch, type MatchConfig, type MatchState } from '../../src/rules/match';

export function frame(
  config: MatchConfig,
  levels: Level[],
  seed: number,
  limit = 400,
  time = 2000,
) {
  const rng = createRng(seed);
  const next = () => Math.floor(rng() * 2 ** 32);
  const core = MatchCore.start(config, next());
  let slowest = 0;
  let shots = 0;
  let fouls = 0;
  while (core.match.winner === undefined && shots < limit) {
    const seat = activeSeat(core.match);
    const t0 = performance.now();
    const move = think(core.match, core.snapshot.tips[seat]!, levels[seat]!, next(), time);
    slowest = Math.max(slowest, performance.now() - t0);
    if (move.k === 'act') {
      if (!core.act(seat, move.a, next())) throw new Error(`refused ${JSON.stringify(move)}`);
      continue;
    }
    const play = core.shoot(seat, move.r, next());
    if (!play) throw new Error(`refused ${JSON.stringify(move)}`);
    shots++;
    if (play.after.verdict!.fouls.length) fouls++;
  }
  return { winner: core.match.winner, shots, fouls, slowest };
}

/** A straight pot: 60 cm to the ball and 60 cm to the corner. */
export function straight(): MatchState {
  const t = getTable('pool');
  const m = startMatch(t, { game: '9-ball', bestOf: 1, teams: [[0], [1]] }, 1);
  const p = t.pockets[2]!;
  const u = Math.SQRT1_2;
  const at = (d: number): [number, number] => [p.x - u * d, p.y - u * d];
  const balls = m.balls.map((b) =>
    b.id === 0
      ? makeBall(0, ...at(1.2))
      : b.id === 1
        ? makeBall(1, ...at(0.6))
        : b.id === 9
          ? makeBall(9, -1, 0.3)
          : { ...b, state: 'pocketed' as const },
  );
  return { ...m, balls, frame: { ...m.frame, phase: 'play', placement: 'none' } };
}

export function potRate(level: Level, n: number): number {
  let good = 0;
  for (let i = 0; i < n; i++) {
    const m = straight();
    const core = MatchCore.resume({ match: m, tips: [1, 1] });
    const seat = activeSeat(m);
    const move = think(m, 1, level, i + 1);
    if (move.k !== 'shot') throw new Error('no shot');
    const play = core.shoot(seat, move.r, i)!;
    if (play.after.match.balls.find((b) => b.id === 1)!.state === 'pocketed') good++;
  }
  return good / n;
}

export const teams = (n: number): number[][] =>
  n === 4
    ? [
        [0, 2],
        [1, 3],
      ]
    : Array.from({ length: n }, (_, i) => [i]);
