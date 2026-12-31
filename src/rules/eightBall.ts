import type { Table } from '../physics/table';
import type { Ball } from '../physics/types';
import { commonFouls, contactFouls, headString, kitchenFouls, type ShotReport } from './report';
import { spotBall } from './spotting';
import { other, type Call, type Foul, type FrameState, type Group, type Verdict } from './types';

const EIGHT = 8;
export const groupOf = (id: number): Group => (id < EIGHT ? 'solids' : 'stripes');

const on = (balls: readonly Ball[], f: (id: number) => boolean): number[] =>
  balls.filter((b) => b.state === 'on' && b.id > 0 && f(b.id)).map((b) => b.id);

const inGroup = (balls: readonly Ball[], g: Group): number[] =>
  on(balls, (id) => id !== EIGHT && groupOf(id) === g);

/** On an open table, a group that is completely gone may be claimed to shoot the 8. */
export function canClaimEight(s: FrameState, balls: readonly Ball[]): boolean {
  if (s.groups) return false;
  return inGroup(balls, 'solids').length === 0 || inGroup(balls, 'stripes').length === 0;
}

/** Balls the shooter may hit first. `call` matters only for claiming the 8. */
export function legalEight(s: FrameState, balls: readonly Ball[], call?: Call): number[] {
  if (s.phase === 'break') return on(balls, () => true);
  if (s.groups) {
    const mine = inGroup(balls, s.groups[s.team]!);
    return mine.length ? mine : [EIGHT];
  }
  const rest = on(balls, (id) => id !== EIGHT);
  if ((call?.ball === EIGHT || rest.length === 0) && canClaimEight(s, balls)) return [EIGHT];
  return rest;
}

/** Balls that can be called. */
export function callable(s: FrameState, balls: readonly Ball[]): number[] {
  const legal = legalEight(s, balls);
  return canClaimEight(s, balls) && !legal.includes(EIGHT) ? [...legal, EIGHT] : legal;
}

export function judgeEight(
  table: Table,
  s: FrameState,
  before: readonly Ball[],
  after: Ball[],
  r: ShotReport,
  call: Call,
): Verdict {
  return s.phase === 'break'
    ? judgeBreak(table, s, before, after, r)
    : judgePlay(table, s, before, after, r, call);
}

function judgeBreak(
  table: Table,
  s: FrameState,
  before: readonly Ball[],
  after: Ball[],
  r: ShotReport,
): Verdict {
  const fouls = commonFouls(r);
  const cue = before.find((b) => b.id === 0)!;
  if (cue.x >= headString(table)) fouls.push(...kitchenFouls(table, before, r));
  const eight = r.pocketed.some((p) => p.ball === EIGHT);
  const opponent = other(s.team);
  const cueGone = r.cuePocketed || r.cueOff;
  let balls = after;
  if (r.off.includes(EIGHT)) balls = spotBall(table, balls, EIGHT);

  if (fouls.length) {
    const text = fouls.map((f) => f.text).join(' ');
    if (eight) {
      return {
        state: choose(s, opponent, 'eight-on-break', ['spot-kitchen', 'break-self']),
        balls,
        fouls,
        message: `Foul on the break. ${text} The 8 was pocketed too.`,
        rule: 'eight-on-break',
      };
    }
    // With the cue ball gone there is no position to accept.
    const state: FrameState = cueGone
      ? { ...s, phase: 'play', team: opponent, placement: 'kitchen' }
      : choose(s, opponent, fouls[0]!.rule, ['accept', 'kitchen']);
    return {
      state,
      balls,
      fouls,
      message: `Foul on the break. ${text}${cueGone ? ' Ball in hand behind the head string.' : ''}`,
      rule: fouls[0]!.rule,
    };
  }
  if (eight) {
    return {
      state: choose(s, s.team, 'eight-on-break', ['spot-continue', 'break-again']),
      balls,
      fouls,
      message: 'The 8 went in on the break.',
      rule: 'eight-on-break',
    };
  }
  if (r.pocketed.length) {
    return {
      state: { ...s, phase: 'play', placement: 'none' },
      balls,
      fouls,
      message: 'Good break. The table is open.',
      rule: 'groups',
    };
  }
  if (r.railed.length < 4) {
    return {
      state: choose(s, opponent, 'break', ['accept', 'break-self', 'break-again']),
      balls,
      fouls,
      message: `Illegal break: nothing pocketed and only ${r.railed.length} of 4 balls reached a rail.`,
      rule: 'break',
    };
  }
  return {
    state: { ...s, phase: 'play', team: opponent, placement: 'none' },
    balls,
    fouls,
    message: 'Legal break, nothing pocketed. The table is open.',
    rule: 'break',
  };
}

