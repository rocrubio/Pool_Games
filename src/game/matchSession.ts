import { canPlace } from '../physics/geometry';
import { playShot, type ShotOutcome } from '../physics/shot';
import { wearChalk } from '../physics/strike';
import { getTable, type Table } from '../physics/table';
import { makeBall, type Ball, type Shot } from '../physics/types';
import { obviousCall } from '../rules/autoCall';
import {
  activeSeat,
  callableBalls,
  choose,
  concede,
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
import type { Call, ChoiceId, Team, Verdict } from '../rules/types';

/** A refereed match played on one computer. */
export class MatchSession {
  readonly table: Table = getTable('pool');
  state: MatchState;
  verdict: Verdict | undefined;
  call: Call = {};
  /** True once the player has picked the ball or pocket by hand. */
  private pickedBall = false;
  private pickedPocket = false;
  private tips: number[];

  constructor(
    config: MatchConfig,
    readonly names: string[],
    seed: number,
  ) {
    this.state = startMatch(this.table, config, seed);
    this.tips = names.map(() => 1);
  }

  get balls(): Ball[] {
    return this.state.balls;
  }
  get seat(): number {
    return activeSeat(this.state);
  }
  get chalk(): number {
    return this.tips[this.seat]!;
  }
  /** Whether the player at the table may aim now. */
  get canPlay(): boolean {
    return this.state.frame.phase === 'break' || this.state.frame.phase === 'play';
  }
  get inHand(): boolean {
    return this.canPlay && this.state.frame.placement !== 'none';
  }
  get needsCall(): boolean {
    return needsCall(this.state.frame);
  }
  get spotOffer(): number | undefined {
    return spotRequest(this.table, this.state);
  }

  ball(id: number): Ball | undefined {
    return this.balls.find((b) => b.id === id && b.state === 'on');
  }

  teamName(t: Team): string {
    return this.state.config.teams[t].map((s) => this.names[s]).join(' & ');
  }

  applyChalk(): void {
    this.tips[this.seat] = 1;
  }

  canMove(id: number, x: number, y: number): boolean {
    return (
      id === 0 &&
      placementAllows(this.table, this.state.frame, x) &&
      canPlace(this.table, this.balls, 0, x, y)
    );
  }

  move(id: number, x: number, y: number): boolean {
    if (!this.canMove(id, x, y)) return false;
    const balls = this.balls.map((b) => (b.id === 0 ? makeBall(0, x, y) : b));
    this.state = { ...this.state, balls };
    return true;
  }

  // --- calls ----------------------------------------------------------------------------

  callable(id: number): boolean {
    return this.needsCall && callableBalls(this.state).includes(id);
  }

  /** Keeps the suggested call in step with the aim until the player picks one. */
  suggest(angle: number): void {
    if (!this.needsCall || (this.pickedBall && this.pickedPocket)) return;
    const allowed = callableBalls(this.state);
    const hit = obviousCall(this.table, this.balls, angle, allowed);
    const next: Call = { ...this.call };
    if (!this.pickedBall) next.ball = hit?.ball;
    // A pocket for the 8 is never assumed: the player has to confirm it.
    if (!this.pickedPocket) {
      next.pocket = hit && hit.ball === next.ball && next.ball !== 8 ? hit.pocket : undefined;
    }
    this.call = next;
  }

  callBall(id: number): boolean {
    if (!this.callable(id)) return false;
    this.pickedBall = true;
    this.pickedPocket = false;
    this.call = { ball: id };
    return true;
  }

  callPocket(id: number): boolean {
    if (!this.needsCall || this.call.ball === undefined) return false;
    this.pickedBall = this.pickedPocket = true;
    this.call = { ball: this.call.ball, pocket: id };
    return true;
  }

  toggleSafety(): boolean {
    if (!this.needsCall) return false;
    this.call = { ...this.call, safety: !this.call.safety };
    return true;
  }

  togglePushOut(): boolean {
    if (!this.canPlay || !this.state.frame.pushOutAllowed) return false;
    this.call = { pushOut: !this.call.pushOut };
    return true;
  }

  /** Why the shot cannot be played yet, if anything is missing. */
  missing(): string | undefined {
    if (!this.needsCall || this.call.safety) return undefined;
    if (this.call.ball === undefined)
      return 'Click the ball you are calling, or press S for safety';
    if (this.call.pocket === undefined) {
      return this.call.ball === 8 ? 'Click the pocket for the 8' : 'Click a pocket';
    }
    return undefined;
  }

  // --- play -----------------------------------------------------------------------------

  /** Simulates the shot. The table changes only when `settle` is called. */
  shoot(shot: Shot, seed: number): ShotOutcome {
    const outcome = playShot(this.table, this.balls, { shot, chalk: this.chalk, seed });
    this.tips[this.seat] = wearChalk(this.chalk, shot);
    return outcome;
  }

  settle(shot: Shot, outcome: ShotOutcome): Verdict {
    const r = judge(this.table, this.state, shot, outcome, this.call);
    this.state = r.match;
    this.verdict = r.verdict;
    this.clearCall();
    return r.verdict;
  }

  choose(id: ChoiceId, seed: number): void {
    this.state = choose(this.table, this.state, id, seed);
    this.clearCall();
  }

  spotNearest(): void {
    this.state = spotNearest(this.table, this.state);
  }
  rerack(seed: number): void {
    this.state = rerack(this.table, this.state, seed);
    this.verdict = undefined;
    this.clearCall();
  }
  concede(): void {
    const { frame } = this.state;
    this.state = concede(this.state, frame.choice?.team ?? frame.team);
  }
  nextFrame(seed: number): void {
    this.state = nextFrame(this.table, this.state, seed);
    this.tips = this.tips.map(() => 1);
    this.verdict = undefined;
    this.clearCall();
  }
  swapOrder(team: Team): void {
    this.state = swapOrder(this.state, team);
  }

  private clearCall(): void {
    this.call = {};
    this.pickedBall = this.pickedPocket = false;
  }
}
