/* The board drawn from the numbers the game scores by: beds, wire spider and wire numbers. */
import {
  BufferGeometry,
  CircleGeometry,
  CylinderGeometry,
  RingGeometry,
  TorusGeometry,
} from 'three';
import {
  BOARD_RADIUS,
  BULL_RADIUS,
  DOUBLE_INNER,
  DOUBLE_OUTER,
  ORDER,
  OUTER_BULL_RADIUS,
  TREBLE_INNER,
  TREBLE_OUTER,
} from '../../darts/config';
import { createRng } from '../../physics/dmath';
import { merge, paint } from '../parts/mesh';

const STEP = (Math.PI * 2) / 20;
const BLACK = '#17130f';
const CREAM = '#d9c79b';
const RED = '#a51d1d';
const GREEN = '#1c6a43';

/** Middle of a wedge, in radians anticlockwise from the right. */
export const wedgeAngle = (i: number): number => Math.PI / 2 - i * STEP;

export function bedColour(wedge: number, ring: 'single' | 'treble' | 'double'): string {
  const dark = wedge % 2 === 0;
  if (ring === 'single') return dark ? BLACK : CREAM;
  return dark ? RED : GREEN;
}

/** Strokes of the digits in a box 1 wide and 1.7 high. */
const DIGITS: Record<string, readonly (readonly [number, number])[]> = {
  '0': [
    [0, 0.3],
    [0, 1.4],
    [0.3, 1.7],
    [0.7, 1.7],
    [1, 1.4],
    [1, 0.3],
    [0.7, 0],
    [0.3, 0],
    [0, 0.3],
  ],
  '1': [
    [0.2, 1.35],
    [0.6, 1.7],
    [0.6, 0],
  ],
  '2': [
    [0, 1.35],
    [0.3, 1.7],
    [0.7, 1.7],
    [1, 1.35],
    [0.95, 1.05],
    [0, 0],
    [1, 0],
  ],
  '3': [
    [0, 1.5],
    [0.35, 1.7],
    [0.75, 1.7],
    [1, 1.4],
    [0.9, 1.05],
    [0.5, 0.9],
    [0.9, 0.75],
    [1, 0.35],
    [0.7, 0],
    [0.3, 0],
    [0, 0.2],
  ],
  '4': [
    [0.75, 0],
    [0.75, 1.7],
    [0, 0.55],
    [1, 0.55],
  ],
  '5': [
    [0.95, 1.7],
    [0.1, 1.7],
    [0.05, 0.95],
    [0.6, 1.05],
    [1, 0.75],
    [1, 0.35],
    [0.65, 0],
    [0.25, 0],
    [0, 0.2],
  ],
  '6': [
    [0.85, 1.65],
    [0.4, 1.55],
    [0.05, 0.9],
    [0, 0.4],
    [0.3, 0],
    [0.7, 0],
    [1, 0.35],
    [0.9, 0.85],
    [0.55, 1],
    [0.05, 0.75],
  ],
  '7': [
    [0, 1.7],
    [1, 1.7],
    [0.35, 0],
  ],
  '8': [
    [0.5, 0.9],
    [0.1, 1.15],
    [0.15, 1.55],
    [0.5, 1.7],
    [0.85, 1.55],
    [0.9, 1.15],
    [0.5, 0.9],
    [0, 0.6],
    [0.05, 0.2],
    [0.5, 0],
    [0.95, 0.2],
    [1, 0.6],
    [0.5, 0.9],
  ],
  '9': [
    [0.15, 0.05],
    [0.6, 0.15],
    [0.95, 0.8],
    [1, 1.3],
    [0.7, 1.7],
    [0.3, 1.7],
    [0, 1.35],
    [0.1, 0.85],
    [0.45, 0.7],
    [0.95, 0.95],
  ],
};