function choose(
  s: FrameState,
  team: FrameState['team'],
  rule: Verdict['rule'],
  options: NonNullable<FrameState['choice']>['options'],
): FrameState {
  return { ...s, phase: 'choice', choice: { team, rule, options }, placement: 'none' };
}

function judgePlay(
  table: Table,
  s: FrameState,
  before: readonly Ball[],
  balls: Ball[],
  r: ShotReport,
  call: Call,
): Verdict {
  const legal = legalEight(s, before, call);
  const target =
    legal[0] === EIGHT
      ? 'the 8'
      : s.groups
        ? `one of your ${s.groups[s.team]}`
        : 'any ball but the 8';
  const fouls: Foul[] = [...commonFouls(r), ...contactFouls(r, legal, target)];
  if (s.placement === 'kitchen' && r.first.length) fouls.push(...kitchenFouls(table, before, r));

  const opponent = other(s.team);
  const text = fouls.map((f) => f.text).join(' ');
  const pot = r.pocketed.find((p) => p.ball === call.ball && p.pocket === call.pocket);
  const made = !call.safety && pot !== undefined;

  const over = (winner: FrameState['team'], message: string, rule: Verdict['rule']): Verdict => ({
    state: { ...s, phase: 'over', winner, placement: 'none' },
    balls,
    fouls,
    message,
    rule,
  });
  if (r.off.includes(EIGHT))
    return over(opponent, 'The 8 left the table. Frame lost.', 'lose-eight');
  if (r.pocketed.some((p) => p.ball === EIGHT)) {
    if (fouls.length) return over(opponent, `The 8 went in on a foul. ${text}`, 'lose-eight');
    if (legal[0] !== EIGHT) {
      return over(opponent, 'The 8 went in before the group was cleared.', 'lose-eight');
    }
    if (!made) return over(opponent, 'The 8 went in a pocket that was not called.', 'lose-eight');
    return over(s.team, 'The 8 went in the called pocket. Frame won.', 'win');
  }
  if (fouls.length) {
    return {
      state: { ...s, team: opponent, placement: 'anywhere' },
      balls,
      fouls,
      message: `Foul. ${text} Ball in hand.`,
      rule: fouls[0]!.rule,
    };
  }
  if (made) {
    const group = groupOf(pot.ball);
    const decided = !s.groups;
    const rival: Group = group === 'solids' ? 'stripes' : 'solids';
    const groups = s.groups ?? (s.team === 0 ? [group, rival] : [rival, group]);
    return {
      state: { ...s, groups: groups as [Group, Group], placement: 'none' },
      balls,
      fouls,
      message: decided ? `Good shot. You have the ${group}.` : 'Good shot. Play on.',
      rule: decided ? 'groups' : 'continue',
    };
  }
  const message = call.safety
    ? 'Safety. The turn passes.'
    : r.pocketed.length
      ? 'The called ball did not go in the called pocket. The turn passes.'
      : 'No ball pocketed. The turn passes.';
  return {
    state: { ...s, team: opponent, placement: 'none' },
    balls,
    fouls,
    message,
    rule: call.safety ? 'safety' : 'continue',
  };
}
