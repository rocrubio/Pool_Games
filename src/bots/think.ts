import type { Action, ShotRequest } from '../game/matchCore';
import { PHYSICS } from '../physics/config';
import { createRng } from '../physics/dmath';
import { canPlace } from '../physics/geometry';
import { playShot, type ShotOutcome } from '../physics/shot';
import { powerFor } from '../physics/strike';
import { getTable, SNOOKER_MARKS, type Pt, type Table } from '../physics/table';
import { makeBall, type Ball, type Shot } from '../physics/types';
import {
  callableBalls,
  canClaimFrame,
  choose,
  judge,
  legalBalls,
  placementAllows,
  spotRequest,
  type MatchState,
} from '../rules/match';
import { ownerOf } from '../rules/cutthroat';
import { groupOf } from '../rules/eightBall';
import { tableFor } from '../rules/racks';
import { baulkLine } from '../rules/snookerSight';
import type { Call, ChoiceId, Team } from '../rules/types';
import { banks, chance, clear, combinations, directPots, kicks, type Pot } from './geometry';
import type { Level } from './level';

export type Move = { k: 'act'; a: Action } | { k: 'shot'; r: ShotRequest };

interface Skill {
  /** Standard deviation of the aim, in radians, and of the power, as a share. */
  aim: number;
  power: number;
  /** Pots looked at with the real physics. */
  pots: number;
  powers: number[];
  spins: [side: number, top: number][];
  /** Repeats with its own human-like error, to prefer shots that forgive mistakes. */
  samples: number;
  safeties: number;
  /** Looks for banks and combinations when no direct pot is this likely. 0: never. */
  tricksBelow: number;
  /** How much of a bank's chance it believes in. */
  bankFaith: number;
  /** Also looks for a safety when the best pot is worth less than this. */
  safetyBelow: number;
  breakPower: number;
}

/** Five regulars, each with a style: see the comment above each one. */
const SKILLS: Record<Level, Skill> = {
  // Hits harder than needed and hopes.
  easy: {
    aim: 0.0118,
    power: 0.12,
    pots: 3,
    powers: [1.9],
    spins: [
      [0, 0],
      [0, -0.25],
    ],
    samples: 0,
    safeties: 6,
    tricksBelow: 0,
    bankFaith: 0,
    safetyBelow: -15,
    breakPower: 0.95,
  },
  // Simple centre-ball shots, no more.
  fair: {
    aim: 0.008,
    power: 0.07,
    pots: 5,
    powers: [1.2, 1.7],
    spins: [[0, 0]],
    samples: 0,
    safeties: 18,
    tricksBelow: 0,
    bankFaith: 0,
    safetyBelow: 25,
    breakPower: 0.88,
  },
  // Soft, with the next ball in mind.
  medium: {
    aim: 0.0056,
    power: 0.05,
    pots: 5,
    powers: [1.05, 1.4],
    spins: [
      [0, 0.15],
      [0, -0.35],
    ],
    samples: 2,
    safeties: 18,
    tricksBelow: 0.4,
    bankFaith: 0.3,
    safetyBelow: 25,
    breakPower: 0.88,
  },
  // Loves a bank or a combination whenever it is reasonable.
  strong: {
    aim: 0.0046,
    power: 0.03,
    pots: 8,
    powers: [1.05, 1.5, 2.2],
    spins: [
      [0, 0],
      [0, 0.4],
      [0, -0.4],
    ],
    samples: 3,
    safeties: 40,
    tricksBelow: 0.85,
    bankFaith: 0.75,
    safetyBelow: 15,
    breakPower: 0.97,
  },
  // Precise, and happy to leave nothing.
  hard: {
    aim: 0.003,
    power: 0.02,
    pots: 7,
    powers: [1.05, 1.5, 2.2],
    spins: [
      [0, 0],
      [0, 0.4],
      [0, -0.4],
    ],
    samples: 4,
    safeties: 60,
    tricksBelow: 0.5,
    bankFaith: 0.4,
    safetyBelow: 45,
    breakPower: 0.97,
  },
};

/** Aim error used to judge how good a position is, whoever plays it. */
const POSITION_SIGMA = 0.004;

interface Plan {
  cue: Pt;
  shot: Shot;
  call: Call;
  value: number;
}

/**
 * Decides one action from what every player can see: the table, the score and the rules.
 * `time` limits the search in milliseconds.
 */
export function think(m: MatchState, chalk: number, level: Level, seed: number, time = 2000): Move {
  return new Thinker(m, chalk, SKILLS[level], seed, performance.now() + time).decide();
}

