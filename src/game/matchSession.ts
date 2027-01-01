import { canPlace } from '../physics/geometry';
import type { Table } from '../physics/table';
import { getTable } from '../physics/table';
import { makeBall, type Ball } from '../physics/types';
import { aimRay } from '../physics/predict';
import { obviousCall } from '../rules/autoCall';
import {
  activeSeat,
  callableBalls,
  canClaimFrame,
  canConcedeFrame,
  needsCall,
  needsColour,
  placementAllows,
  spotRequest,
  type MatchConfig,
  type MatchState,
} from '../rules/match';
import { tableFor } from '../rules/racks';
import type { Brain } from '../bots/brain';
import { BotDriver } from '../bots/driver';
import type { Level } from '../bots/level';
import type { AimPose } from '../net/protocol';
import type { Call, Team } from '../rules/types';
import {
  MatchCore,
  type Action,
  type Play,
  type ShotRequest,
  type Snapshot,
  type Vote,
} from './matchCore';

/** Where a player's requests go: the engine on this computer, or the host of a room. */
export interface MatchLink {
  shoot(r: ShotRequest): void;
  act(a: Action, team?: Team): void;
}

/** One player's view of a match, plus what they are lining up. */
export class MatchSession {
  readonly table: Table;
  /** The table as shown, with the cue ball where the player is placing it. */
  balls: Ball[];
  call: Call = {};
  names: string[] = [];
  /** Seats played from this computer. */
  mine: number[] = [];
  /** Someone is missing, so nobody can play. */
  paused = false;
  /** A shot was sent and the host has not answered yet. */
  sent = false;
  /** True once the player has picked the ball or pocket by hand. */
  private pickedBall = false;
  private pickedPocket = false;

  constructor(
    private snap: Snapshot,
    readonly link: MatchLink,
  ) {
    this.table = getTable(tableFor(snap.match.config.game));
    this.balls = snap.match.balls;
  }

  /** Returns true if the match itself changed. */
  load(s: Snapshot): boolean {
    const before = this.snap;
    this.snap = s;
    this.sent = false;
    // Chalking or a question should not undo a placement or a call.
    if (JSON.stringify(s.match) === JSON.stringify(before.match)) return false;
    this.balls = s.match.balls;
    this.clearCall();
    return true;
  }

  /** Equal on two screens only if balls, scores and turn are exactly equal. */
  get fingerprint(): string {
    let hash = 0x811c9dc5;
    for (const c of JSON.stringify(this.state))
      hash = Math.imul(hash ^ c.charCodeAt(0), 0x01000193);
    return (hash >>> 0).toString(16);
  }

  get state(): MatchState {
    return this.snap.match;
  }
  get verdict(): Snapshot['verdict'] {
    return this.snap.verdict;
  }
  get vote(): Vote | undefined {
    return this.snap.vote;
  }
  get seat(): number {
    return activeSeat(this.state);
  }
  get chalk(): number {
    return this.snap.tips[this.seat]!;
  }
  /** The match waits for a shot, from anyone. */
  get aiming(): boolean {
    return this.state.frame.phase === 'break' || this.state.frame.phase === 'play';
  }
  /** The first shot of a rack comes next. */
  get opening(): boolean {
    const { frame, balls } = this.state;
    if (frame.phase === 'break') return true;
    const k = frame.snooker;
    return (
      !!k &&
      frame.phase === 'play' &&
      frame.placement === 'd' &&
      !k.decider &&
      k.points[0] + k.points[1] === 0 &&
      balls.every((b) => b.state === 'on')
    );
  }
  /** It is this computer's turn to shoot. */
  get canPlay(): boolean {
    return this.aiming && this.isMine && !this.paused && !this.sent && !this.vote;
  }
  get isMine(): boolean {
    return this.mine.includes(this.seat);
  }
  /** The seat on this computer that has to answer a question. */
  get mustAnswer(): boolean {
    return !!this.vote?.waiting.some((s) => this.mine.includes(s));
  }
  get inHand(): boolean {
    return this.canPlay && this.state.frame.placement !== 'none';
  }
  /** 8-ball: ball and pocket. */
  get needsCall(): boolean {
    return needsCall(this.state.frame);
  }
  /** Anything can be called or nominated by clicking a ball. */
  get mayNominate(): boolean {
    return this.canPlay && callableBalls(this.state).length > 0;
  }
  get spotOffer(): number | undefined {
    return spotRequest(this.table, this.state);
  }
  get canClaim(): boolean {
    return canClaimFrame(this.state);
  }
  /** The team that would concede: ours online, the one at the table on a shared screen. */
  get myTeam(): Team {
    const { frame, config } = this.state;
    const atTable = frame.choice?.team ?? frame.team;
    if (config.teams[atTable]!.some((s) => this.mine.includes(s))) return atTable;
    return config.teams.findIndex((t) => t.some((s) => this.mine.includes(s)));
  }
  get canConcedeFrame(): boolean {
    return this.myTeam >= 0 && canConcedeFrame(this.state, this.myTeam);
  }
  get online(): boolean {
    return this.mine.length < this.names.length;
  }

