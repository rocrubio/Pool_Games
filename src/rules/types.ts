import type { Ball } from '../physics/types';

export type Game = '8-ball' | '9-ball' | 'cutthroat' | 'snooker';
/** Index of a side: 0 or 1, and 2 for the third player in cutthroat. */
export type Team = number;
export type Group = 'solids' | 'stripes';
export type Placement = 'none' | 'kitchen' | 'd' | 'anywhere';

/** Entries of the rules panel that the referee can point to. */
export type RuleId =
  | 'scratch'
  | 'wrong-ball'
  | 'no-rail'
  | 'off-table'
  | 'double-hit'
  | 'placement'
  | 'head-string'
  | 'break'
  | 'eight-on-break'
  | 'lose-eight'
  | 'win'
  | 'groups'
  | 'continue'
  | 'safety'
  | 'three-ball'
  | 'push-out'
  | 'three-fouls'
  | 'stalemate'
  | 'concede'
  | 'own-ball'
  | 'spot-back'
  | 'out'
  | 'red-then-colour'
  | 'clearance'
  | 'cue-ball'
  | 'not-on'
  | 'two-balls'
  | 'push'
  | 'jump'
  | 'from-d'
  | 'seven'
  | 'after-foul'
  | 'free-ball'
  | 'miss'
  | 'miss-frame'
  | 'touching'
  | 'black-end'
  | 'claim'
  | 'six-reds';

export interface Foul {
  rule: RuleId;
  text: string;
  /** Snooker: points this foul is worth. */
  points?: number;
}

export interface Call {
  ball?: number;
  pocket?: number;
  safety?: boolean;
  pushOut?: boolean;
}

export type ChoiceId =
  | 'accept'
  | 'break-self'
  | 'break-again'
  | 'spot-continue'
  | 'spot-kitchen'
  | 'kitchen'
  | 'play'
  | 'hand-back'
  | 'play-again'
  | 'replace'
  | 'cue-anywhere';

export interface Choice {
  team: Team;
  rule: RuleId;
  options: ChoiceId[];
  /** Snooker: the next stroke is played from the D. */
  inHand?: Placement;
}

/** What the striker must play: a red, any colour, or one colour by its ball number. */
export type On = 'red' | 'colour' | number;

export interface SnookerState {
  points: [number, number];
  /** Points in the current visit. */
  visit: number;
  on: On;
  freeBall: boolean;
  /** Only the re-spotted black is left. */
  decider: boolean;
  /** Failures in a row from the same position with a clear full-ball path. */
  misses: number;
  /** Foul-and-a-miss calls in a row from the same position. */
  missRun: number;
  /** Position before the last shot, while it may still be put back. */
  replay?: { balls: Ball[]; on: On; placement: Placement };
}

export interface FrameState {
  game: Game;
  breaker: Team;
  phase: 'break' | 'play' | 'choice' | 'over';
  team: Team;
  /** Position in each team's shooting order. */
  order: number[];
  placement: Placement;
  choice?: Choice;
  /** Group of team 0 and team 1 once decided (8-ball). */
  groups?: [Group, Group];
  /** Consecutive fouls (9-ball). */
  fouls: number[];
  pushOutAllowed: boolean;
  snooker?: SnookerState;
  /** Cutthroat: players who conceded. */
  gone?: Team[];
  winner?: Team;
}

export interface Verdict {
  state: FrameState;
  balls: Ball[];
  fouls: Foul[];
  /** What happened, in plain words, with the rule that explains it. */
  message: string;
  rule: RuleId;
}

export const other = (t: Team): Team => 1 - t;
