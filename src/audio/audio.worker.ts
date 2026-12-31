import { createRng } from '../physics/dmath';
import { BEDS, loop, type Bed } from './ambience';
import { Band } from './band';
import type { Samples } from './dsp';
import type { RecordId } from './records';
import { EFFECTS, takes, type Effect } from './samples';

/** Computes all sound away from the picture, so that no frame has to wait for it. */

export type Ask =
  | { type: 'effects'; seed: number }
  | { type: 'room'; seed: number }
  | { type: 'record'; id: RecordId; seed: number; turn: number }
  | { type: 'more'; seconds: number; turn: number };

export type Tell =
  | { type: 'effect'; name: Effect; layer: number; takes: Samples[] }
  | { type: 'bed'; name: Bed; rate: number; data: Samples }
  | { type: 'music'; turn: number; left: Samples; right: Samples };

const tell = (message: Tell, data: Samples[]): void =>
  self.postMessage(message, { transfer: data.map((s) => s.buffer) });

let band: Band | undefined;
let turn = 0;

self.onmessage = ({ data: ask }: MessageEvent<Ask>): void => {
  if (ask.type === 'effects') {
    const rng = createRng(ask.seed);
    for (const name of Object.keys(EFFECTS) as Effect[]) {
      for (let layer = 0; layer < EFFECTS[name].layers; layer++) {
        const made = takes(name, layer, rng);
        tell({ type: 'effect', name, layer, takes: made }, made);
      }
    }
  } else if (ask.type === 'room') {
    const rng = createRng(ask.seed);
    for (const name of BEDS) {
      const { rate, data } = loop(name, rng);
      tell({ type: 'bed', name, rate, data }, [data]);
    }
  } else if (ask.type === 'record') {
    band = new Band(ask.id, ask.seed);
    turn = ask.turn;
  } else if (band && ask.turn === turn) {
    const [left, right] = band.stretch(ask.seconds);
    tell({ type: 'music', turn, left, right }, [left, right]);
  }
};
