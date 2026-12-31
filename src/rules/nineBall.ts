import type { Table } from '../physics/table';
import type { Ball } from '../physics/types';
import { commonFouls, contactFouls, headString, kitchenFouls, type ShotReport } from './report';
import { spotBall } from './spotting';
import { other, type Call, type Foul, type FrameState, type Verdict } from './types';

const NINE = 9;

export function lowestBall(balls: readonly Ball[]): number {
  return Math.min(...balls.filter((b) => b.state === 'on' && b.id > 0).map((b) => b.id));
}

export function judgeNine(
  table: Table,
  s: FrameState,
  before: readonly Ball[],
  after: Ball[],
  r: ShotReport,
  call: Call,
): Verdict {
  const isBreak = s.phase === 'break';
  const pushOut = !isBreak && s.pushOutAllowed && call.pushOut === true;
  const lowest = lowestBall(before);
  const opponent = other(s.team);
  const nineDown = r.pocketed.some((p) => p.ball === NINE);

  const fouls: Foul[] = commonFouls(r);
  if (isBreak) {
    if (before.find((b) => b.id === 0)!.x >= headString(table)) {
      fouls.push(...kitchenFouls(table, before, r));
    }
    const contact = contactFouls(r, [lowest], `the ${lowest}`).filter((f) => f.rule !== 'no-rail');
    fouls.push(...contact);
    if (!contact.length && !r.pocketed.length && r.railed.length < 4) {
      fouls.push({
        rule: 'break',
        text: `Nothing was pocketed and only ${r.railed.length} of 4 balls reached a rail.`,
      });
    }
  } else if (!pushOut) {
    fouls.push(...contactFouls(r, [lowest], `the ${lowest}, the lowest ball`));
  }

  const spotNine = (): Ball[] => spotBall(table, after, NINE);
  const base: FrameState = { ...s, phase: 'play', placement: 'none', pushOutAllowed: false };
  const count = (n: number): [number, number] =>
    s.team === 0 ? [n, s.fouls[1]!] : [s.fouls[0]!, n];

  if (fouls.length) {
    const n = s.fouls[s.team]! + 1;
    const text = fouls.map((f) => f.text).join(' ');
    const balls = nineDown || r.off.includes(NINE) ? spotNine() : after;
    if (n >= 3) {
      return {
        state: { ...base, phase: 'over', winner: opponent, fouls: count(n) },
        balls,
        fouls,
        message: `Third foul in a row. ${text} Frame lost.`,
        rule: 'three-fouls',
      };
    }
    const warning = n === 2 ? ' That is two fouls in a row: a third loses the frame.' : '';
    return {
      state: { ...base, team: opponent, placement: 'anywhere', fouls: count(n) },
      balls,
      fouls,
      message: `Foul. ${text} Ball in hand.${warning}`,
      rule: fouls[0]!.rule,
    };
  }

  const clean = { ...base, fouls: count(0) };
  if (isBreak) {
    const head = headString(table);
    const past = after.filter((b) => b.state === 'on' && b.id > 0 && b.x < head).length;
    const total = r.pocketed.length + past;
    if (total < 3) {
      return {
        state: {
          ...clean,
          phase: 'choice',
          choice: { team: opponent, rule: 'three-ball', options: ['accept', 'hand-back'] },
        },
        balls: nineDown ? spotNine() : after,
        fouls,
        message: `Three-ball rule: ${total} of 3 balls were pocketed or passed the head string.`,
        rule: 'three-ball',
      };
    }
  }
  if (pushOut) {
    return {
      state: {
        ...clean,
        phase: 'choice',
        choice: { team: opponent, rule: 'push-out', options: ['play', 'hand-back'] },
      },
      balls: nineDown ? spotNine() : after,
      fouls,
      message: 'Push-out. The opponent decides who shoots.',
      rule: 'push-out',
    };
  }
  if (nineDown) {
    return {
      state: { ...clean, phase: 'over', winner: s.team },
      balls: after,
      fouls,
      message: isBreak ? 'The 9 went in on the break. Frame won.' : 'The 9 is down. Frame won.',
      rule: 'win',
    };
  }
  const stays = r.pocketed.length > 0;
  const next: FrameState = {
    ...clean,
    team: stays ? s.team : opponent,
    pushOutAllowed: isBreak,
  };
  return {
    state: next,
    balls: after,
    fouls,
    message: isBreak
      ? 'Good break. A push-out is allowed on this shot.'
      : stays
        ? 'Good shot. Play on.'
        : 'No ball pocketed. The turn passes.',
    rule: isBreak ? 'push-out' : 'continue',
  };
}
