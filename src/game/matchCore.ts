import { canPlace } from '../physics/geometry';
import { playShot } from '../physics/shot';
import { wearChalk } from '../physics/strike';
import { getTable, type Table } from '../physics/table';
import { makeBall, type Ball, type Shot } from '../physics/types';
import {
  activeSeat,
  BEST_OF,
  callableBalls,
  canClaimFrame,
  canConcedeFrame,
  choose,
  claimFrame,
  concede,
  concedeFrame,
  judge,
  needsCall,
  nextFrame,
  placementAllows,
  rerack,
  spotNearest,
  spotRequest,
  startMatch,
  swapOrder,
  type MatchConfig,
  type MatchState,
} from '../rules/match';
import { tableFor } from '../rules/racks';
import type { Call, ChoiceId, Team, Verdict } from '../rules/types';

/** Questions that other players have to agree to. */
export type Ask = 'rerack' | 'concede' | 'concede-frame';

export interface Vote {
  what: Ask;
  team: Team;
  /** Seats that still have to answer. */
  waiting: number[];
}

export type Action =
  | { k: 'choose'; id: ChoiceId }
  | { k: 'chalk' }
  | { k: 'spot' }
  | { k: 'claim' }
  | { k: 'ask'; what: Ask }
  | { k: 'answer'; yes: boolean }
  | { k: 'next' }
  | { k: 'swap' };

export interface ShotRequest {
  shot: Shot;
  call: Call;
  /** Where the cue ball stands; only matters with ball in hand. */
  cue: { x: number; y: number };
}

export type LastVerdict = Pick<Verdict, 'message' | 'rule' | 'fouls'>;

/** Everything a player needs to see or resume a match. */
export interface Snapshot {
  match: MatchState;
  /** Chalk left on each seat's tip. */
  tips: number[];
  verdict?: LastVerdict;
  vote?: Vote;
}

/** One shot, complete enough for every client to show exactly the same thing. */
export interface Play {
  seat: number;
  shot: Shot;
  chalk: number;
  seed: number;
  /** Seconds until everything is still. */
  duration: number;
  before: Ball[];
  after: Snapshot;
}

const PHASES = ['break', 'play', 'choice', 'over'];
const PLACEMENTS = ['none', 'kitchen', 'd', 'anywhere'];

/** Checks a saved state from storage. Undefined if a match could not go on from it. */
export function readSnapshot(v: unknown): Snapshot | undefined {
  const s = v as Snapshot | null | undefined;
  try {
    if (!s) return undefined;
    const { config, frame, balls, score } = s.match;
    const team = (t: unknown): boolean => Number.isInteger(t) && !!config.teams[t as number];
    const numbers = (list: unknown, n: number): boolean =>
      Array.isArray(list) && list.length === n && list.every(Number.isFinite);
    const seats = config.teams.flat();
    const n = config.teams.length;
    const sane =
      ['8-ball', '9-ball', 'snooker', 'cutthroat'].includes(config.game) &&
      BEST_OF.includes(config.bestOf) &&
      (config.game === 'cutthroat' ? n === 3 && seats.length === 3 : n === 2) &&
      (n === 3 || seats.length === 2 || seats.length === 4) &&
      [...seats].sort().every((seat, i) => seat === i) &&
      numbers(s.tips, seats.length) &&
      s.tips.every((t) => t >= 0 && t <= 1) &&
      numbers(score, n) &&
      numbers(frame.order, n) &&
      numbers(frame.fouls, n) &&
      frame.game === config.game &&
      PHASES.includes(frame.phase) &&
      PLACEMENTS.includes(frame.placement) &&
      team(frame.team) &&
      team(frame.breaker) &&
      (frame.phase !== 'choice' ||
        (team(frame.choice?.team) && Array.isArray(frame.choice?.options))) &&
      (config.game !== 'snooker' || numbers(frame.snooker?.points, 2)) &&
      balls.some((b) => b.id === 0) &&
      balls.every(
        (b) =>
          Number.isInteger(b.id) &&
          ['on', 'pocketed', 'off'].includes(b.state) &&
          [b.x, b.y, b.z].every(Number.isFinite),
      );
    return sane ? s : undefined;
  } catch {
    return undefined;
  }
}

const seatCount = (c: MatchConfig): number => c.teams.flat().length;

/** The authority over a match: checks every request against the rules and applies it. */
export class MatchCore {
  readonly table: Table;
  private now: Snapshot;

  private constructor(snapshot: Snapshot) {
    this.now = snapshot;
    this.table = getTable(tableFor(snapshot.match.config.game));
  }

  static start(config: MatchConfig, seed: number): MatchCore {
    const match = startMatch(getTable(tableFor(config.game)), config, seed);
    return new MatchCore({ match, tips: Array<number>(seatCount(config)).fill(1) });
  }
  static resume(snapshot: Snapshot): MatchCore {
    return new MatchCore(snapshot);
  }

  get snapshot(): Snapshot {
    return this.now;
  }
  get match(): MatchState {
    return this.now.match;
  }

  teamOf(seat: number): Team {
    return this.match.config.teams.findIndex((t) => t.includes(seat));
  }

  /** The seat that shoots or decides now. */
  isActive(seat: number): boolean {
    return activeSeat(this.match) === seat;
  }

  private atTable(seat: number): boolean {
    const { phase } = this.match.frame;
    return (phase === 'break' || phase === 'play') && activeSeat(this.match) === seat;
  }