class Thinker {
  private readonly t: Table;
  private readonly rng: () => number;
  private readonly side: Team;

  constructor(
    private readonly m: MatchState,
    private readonly chalk: number,
    private readonly skill: Skill,
    seed: number,
    private readonly deadline: number,
  ) {
    this.t = getTable(tableFor(m.config.game));
    this.rng = createRng(seed);
    this.side = m.frame.choice?.team ?? m.frame.team;
  }

  decide(): Move {
    const { m, t } = this;
    const { choice } = m.frame;
    if (m.frame.phase === 'choice' && choice) {
      return { k: 'act', a: { k: 'choose', id: bestChoice(t, m).id } };
    }
    if (this.chalk < 0.75) return { k: 'act', a: { k: 'chalk' } };
    if (canClaimFrame(m)) return { k: 'act', a: { k: 'claim' } };
    if (spotRequest(t, m) !== undefined) return { k: 'act', a: { k: 'spot' } };
    const plan = m.frame.phase === 'break' ? this.breakShot() : this.search();
    return {
      k: 'shot',
      r: { shot: this.human(plan.shot), call: plan.call, cue: { x: plan.cue.x, y: plan.cue.y } },
    };
  }

  // --- search -----------------------------------------------------------------------------

  private search(): Plan {
    const { skill } = this;
    const spots = this.spots();
    const targets = targetsOf(this.m);
    const rated = spots
      .flatMap((cue) => this.pots(cue, targets).map((pot) => ({ cue, pot })))
      .map((c) => ({
        ...c,
        p: chance(c.pot.margin * (c.pot.bank ? skill.bankFaith : 1), skill.aim),
      }))
      .sort((a, b) => b.p * this.worth(b.pot) - a.p * this.worth(a.pot))
      .slice(0, skill.pots);

    const plans: Plan[] = [];
    for (const { cue, pot, p } of rated) {
      const call = this.callFor(pot);
      for (const strength of skill.powers) {
        for (const [side, top] of skill.spins) {
          if (this.late()) break;
          const found = this.potShot(cue, pot, strength, side, top, call);
          if (!found) continue;
          // A pot that usually fails is only as good as what is left behind.
          const value = p * found.value + (1 - p) * -45;
          plans.push({ ...found, value });
        }
      }
    }
    const best = Math.max(-Infinity, ...plans.map((q) => q.value));
    if (best < skill.safetyBelow) plans.push(...this.safeties(spots, targets));
    if (this.m.frame.pushOutAllowed && Math.max(-60, ...plans.map((q) => q.value)) < 0) {
      plans.push(...this.pushOuts());
    }
    plans.sort((a, b) => b.value - a.value);
    if (skill.samples) this.stress(plans);
    return plans[0] ?? this.desperate(spots[0]!, targets);
  }

  /** Plays the best few again with this player's own errors and takes the average. */
  private stress(plans: Plan[]): void {
    const { skill } = this;
    const top = plans.splice(0, 5);
    for (const p of top) {
      let sum = 0;
      let n = 0;
      for (let i = 0; i < skill.samples && !this.late(); i++, n++) {
        sum += this.play(p.cue, this.human(p.shot), p.call).value;
      }
      if (n) p.value = 0.25 * p.value + (0.75 * sum) / n;
    }
    plans.unshift(...top.sort((a, b) => b.value - a.value));
  }

  private pots(cue: Pt, targets: number[]): Pot[] {
    const { t, m, skill } = this;
    const out = directPots(t, m.balls, cue, targets);
    if (!skill.tricksBelow || out.some((p) => chance(p.margin, skill.aim) > skill.tricksBelow))
      return out;
    if (m.frame.snooker?.on !== 'colour') {
      const second =
        m.frame.game === '9-ball' ? m.balls.map((b) => b.id).filter((id) => id > 0) : targets;
      out.push(...combinations(t, m.balls, cue, targets, second));
    }
    out.push(...banks(t, m.balls, cue, targets));
    return out;
  }

  /** The higher colours in snooker, and the 9, are worth a little more risk. */
  private worth(p: Pot): number {
    if (this.m.frame.game === '9-ball') return p.ball.id === 9 ? 2 : 1;
    if (this.m.frame.snooker?.on === 'colour') return 1 + (p.ball.id - 15) * 0.08;
    return 1;
  }

  private callFor(p: Pot): Call {
    const { game, snooker } = this.m.frame;
    if (game === '8-ball') return { ball: p.ball.id, pocket: p.pocket };
    if (!snooker) return {};
    return this.nominate(p.first.id);
  }

