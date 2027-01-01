import type { Level } from '../../src/bots/level';
import { createFoosBot, FoosballMatch, playFoos } from '../../src/foosball';

/** Simulated 1v1 matches to 5, changing sides from one to the next. */
export function ladder(a: Level, b: Level, matches: number) {
  const out = {
    wins: 0,
    losses: 0,
    goals: [0, 0],
    minutes: 0,
    dead: { still: 0, held: 0, off: 0 },
  };
  for (let k = 0; k < matches; k++) {
    const match = FoosballMatch.start(
      { mode: '1v1', goals: 5, games: 1, computer: [true, true] },
      100 + k,
    );
    const side = (k % 2) as 0 | 1;
    const bots = [createFoosBot(side, a, k * 31 + 1), createFoosBot(1 - side, b, k * 57 + 2)];
    for (const e of playFoos(match, bots, 900)) if (e.type === 'dead') out.dead[e.reason!]++;
    if (match.state.winner === side) out.wins++;
    else if (match.state.winner !== undefined) out.losses++;
    out.goals[0]! += match.state.goals[side];
    out.goals[1]! += match.state.goals[1 - side]!;
    out.minutes += match.time / 60;
  }
  return out;
}