/** One straight wire from a to b on the plane z. */
function wire(
  ax: number,
  ay: number,
  bx: number,
  by: number,
  z: number,
  r: number,
): BufferGeometry {
  const length = Math.hypot(bx - ax, by - ay);
  const g = new CylinderGeometry(r, r, length + r, 5, 1, true);
  g.rotateZ(Math.atan2(by - ay, bx - ax) - Math.PI / 2);
  return g.translate((ax + bx) / 2, (ay + by) / 2, z);
}

function numbers(): BufferGeometry[] {
  const out: BufferGeometry[] = [];
  const size = 0.0115;
  const at = (DOUBLE_OUTER + BOARD_RADIUS) / 2 + 0.001;
  ORDER.forEach((n, i) => {
    const a = wedgeAngle(i);
    const text = String(n);
    const wide = text.length * size + (text.length - 1) * size * 0.45;
    [...text].forEach((d, k) => {
      const left = Math.cos(a) * at - wide / 2 + k * size * 1.45;
      const low = Math.sin(a) * at - size * 0.85;
      const path = DIGITS[d]!;
      for (let j = 1; j < path.length; j++) {
        const [p, q] = [path[j - 1]!, path[j]!];
        out.push(
          wire(
            left + p[0] * size,
            low + p[1] * size,
            left + q[0] * size,
            low + q[1] * size,
            0.0025,
            0.0013,
          ),
        );
      }
    });
  });
  return out;
}

/** The coloured beds and the wires over them, the face at z = 0. */
export function boardGeometry(): { beds: BufferGeometry; wires: BufferGeometry } {
  const rng = createRng(19);
  const beds: BufferGeometry[] = [];
  /** Bristle: a little lighter and darker from point to point. */
  const bristle = () => 0.82 + rng() * 0.36;
  const sector = (a: number, b: number, i: number, colour: string, steps: number): void => {
    const g = new RingGeometry(a, b, 6, steps, wedgeAngle(i) - STEP / 2, STEP);
    beds.push(paint(g, colour, bristle));
  };
  ORDER.forEach((_, i) => {
    sector(OUTER_BULL_RADIUS, TREBLE_INNER, i, bedColour(i, 'single'), 9);
    sector(TREBLE_INNER, TREBLE_OUTER, i, bedColour(i, 'treble'), 1);
    sector(TREBLE_OUTER, DOUBLE_INNER, i, bedColour(i, 'single'), 6);
    sector(DOUBLE_INNER, DOUBLE_OUTER, i, bedColour(i, 'double'), 1);
  });
  beds.push(paint(new RingGeometry(DOUBLE_OUTER, BOARD_RADIUS, 80, 3), '#100d0a', bristle));
  beds.push(paint(new RingGeometry(BULL_RADIUS, OUTER_BULL_RADIUS, 32, 1), GREEN, bristle));
  beds.push(paint(new CircleGeometry(BULL_RADIUS, 24), RED, bristle));

  const wires: BufferGeometry[] = [];
  for (const r of [
    BULL_RADIUS,
    OUTER_BULL_RADIUS,
    TREBLE_INNER,
    TREBLE_OUTER,
    DOUBLE_INNER,
    DOUBLE_OUTER,
  ]) {
    wires.push(new TorusGeometry(r, 0.0007, 5, r < 0.02 ? 32 : 100).translate(0, 0, 0.0006));
  }
  for (let i = 0; i < 20; i++) {
    const a = wedgeAngle(i) + STEP / 2;
    const [c, s] = [Math.cos(a), Math.sin(a)];
    wires.push(
      wire(
        c * OUTER_BULL_RADIUS,
        s * OUTER_BULL_RADIUS,
        c * DOUBLE_OUTER,
        s * DOUBLE_OUTER,
        0.0006,
        0.0006,
      ),
    );
  }
  wires.push(
    new TorusGeometry((DOUBLE_OUTER + BOARD_RADIUS) / 2 + 0.02, 0.0009, 5, 100).translate(
      0,
      0,
      0.001,
    ),
  );
  wires.push(...numbers());
  return { beds: merge(beds), wires: merge(wires) };
}