  private nominate(id: number): Call {
    return callableBalls(this.m).includes(id) ? { ball: id } : {};
  }

  /** Corrects the aim for throw, squirt and swerve by trying the shot, like a practised eye. */
  private potShot(
    cue: Pt,
    pot: Pot,
    strength: number,
    side: number,
    top: number,
    call: Call,
  ): Plan | undefined {
    const R = this.t.spec.ballRadius;
    const base = Math.atan2(pot.dir.y, pot.dir.x);
    let turn = 0;
    for (let i = 0; i < (pot.bank ? 5 : 3); i++) {
      const a = base + turn;
      const ghost = {
        x: pot.first.x - 2 * R * Math.cos(a),
        y: pot.first.y - 2 * R * Math.sin(a),
      };
      const shot: Shot = {
        angle: Math.atan2(ghost.y - cue.y, ghost.x - cue.x),
        power: power(this.t, pot, strength, top),
        side,
        top,
        elevation: 0,
      };
      const { value, sim } = this.play(cue, shot, call);
      const down = sim.events.some(
        (e) => e.type === 'pocket' && e.a === pot.ball.id && e.pocket === pot.pocket,
      );
      if (down) return { cue, shot, call, value };
      if (this.late()) return undefined;
      if (pot.bank) {
        turn = [0.03, -0.03, 0.06, -0.06][i] ?? 0;
        continue;
      }
      const left = departure(sim, pot.first);
      if (left === undefined) return undefined;
      const off = wrap(base - left);
      if (Math.abs(off) > 0.5 || Math.abs(off) < 1e-4) return undefined;
      turn += off;
    }
    return undefined;
  }

  private safeties(spots: Pt[], targets: number[]): Plan[] {
    const { m, t, skill } = this;
    const R = t.spec.ballRadius;
    const plans: Plan[] = [];
    const tries: { cue: Pt; angle: number; power: number; call: Call }[] = [];
    const eight = m.frame.game === '8-ball';
    for (const cue of spots.slice(0, 4)) {
      const seen = m.balls
        .filter((b) => b.state === 'on' && targets.includes(b.id))
        .map((b) => ({ b, d: Math.hypot(b.x - cue.x, b.y - cue.y) }))
        .sort((a, b) => a.d - b.d)
        .slice(0, 6);
      for (const { b, d } of seen) {
        const to = Math.atan2(b.y - cue.y, b.x - cue.x);
        for (const f of [0, 0.55, -0.55, 0.88, -0.88]) {
          const angle = to + Math.asin(Math.min(1, (f * 2 * R) / Math.max(d, 2 * R)));
          const end = {
            x: cue.x + Math.cos(angle) * (d - 2 * R),
            y: cue.y + Math.sin(angle) * (d - 2 * R),
          };
          if (!clear(cue, end, m.balls, [0, b.id], R)) continue;
          const call = eight ? { safety: true } : this.nominate(b.id);
          for (const p of [0.2, 0.32, 0.46]) tries.push({ cue, angle, power: p, call });
        }
      }
    }
    if (!tries.length) {
      const cue = spots[0]!;
      const call = eight ? { safety: true } : this.nominate(targets[0]!);
      for (const angle of kicks(t, m.balls, cue, targets).slice(0, skill.safeties)) {
        for (const p of [0.35, 0.5]) tries.push({ cue, angle, power: p, call });
      }
    }
    // A different random selection every time keeps the play varied.
    for (let i = tries.length - 1; i > 0; i--) {
      const k = Math.floor(this.rng() * (i + 1));
      [tries[i], tries[k]] = [tries[k]!, tries[i]!];
    }
    for (const c of tries.slice(0, skill.safeties)) {
      if (this.late()) break;
      const shot = { angle: c.angle, power: c.power, side: 0, top: 0, elevation: 0 };
      plans.push({ cue: c.cue, shot, call: c.call, value: this.play(c.cue, shot, c.call).value });
    }
    return plans;
  }

  private pushOuts(): Plan[] {
    const cue = this.cue;
    const plans: Plan[] = [];
    for (let i = 0; i < 10 && !this.late(); i++) {
      const shot = {
        angle: this.rng() * 2 * Math.PI,
        power: 0.12 + 0.2 * this.rng(),
        side: 0,
        top: 0,
        elevation: 0,
      };
      const call = { pushOut: true };
      plans.push({ cue, shot, call, value: this.play(cue, shot, call).value });
    }
    return plans;
  }

