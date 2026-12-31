import type { MatchState } from '../rules/match';
import type { Level } from './level';
import { think } from './think';

export interface ThinkRequest {
  id: number;
  match: MatchState;
  chalk: number;
  level: Level;
  seed: number;
}

self.onmessage = (e: MessageEvent<ThinkRequest>) => {
  const { id, match, chalk, level, seed } = e.data;
  self.postMessage({ id, move: think(match, chalk, level, seed) });
};
