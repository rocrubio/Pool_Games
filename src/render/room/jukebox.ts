import {
  BufferGeometry,
  Color,
  ExtrudeGeometry,
  Float32BufferAttribute,
  Path,
  Shape,
  Vector3,
  CatmullRomCurve3,
  TubeGeometry,
} from 'three';
import type { Batch, Look } from './batch';
import { JUKEBOX } from './plan';
import type { Print, Region } from './prints';
import { BRASS, WALNUT } from './shell';

const CHROME: Look = { colour: '#d9d4cc', gloss: 0.9, metal: 1 };

/** Upright with a round top: `w` is half the width, `y` where the arch starts. */
function arch<T extends Path>(p: T, w: number, low: number, y: number): T {
  p.moveTo(-w, low);
  p.lineTo(w, low);
  p.lineTo(w, y);
  p.absarc(0, y, w, 0, Math.PI, false);
  p.lineTo(-w, low);
  return p;
}

const archLine = (w: number, low: number, y: number): Vector3[] => {
  const out: Vector3[] = [];
  for (let i = 0; i < 8; i++) out.push(new Vector3(w, low + ((y - low) * i) / 8, 0));
  for (let i = 0; i <= 20; i++) {
    const a = (Math.PI * i) / 20;
    out.push(new Vector3(Math.cos(a) * w, y + Math.sin(a) * w, 0));
  }
  for (let i = 7; i >= 0; i--) out.push(new Vector3(-w, low + ((y - low) * i) / 8, 0));
  return out;
};

const slab = (
  outer: number,
  inner: number,
  low: number,
  y: number,
  depth: number,
): ExtrudeGeometry => {
  const s = arch(new Shape(), outer, low, y);
  if (inner) s.holes.push(arch(new Path(), inner, low + (outer - inner), y));
  return new ExtrudeGeometry(s, {
    depth,
    bevelEnabled: true,
    bevelSize: 0.008,
    bevelThickness: 0.008,
    bevelSegments: 2,
    curveSegments: 28,
  });
};

/** Rays of coloured glass behind the arch. */
function rays(r: number, n: number): BufferGeometry {
  const p: number[] = [];
  const c: number[] = [];
  for (let i = 0; i < n; i++) {
    const a = (Math.PI * i) / n;
    const b = (Math.PI * (i + 1)) / n;
    const mid = (a + b) / 2;
    p.push(Math.cos(mid) * 0.01, Math.sin(mid) * 0.01, 0);
    p.push(Math.cos(a + 0.004) * r, Math.sin(a + 0.004) * r, 0);
    p.push(Math.cos(b - 0.004) * r, Math.sin(b - 0.004) * r, 0);
    c.push(i, 0, i, 1, i, 1);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(p, 3));
  g.setAttribute('uv', new Float32BufferAttribute(c, 2));
  g.computeVertexNormals();
  return g;
}

/** `tubes` are drawn with a slow run of colours; their v coordinate goes along the glass. */
export function addJukebox(b: Batch, at: Record<Print, Region>): void {
  b.at(JUKEBOX.x + 0.36, JUKEBOX.z, -Math.PI / 2);
  const Y = 1.02;
  b.box('wood', [0.98, 0.14, 0.66], { ...WALNUT, colour: '#38190f' }, 0, 0.07, 0.34);
  b.add(
    'wood',
    slab(0.43, 0, 0.12, Y, 0.56),
    { ...WALNUT, colour: '#7a3417', gloss: 0.55 },
    0,
    0,
    0.02,
  );
  // Front: chrome arch, two rings of glass, sunburst, titles, buttons, grille.
  b.add('plain', slab(0.455, 0.42, 0.13, Y, 0.05), CHROME, 0, 0, 0.58);
  b.add('plain', slab(0.352, 0.334, 0.2, Y, 0.045), CHROME, 0, 0, 0.6);
  b.add('plain', slab(0.42, 0, 0.14, Y, 0.012), { colour: '#26090c', gloss: 0.7 }, 0, 0, 0.59);
  for (const [r, thick] of [[0.387, 0.027]] as const) {
    const curve = new CatmullRomCurve3(archLine(r, 0.2, Y));
    b.add(
      'tubes',
      new TubeGeometry(curve, 90, thick, 10),
      { colour: '#ffffff', emit: 1 },
      0,
      0,
      0.632,
    );
  }
  for (const h of [0.2, 0.58, 1.02]) {
    for (const s of [-1, 1]) b.rod('plain', [0.034, 0.034], 0.03, CHROME, s * 0.387, h, 0.632);
  }
  b.rod('plain', [0.034, 0.034], 0.03, CHROME, 0, Y + 0.387, 0.632, [0, 0, Math.PI / 2]);
  const warm = new Color();
  b.add(
    'plain',
    rays(0.325, 15),
    {
      colour: '#fff',
      emit: 0.55,
      gloss: 0.5,
      paint: (x, y, _z, c) => {
        const i = Math.round((Math.atan2(y, x) / Math.PI) * 15 - 0.5);
        c.set(i % 2 ? '#ffb347' : '#d8301f').multiplyScalar(
          0.4 + 0.9 * (1 - Math.hypot(x, y) / 0.36),
        );
        if (Math.hypot(x, y) < 0.1) c.lerp(warm.set('#ffb347'), 0.3);
      },
    },
    0,
    Y,
    0.612,
  );
  b.ball('plain', 0.075, { colour: '#c9281f', gloss: 0.9, emit: 0.7 }, 0, Y + 0.02, 0.6, 1);
  b.box('plain', [0.66, 0.035, 0.05], CHROME, 0, Y - 0.02, 0.63);
  b.card(
    'prints',
    0.6,
    0.3,
    { colour: '#fff', emit: 0.5, region: at.labels },
    0,
    Y - 0.2,
    0.632,
    [-0.1, 0, 0],
  );
  b.box('plain', [0.66, 0.028, 0.06], CHROME, 0, Y - 0.37, 0.635);
  for (let i = 0; i < 12; i++) {
    b.box(
      'plain',
      [0.036, 0.024, 0.022],
      { colour: i % 2 ? '#fff0d0' : '#ffb347', emit: 0.4 },
      (i - 5.5) * 0.05,
      Y - 0.42,
      0.635,
    );
  }
  for (let i = 0; i < 13; i++) {
    b.rod(
      'plain',
      [0.009, 0.009],
      0.3,
      i % 3 ? { ...BRASS, colour: '#9a6a34' } : CHROME,
      (i - 6) * 0.047,
      0.38,
      0.62,
      undefined,
      8,
    );
  }
  b.box('plain', [0.66, 0.31, 0.01], { colour: '#ff7a2a', emit: 0.2 }, 0, 0.38, 0.604);
  b.box('plain', [0.66, 0.028, 0.05], CHROME, 0, 0.215, 0.63);
}