  private breakShot(): Plan {
    const { m, t, skill } = this;
    const R = t.spec.ballRadius;
    const x = -t.halfL / 2 - R;
    const rack = m.balls.filter((b) => b.id > 0 && b.state === 'on');
    const apex = rack.reduce((a, b) => (b.x < a.x ? b : a));
    const plans: Plan[] = [];
    for (const y of [0, 0.12, -0.12, 0.25]) {
      const cue = { x, y };
      if (!placementAllows(t, m.frame, x, y) || !canPlace(t, m.balls, 0, x, y)) continue;
      const shot = {
        angle: Math.atan2(apex.y - y, apex.x - x),
        power: skill.breakPower,
        side: 0,
        top: 0,
        elevation: 0,
      };
      plans.push({ cue, shot, call: {}, value: this.play(cue, shot, {}).value });
      if (this.late()) break;
    }
    return plans.reduce((a, b) => (b.value > a.value ? b : a));
  }

  /** Nothing was found: at least send the cue ball towards a legal ball. */
  private desperate(cue: Pt, targets: number[]): Plan {
    const b = this.m.balls.find((q) => q.id === targets[0]) ?? this.m.balls[1]!;
    const call = this.m.frame.game === '8-ball' ? { safety: true } : this.nominate(b.id);
    const angle =
      kicks(this.t, this.m.balls, cue, targets)[0] ?? Math.atan2(b.y - cue.y, b.x - cue.x);
    return { cue, shot: { angle, power: 0.4, side: 0, top: 0, elevation: 0 }, call, value: 0 };
  }

  // --- helpers ----------------------------------------------------------------------------

  private get cue(): Pt {
    return this.m.balls.find((b) => b.id === 0)!;
  }

  /** Places for a cue ball in hand, or just where it is. */
  private spots(): Pt[] {
    const { m, t } = this;
    const { placement } = m.frame;
    if (placement === 'none') return [this.cue];
    const R = t.spec.ballRadius;
    const spots: Pt[] = [];
    const add = (x: number, y: number): void => {
      if (placementAllows(t, m.frame, x, y) && canPlace(t, m.balls, 0, x, y)) spots.push({ x, y });
    };
    if (placement === 'd') {
      const r = SNOOKER_MARKS.dRadius * 0.98;
      for (let i = 0; i < 9; i++) add(baulkLine(t), r * (i / 4 - 1));
      for (const a of [2, 2.6, Math.PI, 3.7, 4.3]) {
        add(baulkLine(t) + r * Math.cos(a), r * Math.sin(a));
      }
    } else {
      // Behind each target, in line with a pocket.
      const targets = targetsOf(m);
      for (const b of m.balls) {
        if (b.state !== 'on' || !targets.includes(b.id)) continue;
        for (const p of t.pockets) {
          const a = Math.atan2(b.y - p.y, b.x - p.x);
          for (const turn of [0, 0.35, -0.35]) {
            for (const d of [0.25, 0.5]) {
              add(b.x + d * Math.cos(a + turn), b.y + d * Math.sin(a + turn));
            }
          }
        }
      }
      if (placement === 'kitchen') {
        for (let i = -3; i <= 3; i++) add(-t.halfL / 2 - R, (i / 3) * (t.halfW - 3 * R));
      }
    }
    if (!spots.length) spots.push(this.cue);
    return spots;
  }

  private late(): boolean {
    return performance.now() > this.deadline;
  }

  private play(cue: Pt, shot: Shot, call: Call): { value: number; sim: ShotOutcome } {
    const { m, t } = this;
    const balls = m.balls.map((b) => (b.id === 0 ? makeBall(0, cue.x, cue.y) : b));
    // Seed 1 with full chalk and a central tip never miscues, so this predicts no luck.
    const sim = playShot(t, balls, { shot, chalk: 1, seed: 1 });
    const { match } = judge(t, { ...m, balls }, shot, sim, call, 1);
    return { value: valueOf(t, match, this.side), sim };
  }

  private human(s: Shot): Shot {
    const { aim, power: spread } = this.skill;
    return {
      ...s,
      angle: s.angle + aim * this.normal(),
      power: Math.min(1, Math.max(0.05, s.power * (1 + spread * this.normal()))),
    };
  }

  private normal(): number {
    return Math.sqrt(-2 * Math.log(1 - this.rng())) * Math.cos(2 * Math.PI * this.rng());
  }
}

const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));

