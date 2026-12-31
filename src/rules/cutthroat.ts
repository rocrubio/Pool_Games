import type { Table } from '../physics/table';
import type { Ball } from '../physics/types';
import { commonFouls, contactFouls, headString, kitchenFouls, type ShotReport } from './report';
import { spotBall } from './spotting';
import type { Foul, FrameState, Team, Verdict } from './types';

export const PLAYERS = 3;

/** Groups follow the turn order: whoever breaks owns 1–5, the next 6–10, then 11–15. */
export const ownerOf = (s: FrameState, id: number): Team =>
  (s.breaker + Math.floor((id - 1) / 5)) % PLAYERS;

export const groupName = (s: FrameState, t: Team): string =>
  ['1–5', '6–10', '11–15'][(t - s.breaker + PLAYERS) % PLAYERS]!;

export const ballsOf = (s: FrameState, balls: readonly Ball[], t: Team): Ball[] =>
  balls.filter((b) => b.id > 0 && b.state === 'on' && ownerOf(s, b.id) === t);

const isIn = (s: FrameState, balls: readonly Ball[], t: Team): boolean =>
  ballsOf(s, balls, t).length > 0;

/** Balls of the other players. On the break any ball may be hit. */
export const legalCutthroat = (s: FrameState, balls: readonly Ball[]): number[] =>
  balls
    .filter((b) => b.id > 0 && b.state === 'on')
    .filter((b) => s.phase === 'break' || ownerOf(s, b.id) !== s.team)
    .map((b) => b.id);

export function nextIn(s: FrameState, balls: readonly Ball[], from: Team): Team {
  for (let k = 1; k <= PLAYERS; k++) {
    const t = (from + k) % PLAYERS;
    if (isIn(s, balls, t)) return t;
  }
  return from;
}

/** The frame is over once at most one player has balls left. */
export function survivor(s: FrameState, balls: readonly Ball[]): Team | undefined {
  const left = [0, 1, 2].filter((t) => isIn(s, balls, t));
  if (left.length > 1) return undefined;
  return left[0] ?? s.team;
}

export function judgeCutthroat(
  table: Table,
  s: FrameState,
  before: readonly Ball[],
  after: Ball[],
  r: ShotReport,
): Verdict {
  const isBreak = s.phase === 'break';
  const fouls: Foul[] = commonFouls(r);
  if (isBreak) {
    if (before.find((b) => b.id === 0)!.x >= headString(table)) {
      fouls.push(...kitchenFouls(table, before, r));
    }
  } else {
    const contact = contactFouls(r, legalCutthroat(s, before), "another player's ball");
    fouls.push(
      ...contact.map((f) => (f.rule === 'wrong-ball' ? { ...f, rule: 'own-ball' as const } : f)),
    );
  }
  const play: FrameState = { ...s, phase: 'play', placement: 'none' };

  if (fouls.length) {
    let balls = after;
    const back: number[] = [];
    const bring = (id: number) => {
      balls = spotBall(table, balls, id);
      back.push(id);
    };
    const gone = s.gone ?? [];
    for (let t = 0; t < PLAYERS; t++) {
      if (t === s.team || gone.includes(t)) continue;
      const mine = before.filter((b) => b.id > 0 && ownerOf(s, b.id) === t);
      const lost = mine.filter(
        (b) => b.state === 'on' && balls.find((a) => a.id === b.id)!.state !== 'on',
      );
      lost.forEach((b) => bring(b.id));
      const earlier = mine.find((b) => b.state !== 'on');
      if (earlier) bring(earlier.id);
    }
    const winner = survivor(s, balls);
    const text = fouls.map((f) => f.text).join(' ');
    const spotted = back.length ? ` Back on the table: ${back.join(', ')}.` : '';
    return {
      state:
        winner === undefined
          ? { ...play, team: nextIn(s, balls, s.team), placement: 'anywhere' }
          : { ...play, phase: 'over', winner },
      balls,
      fouls,
      message: `Foul. ${text}${spotted}${winner === undefined ? ' Ball in hand.' : ''}`,
      rule: fouls[0]!.rule,
    };
  }

  if (isBreak && !r.pocketed.length && r.railed.length < 4) {
    return {
      state: {
        ...s,
        phase: 'choice',
        choice: { team: s.team, rule: 'break', options: ['break-again'] },
      },
      balls: after,
      fouls,
      message: `Illegal break: nothing pocketed and only ${r.railed.length} of 4 balls reached a rail.`,
      rule: 'break',
    };
  }

  const winner = survivor(s, after);
  if (winner !== undefined) {
    return {
      state: { ...play, phase: 'over', winner },
      balls: after,
      fouls,
      message: 'Only one player has balls left. Frame won.',
      rule: 'win',
    };
  }
  const scored = r.pocketed.some((p) => ownerOf(s, p.ball) !== s.team);
  const stays = scored && isIn(s, after, s.team);
  return {
    state: { ...play, team: stays ? s.team : nextIn(s, after, s.team) },
    balls: after,
    fouls,
    message: stays
      ? 'Good shot. Play on.'
      : scored
        ? 'Your last ball went down too, so you are out.'
        : r.pocketed.length
          ? 'Only your own ball went down. The turn passes.'
          : isBreak
            ? 'Legal break, nothing pocketed. The turn passes.'
            : 'No ball pocketed. The turn passes.',
    rule: scored && !stays ? 'out' : 'continue',
  };
}
