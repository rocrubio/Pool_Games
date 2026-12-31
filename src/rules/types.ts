import type { Ball } from '../physics/types';

export type PoolGame = '8-ball' | '9-ball';
export type Team = 0 | 1;
export type Group = 'solids' | 'stripes';
export type Placement = 'none' | 'kitchen' | 'anywhere';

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
  | 'concede';

export interface Foul {
  rule: RuleId;
  text: string;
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
  | 'hand-back';

export interface Choice {
  team: Team;
  rule: RuleId;
  options: ChoiceId[];
}

export interface FrameState {
  game: PoolGame;
  breaker: Team;
  phase: 'break' | 'play' | 'choice' | 'over';
  team: Team;
  /** Position in each team's shooting order. */
  order: [number, number];
  placement: Placement;
  choice?: Choice;
  /** Group of team 0 and team 1 once decided (8-ball). */
  groups?: [Group, Group];
  /** Consecutive fouls (9-ball). */
  fouls: [number, number];
  pushOutAllowed: boolean;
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

export const other = (t: Team): Team => (t === 0 ? 1 : 0);
