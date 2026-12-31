import { Group } from 'three';
import type { Level } from '../bots/level';

export interface Figure {
  readonly group: Group;
  /** Breathing, blinking and looking about. `t` in seconds. */
  update(t: number, dt: number): void;
  /** Turns the head towards a point in world space, or back to idling. */
  lookAt(p: { x: number; y: number; z: number } | undefined): void;
  /** A short reaction. */
  react(mood: 'happy' | 'sad'): void;
}

/** A whole person, feet at the origin, facing +z, about 1.75 m tall. */
export function makeFigure(level: Level): Figure {
  void level;
  return { group: new Group(), update: () => {}, lookAt: () => {}, react: () => {} };
}

/** Head-and-shoulders picture for a card, drawn once and kept. */
export function portrait(level: Level): Promise<string> {
  void level;
  return Promise.resolve('');
}
