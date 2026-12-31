import { predictPaths } from '../physics/predict';
import { getTable, type TableKind } from '../physics/table';
import type { Ball, Shot } from '../physics/types';

export interface PredictRequest {
  id: number;
  table: TableKind;
  balls: Ball[];
  shot: Shot;
  mode: 'near' | 'full';
}

self.onmessage = (e: MessageEvent<PredictRequest>) => {
  const { id, table, balls, shot, mode } = e.data;
  self.postMessage({ id, paths: predictPaths(getTable(table), balls, shot, mode) });
};
