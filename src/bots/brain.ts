import type { MatchState } from '../rules/match';
import type { ThinkRequest } from './bot.worker';
import type { Level } from './level';
import type { Move } from './think';

export type Brain = (m: MatchState, chalk: number, level: Level, seed: number) => Promise<Move>;

let worker: Worker | undefined;
let last = 0;
const waiting = new Map<number, (m: Move) => void>();

/** Loads the worker ahead of time, so that the computer can play without a network. */
export function wakeBrain(): Worker {
  if (worker) return worker;
  worker = new Worker(new URL('./bot.worker.ts', import.meta.url), { type: 'module' });
  worker.onmessage = (e: MessageEvent<{ id: number; move: Move }>) => {
    waiting.get(e.data.id)?.(e.data.move);
    waiting.delete(e.data.id);
  };
  return worker;
}

/** Thinks in a worker, so the table never stutters. */
export const workerBrain: Brain = (match, chalk, level, seed) => {
  const id = ++last;
  wakeBrain().postMessage({ id, match, chalk, level, seed } satisfies ThinkRequest);
  return new Promise((resolve) => waiting.set(id, resolve));
};