  /** Plays a shot, or returns undefined if this seat may not play it. */
  shoot(seat: number, r: ShotRequest, seed: number): Play | undefined {
    const { match, table } = this;
    if (!this.atTable(seat) || this.now.vote || r.shot.power <= 0) return undefined;
    let balls = match.balls;
    const cue = balls.find((b) => b.id === 0)!;
    if (match.frame.placement !== 'none' && (r.cue.x !== cue.x || r.cue.y !== cue.y)) {
      const { x, y } = r.cue;
      if (!placementAllows(table, match.frame, x, y) || !canPlace(table, balls, 0, x, y)) {
        return undefined;
      }
      balls = balls.map((b) => (b.id === 0 ? makeBall(0, x, y) : b));
    }
    if (!this.callIsValid(r.call)) return undefined;

    const chalk = this.now.tips[seat]!;
    const sim = playShot(table, balls, { shot: r.shot, chalk, seed });
    const judged = judge(table, { ...match, balls }, r.shot, sim, r.call, seed);
    const { message, rule, fouls } = judged.verdict;
    const tips = this.now.tips.map((t, i) => (i === seat ? wearChalk(t, r.shot) : t));
    this.now = { match: judged.match, tips, verdict: { message, rule, fouls } };
    return {
      seat,
      shot: r.shot,
      chalk,
      seed,
      duration: sim.duration,
      before: balls,
      after: this.now,
    };
  }

  private callIsValid(call: Call): boolean {
    const { frame } = this.match;
    if (call.pushOut && !frame.pushOutAllowed) return false;
    if (call.ball !== undefined && !callableBalls(this.match).includes(call.ball)) return false;
    if (!needsCall(frame) || call.safety) return true;
    return call.ball !== undefined && call.pocket !== undefined;
  }

  /** Applies anything that is not a shot. Returns false if it is not allowed now. */
  act(seat: number, a: Action, seed: number): boolean {
    const { match, table } = this;
    const team = this.teamOf(seat);
    if (team < 0 || match.frame.gone?.includes(team)) return false;
    const { phase } = match.frame;
    switch (a.k) {
      case 'choose': {
        if (phase !== 'choice' || activeSeat(match) !== seat || this.now.vote) return false;
        if (!match.frame.choice!.options.includes(a.id)) return false;
        this.set(choose(table, match, a.id, seed));
        return true;
      }
      case 'chalk':
        if (!this.atTable(seat)) return false;
        this.now = { ...this.now, tips: this.now.tips.map((t, i) => (i === seat ? 1 : t)) };
        return true;
      case 'spot':
        if (!this.atTable(seat) || spotRequest(table, match) === undefined) return false;
        this.set(spotNearest(table, match));
        return true;
      case 'claim':
        if (!this.atTable(seat) || !canClaimFrame(match)) return false;
        this.set(claimFrame(match), { message: 'Frame claimed.', rule: 'claim', fouls: [] });
        return true;
      case 'next':
        if (phase !== 'over' || match.winner !== undefined) return false;
        this.set(nextFrame(table, match, seed));
        this.now = { match: this.match, tips: this.now.tips.map(() => 1) };
        return true;
      case 'swap':
        if (phase !== 'over' || match.config.teams[team]!.length < 2) return false;
        this.set(swapOrder(match, team));
        return true;
      case 'ask':
        return this.ask(seat, team, a.what, seed);
      case 'answer':
        return this.answer(seat, a.yes, seed);
    }
  }

  private ask(seat: number, team: Team, what: Ask, seed: number): boolean {
    const { match } = this;
    if (this.now.vote || match.winner !== undefined) return false;
    if (what === 'rerack' && match.frame.phase === 'over') return false;
    if (what === 'concede-frame' && !canConcedeFrame(match, team)) return false;
    const all = match.config.teams.filter((_, t) => !match.frame.gone?.includes(t)).flat();
    const asked = what === 'rerack' ? all : match.config.teams[team]!;
    this.now = { ...this.now, vote: { what, team, waiting: asked.filter((s) => s !== seat) } };
    this.settleVote(seed);
    return true;
  }

  private answer(seat: number, yes: boolean, seed: number): boolean {
    const { vote } = this.now;
    if (!vote?.waiting.includes(seat)) return false;
    const waiting = vote.waiting.filter((s) => s !== seat);
    this.now = { ...this.now };
    if (yes) this.now.vote = { ...vote, waiting };
    else delete this.now.vote;
    this.settleVote(seed);
    return true;
  }

  /** Withdraws a question, for example when a player drops out. */
  cancelVote(): void {
    this.now = { ...this.now };
    delete this.now.vote;
  }

  private settleVote(seed: number): void {
    const { vote } = this.now;
    if (!vote || vote.waiting.length) return;
    this.cancelVote();
    const { match, table } = this;
    if (vote.what === 'rerack') {
      this.set(rerack(table, match, seed), {
        message: 'Everyone agreed to rack again.',
        rule: 'stalemate',
        fouls: [],
      });
      return;
    }
    const next =
      vote.what === 'concede'
        ? concede(table, match, vote.team, seed)
        : concedeFrame(match, vote.team);
    const message = vote.what === 'concede' ? 'Match conceded.' : 'Frame conceded.';
    this.set(next, { message, rule: 'concede', fouls: [] });
  }

  private set(match: MatchState, verdict = this.now.verdict): void {
    this.now = { ...this.now, match, ...(verdict ? { verdict } : {}) };
  }
}
