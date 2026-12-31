import { SURFACES, type Surface } from './config';
import { dcos, dsin } from './dmath';

// Axes: x runs along the table (head/baulk at -x, foot/top at +x), y across it, z up.
// z = 0 for a ball resting on the cloth.

export type TableKind = 'pool' | 'snooker';

interface PocketSpec {
  /** Distance between the two cushion corners before rounding. */
  mouth: number;
  /** How far the jaw turns away from the rail line (45° or 90° would be parallel jaws). */
  turn: number;
  /** Radius that rounds the cushion corner. */
  round: number;
  /** Distance from the mouth line to the edge of the hole. */
  shelf: number;
  hole: number;
}

export interface TableSpec {
  kind: TableKind;
  length: number;
  width: number;
  ballRadius: number;
  ballMass: number;
  cushionDepth: number;
  railWidth: number;
  corner: PocketSpec;
  side: PocketSpec;
}

export interface Pt {
  x: number;
  y: number;
}

export interface Pocket extends Pt {
  id: number;
  r: number;
  /** Unit vector pointing away from the table. */
  ox: number;
  oy: number;
  side: boolean;
}

export interface Segment {
  ax: number;
  ay: number;
  dx: number;
  dy: number;
  len: number;
  nx: number;
  ny: number;
}

export interface Arc extends Pt {
  r: number;
}

/** Outline of one cushion's nose, from pocket to pocket, for drawing. */
export interface CushionPiece {
  nose: Pt[];
  back: Pt[];
}

export interface Table {
  spec: TableSpec;
  surface: Surface;
  halfL: number;
  halfW: number;
  noseZ: number;
  segments: Segment[];
  arcs: Arc[];
  pockets: Pocket[];
  pieces: CushionPiece[];
}

const deg = Math.PI / 180;

export const TABLE_SPECS: Record<TableKind, TableSpec> = {
  pool: {
    kind: 'pool',
    length: 2.54,
    width: 1.27,
    ballRadius: 0.05715 / 2,
    ballMass: 0.17,
    cushionDepth: 0.05,
    railWidth: 0.15,
    corner: { mouth: 0.12, turn: 38 * deg, round: 0.004, shelf: 0.038, hole: 0.062 },
    side: { mouth: 0.133, turn: 76 * deg, round: 0.004, shelf: 0.006, hole: 0.0635 },
  },
  snooker: {
    kind: 'snooker',
    length: 3.569,
    width: 1.778,
    ballRadius: 0.0525 / 2,
    ballMass: 0.142,
    cushionDepth: 0.045,
    railWidth: 0.15,
    corner: { mouth: 0.09, turn: 42 * deg, round: 0.06, shelf: 0.03, hole: 0.052 },
    side: { mouth: 0.097, turn: 80 * deg, round: 0.03, shelf: 0.008, hole: 0.054 },
  },
};

export const SNOOKER_MARKS = {
  baulkFromCushion: 0.737,
  dRadius: 0.292,
  blackFromTop: 0.324,
} as const;

function addPiece(t: Table, p0: Pt, p1: Pt, c0: PocketSpec, c1: PocketSpec): void {
  const L = Math.sqrt((p1.x - p0.x) ** 2 + (p1.y - p0.y) ** 2);
  const d = { x: (p1.x - p0.x) / L, y: (p1.y - p0.y) / L };
  // Pieces run clockwise seen from above, so the table is on the right-hand side.
  const n = { x: d.y, y: -d.x };
  const depth = t.spec.cushionDepth;
  const at = (o: Pt, along: number, inward: number): Pt => ({
    x: o.x + d.x * along + n.x * inward,
    y: o.y + d.y * along + n.y * inward,
  });
  const seg = (a: Pt, b: Pt): void => {
    const len = Math.sqrt((b.x - a.x) ** 2 + (b.y - a.y) ** 2);
    const dx = (b.x - a.x) / len;
    const dy = (b.y - a.y) / len;
    t.segments.push({ ax: a.x, ay: a.y, dx, dy, len, nx: dy, ny: -dx });
  };

  const end = (o: Pt, c: PocketSpec, dir: 1 | -1) => {
    const s = dsin(c.turn);
    const co = dcos(c.turn);
    const trim = (c.round * s) / (1 + co);
    const len = depth / s;
    const jaw = (k: number): Pt => at(o, -dir * co * k, -s * k);
    const center = at(o, dir * trim, -c.round);
    t.arcs.push({ ...center, r: c.round }, { ...jaw(len), r: 0 });
    const curve: Pt[] = [];
    const steps = 8;
    for (let i = 0; i <= steps; i++) {
      const a = (c.turn * i) / steps;
      curve.push(at(center, -dir * c.round * dsin(a), c.round * dcos(a)));
    }
    return { tip: jaw(len), jawTangent: jaw(trim), railTangent: at(o, dir * trim, 0), curve };
  };

  const a = end(p0, c0, 1);
  const b = end(p1, c1, -1);
  seg(a.tip, a.jawTangent);
  seg(a.railTangent, b.railTangent);
  seg(b.jawTangent, b.tip);

  const nose = [a.tip, ...a.curve.reverse(), ...b.curve, b.tip];
  const back = nose.map((p) => {
    const inward = (p.x - p0.x) * n.x + (p.y - p0.y) * n.y;
    return { x: p.x - n.x * (inward + depth), y: p.y - n.y * (inward + depth) };
  });
  t.pieces.push({ nose, back });
}

export function buildTable(spec: TableSpec): Table {
  const X = spec.length / 2;
  const Y = spec.width / 2;
  const surface = SURFACES[spec.kind];
  const t: Table = {
    spec,
    surface,
    halfL: X,
    halfW: Y,
    noseZ: surface.noseHeight * 2 * spec.ballRadius,
    segments: [],
    arcs: [],
    pockets: [],
    pieces: [],
  };
  const k = Math.SQRT1_2;
  const c = spec.corner.mouth * k;
  const s = spec.side.mouth / 2;
  const { corner, side } = spec;

  addPiece(t, { x: -X + c, y: Y }, { x: -s, y: Y }, corner, side);
  addPiece(t, { x: s, y: Y }, { x: X - c, y: Y }, side, corner);
  addPiece(t, { x: X, y: Y - c }, { x: X, y: -Y + c }, corner, corner);
  addPiece(t, { x: X - c, y: -Y }, { x: s, y: -Y }, corner, side);
  addPiece(t, { x: -s, y: -Y }, { x: -X + c, y: -Y }, side, corner);
  addPiece(t, { x: -X, y: -Y + c }, { x: -X, y: Y - c }, corner, corner);

  const cornerOut = (-corner.mouth / 2 + corner.shelf + corner.hole) * k;
  const sideOut = side.shelf + side.hole;
  for (const [sx, sy] of [
    [-1, 1],
    [0, 1],
    [1, 1],
    [1, -1],
    [0, -1],
    [-1, -1],
  ] as const) {
    const isSide = sx === 0;
    t.pockets.push({
      id: t.pockets.length,
      x: isSide ? 0 : sx * (X + cornerOut),
      y: isSide ? sy * (Y + sideOut) : sy * (Y + cornerOut),
      r: isSide ? side.hole : corner.hole,
      ox: isSide ? 0 : sx * k,
      oy: isSide ? sy : sy * k,
      side: isSide,
    });
  }
  return t;
}

const cache = new Map<TableKind, Table>();
export function getTable(kind: TableKind): Table {
  let t = cache.get(kind);
  if (!t) cache.set(kind, (t = buildTable(TABLE_SPECS[kind])));
  return t;
}