/** Power that brings the ball to the pocket, times a margin. */
function power(t: Table, p: Pot, strength: number, top: number): number {
  const { slidingFriction, rollingFriction } = t.surface;
  const roll = 2 * PHYSICS.gravity * rollingFriction;
  const object = strength * strength * roll * (p.toPocket + 0.35);
  const hit = object / (0.68 * p.cut) ** 2;
  // The cue ball skids first and keeps 5/7 of its speed, more with follow, less with draw,
  // unless it gets there while still skidding.
  const rolled = Math.sqrt(hit + roll * p.toBall) / ((5 / 7) * (1 + top));
  const skidding = Math.sqrt(hit + 2 * PHYSICS.gravity * slidingFriction * p.toBall);
  return Math.min(0.9, Math.max(0.1, powerFor(Math.min(rolled, skidding))));
}

/** Direction in which a ball left after the cue ball touched it. */
function departure(sim: ShotOutcome, ball: Ball): number | undefined {
  const hit = sim.events.find(
    (e) => e.type === 'ball' && ((e.a === 0 && e.b === ball.id) || (e.b === 0 && e.a === ball.id)),
  );
  if (!hit) return undefined;
  const i = sim.balls.findIndex((b) => b.id === ball.id);
  const f = sim.frames.find(
    ({ t, data }) =>
      t > hit.t && Math.hypot(data[i * 6]! - ball.x, data[i * 6 + 1]! - ball.y) > 0.03,
  );
  return f && Math.atan2(f.data[i * 6 + 1]! - ball.y, f.data[i * 6]! - ball.x);
}

/** Balls that may be hit first and pocketed. */
function targetsOf(m: MatchState): number[] {
  const { frame } = m;
  if (frame.phase === 'break') return legalBalls(m);
  if (frame.game === '8-ball') return callableBalls(m);
  if (frame.snooker && (frame.snooker.on === 'colour' || frame.snooker.freeBall)) {
    const named = callableBalls(m);
    return frame.snooker.on === 'colour' ? named : [...new Set([...legalBalls(m), ...named])];
  }
  return legalBalls(m);
}

// --- how good a position is ---------------------------------------------------------------

/** From −0.3 (snookered) to 1 (a certain pot) for whoever plays next. */
function opportunity(t: Table, m: MatchState): number {
  const { frame, balls } = m;
  if (frame.phase === 'break') return 0.3;
  const targets = targetsOf(m);
  if (frame.placement === 'anywhere') return 0.95;
  const cue = balls.find((b) => b.id === 0 && b.state === 'on');
  if (!cue) return 0.4;
  if (frame.placement !== 'none') return 0.5;
  const best = directPots(t, balls, cue, targets)
    .map((p) => chance(p.margin, POSITION_SIGMA))
    .sort((a, b) => b - a);
  if (best.length) return 0.9 * best[0]! + 0.1 * (best[1] ?? 0);
  const R = t.spec.ballRadius;
  const seen = balls.some(
    (b) => b.state === 'on' && targets.includes(b.id) && clear(cue, b, balls, [0, b.id], R),
  );
  return seen ? 0 : -0.3;
}

function progress(m: MatchState, side: Team): number {
  const { frame, balls } = m;
  const live = balls.filter((b) => b.state === 'on' && b.id > 0);
  if (frame.snooker) {
    const { points } = frame.snooker;
    return (points[side]! - points[1 - side]!) * 7;
  }
  if (frame.game === 'cutthroat') {
    return live.reduce((sum, b) => sum + (ownerOf(frame, b.id) === side ? 9 : -9), 0);
  }
  if (frame.game === '9-ball') return (frame.fouls[1 - side]! - frame.fouls[side]!) * 15;
  if (!frame.groups) return 0;
  const count = (t: Team): number =>
    live.filter((b) => b.id !== 8 && groupOf(b.id) === frame.groups![t]).length;
  return (count(1 - side) - count(side)) * 9;
}

function valueOf(t: Table, m: MatchState, side: Team): number {
  const { frame } = m;
  if (frame.phase === 'over') return (frame.winner ?? m.winner) === side ? 1000 : -1000;
  if (frame.phase === 'choice') {
    const v = bestChoice(t, m).value;
    return frame.choice!.team === side ? v : -v;
  }
  const o = opportunity(t, m) * 100;
  return progress(m, side) + (frame.team === side ? o : -o);
}

/** The option that leaves the best position for the side that chooses. */
function bestChoice(t: Table, m: MatchState): { id: ChoiceId; value: number } {
  const { options, team } = m.frame.choice!;
  return options
    .map((id) => ({ id, value: valueOf(t, choose(t, m, id, 1), team) }))
    .reduce((a, b) => (b.value > a.value ? b : a));
}

/** A computer player agrees to rack again once nothing has dropped for six visits. */
export const agreesToRerack = (m: MatchState): boolean => (m.dry ?? 0) >= 6;