  ball(id: number): Ball | undefined {
    return this.balls.find((b) => b.id === id && b.state === 'on');
  }

  teamName(t: Team): string {
    return this.state.config.teams[t]!.map((s) => this.names[s]).join(' & ');
  }

  applyChalk(): void {
    this.link.act({ k: 'chalk' });
  }

  canMove(id: number, x: number, y: number): boolean {
    return (
      id === 0 &&
      placementAllows(this.table, this.state.frame, x, y) &&
      canPlace(this.table, this.balls, 0, x, y)
    );
  }

  move(id: number, x: number, y: number): boolean {
    if (!this.canMove(id, x, y)) return false;
    this.balls = this.balls.map((b) => (b.id === 0 ? makeBall(0, x, y) : b));
    return true;
  }

  // --- calls ----------------------------------------------------------------------------

  callable(id: number): boolean {
    return this.mayNominate && callableBalls(this.state).includes(id);
  }

  /** Keeps the suggested call in step with the aim until the player picks one. */
  suggest(angle: number): void {
    if (!this.mayNominate) return;
    const allowed = callableBalls(this.state);
    if (!this.needsCall) {
      if (this.pickedBall) return;
      const target = aimRay(this.table, this.balls, angle)?.target;
      if (target !== undefined && allowed.includes(target)) this.call = { ball: target };
      // Looking past the balls keeps a colour chosen, but a free ball must be aimed at.
      else if (!needsColour(this.state.frame)) this.call = {};
      return;
    }
    if (this.pickedBall && this.pickedPocket) return;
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
    if (needsColour(this.state.frame) && this.call.ball === undefined) {
      return 'Click the colour you are playing';
    }
    if (!this.needsCall || this.call.safety) return undefined;
    if (this.call.ball === undefined)
      return 'Click the ball you are calling, or press S for safety';
    if (this.call.pocket === undefined) {
      return this.call.ball === 8 ? 'Click the pocket for the 8' : 'Click a pocket';
    }
    return undefined;
  }

  private clearCall(): void {
    this.call = {};
    this.pickedBall = this.pickedPocket = false;
  }
}

export interface LocalEvents {
  play(p: Play): void;
  snap(s: Snapshot): void;
  aim(seat: number, pose: AimPose): void;
}

/**
 * A match on this computer, new or going on from where it was left. `bots` gives the level of
 * the seats the computer plays.
 */
export function localMatch(
  from: MatchConfig | Snapshot,
  names: string[],
  bots: (Level | undefined)[],
  seed: () => number,
  news: LocalEvents,
  brain: Brain,
): { session: MatchSession; snapshot(): Snapshot; stop(): void } {
  const core = 'match' in from ? MatchCore.resume(from) : MatchCore.start(from, seed());
  const act = (seat: number, a: Action): boolean => {
    if (!core.act(seat, a, seed())) return false;
    // The people sit together, so one "yes" speaks for all of them.
    for (const s of core.snapshot.vote?.waiting ?? []) {
      if (!bots[s]) core.act(s, { k: 'answer', yes: true }, seed());
    }
    news.snap(core.snapshot);
    driver.update();
    return true;
  };
  const shoot = (seat: number, r: ShotRequest): boolean => {
    const play = core.shoot(seat, r, seed());
    if (!play) return false;
    driver.played(play);
    news.play(play);
    driver.update();
    return true;
  };
  const driver = new BotDriver(
    {
      snapshot: () => core.snapshot,
      level: (seat) => bots[seat],
      paused: () => false,
      seed,
      act,
      shoot,
      aim: news.aim,
    },
    brain,
  );
  const session = new MatchSession(core.snapshot, {
    shoot: (r) => void shoot(activeSeat(core.match), r),
    act: (a, team) => {
      const seats = team === undefined ? undefined : core.match.config.teams[team]!;
      act(seats?.find((s) => !bots[s]) ?? activeSeat(core.match), a);
    },
  });
  session.names = names;
  session.mine = names.map((_, i) => i).filter((i) => !bots[i]);
  driver.update();
  return { session, snapshot: () => core.snapshot, stop: () => driver.stop() };
}
