import type { PredictedPath } from '../physics/predict';
import type { PredictRequest } from './predict.worker';

/** Sends one request at a time to the worker and always finishes with the newest. */
export class Predictor {
  private readonly worker = new Worker(new URL('./predict.worker.ts', import.meta.url), {
    type: 'module',
  });
  private id = 0;
  private busy = false;
  private queued: PredictRequest | undefined;

  constructor(onPaths: (paths: PredictedPath[]) => void) {
    this.worker.onmessage = (e: MessageEvent<{ id: number; paths: PredictedPath[] }>) => {
      this.busy = false;
      if (e.data.id === this.id || this.queued) onPaths(e.data.paths);
      const next = this.queued;
      this.queued = undefined;
      if (next) this.send(next);
    };
  }

  request(r: Omit<PredictRequest, 'id'>): void {
    const full = { ...r, id: ++this.id };
    if (this.busy) this.queued = full;
    else this.send(full);
  }

  /** Forgets pending work so a late answer cannot show old lines. */
  cancel(): void {
    this.id++;
    this.queued = undefined;
  }

  private send(r: PredictRequest): void {
    this.busy = true;
    this.worker.postMessage(r);
  }
}
