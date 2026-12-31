import type { Batch, Look } from './batch';
import { PHONE } from './plan';
import type { Print, Region } from './prints';
import { BRASS, DARK, WALNUT } from './shell';

const RED: Look = { colour: '#8c1a20', gloss: 0.5, grain: true };
const BAKELITE: Look = { colour: '#1c1513', gloss: 0.75 };

/** A nook in the corner with glass sides, a lit sign and an old wall telephone. Faces south. */
export function addPhone(b: Batch, at: Record<Print, Region>): void {
  b.at(PHONE.x, PHONE.z);
  const [w, d, h] = [0.52, 0.48, 2.12];
  for (const x of [-1, 1]) {
    for (const z of [-1, 1]) b.box('wood', [0.075, h, 0.075], RED, x * w, h / 2, z * d);
    b.box('wood', [0.05, 0.72, 2 * d], RED, x * w, 0.38, 0);
    b.box('wood', [0.055, 0.5, 2 * d - 0.3], { ...RED, colour: '#6a1218' }, x * w, 0.38, 0);
    b.box('wood', [0.05, 0.05, 2 * d], RED, x * w, 1.2, 0);
    b.box('wood', [0.05, 0.05, 2 * d], RED, x * w, 1.62, 0);
    b.box('wood', [0.035, h - 0.7, 0.035], RED, x * w, h / 2 + 0.35, 0);
    // Panes catch a little of the light inside.
    b.box('glow', [0.004, 1.3, 2 * d - 0.08], { colour: '#ffb468', emit: 0.045 }, x * w, 1.42, 0);
  }
  b.box('wood', [2 * w, h, 0.03], { ...WALNUT, colour: '#8a4a28' }, 0, h / 2, -d + 0.02);
  for (let i = -3; i <= 3; i++)
    b.box('wood', [0.012, h - 0.1, 0.036], DARK, i * 0.14, h / 2, -d + 0.024);
  // Roof with a shallow curve and the sign.
  b.box('wood', [2 * w + 0.14, 0.07, 2 * d + 0.14], RED, 0, h + 0.035, 0);
  b.box('wood', [2 * w + 0.06, 0.26, 2 * d + 0.06], RED, 0, h + 0.2, 0);
  b.box('wood', [2 * w + 0.14, 0.05, 2 * d + 0.14], RED, 0, h + 0.35, 0);
  b.box('plain', [2 * w - 0.04, 0.2, 0.02], BRASS, 0, h + 0.2, d + 0.036);
  b.card(
    'prints',
    2 * w - 0.09,
    0.17,
    { colour: '#fff', emit: 1.35, region: at.phone },
    0,
    h + 0.2,
    d + 0.049,
  );
  b.box('plain', [0.5, 0.02, 0.3], { colour: '#ffe2b0', emit: 2.2 }, 0, h - 0.015, 0);

  // The telephone: wooden box, dial, two bells, cradle, receiver and cord.
  const z = -d + 0.06;
  b.box('wood', [0.4, 0.66, 0.03], { ...WALNUT, colour: '#a35c30', gloss: 0.5 }, 0, 1.3, z);
  b.box('wood', [0.29, 0.5, 0.13], { ...WALNUT, colour: '#7a3a1e', gloss: 0.55 }, 0, 1.3, z + 0.07);
  b.card('prints', 0.19, 0.19, { colour: '#fff', emit: 0.62, region: at.dial }, 0, 1.25, z + 0.147);
  b.ring('plain', 0.1, 0.009, BRASS, 0, 1.25, z + 0.145);
  for (const s of [-1, 1]) {
    b.lathe(
      'plain',
      [
        [0.052, 0],
        [0.048, 0.016],
        [0.028, 0.032],
        [0, 0.038],
      ],
      BRASS,
      s * 0.065,
      1.51,
      z + 0.1,
    );
    b.tube(
      'plain',
      [
        [s * 0.145, 1.42, z + 0.08],
        [s * 0.19, 1.42, z + 0.1],
        [s * 0.21, 1.455, z + 0.12],
      ],
      0.008,
      BRASS,
      8,
    );
  }
  b.capsule('plain', 0.017, 0.2, BAKELITE, 0, 1.475, z + 0.16, [0, 0, Math.PI / 2]);
  for (const s of [-1, 1]) {
    b.lathe(
      'plain',
      [
        [0.02, -0.05],
        [0.036, -0.04],
        [0.036, -0.022],
        [0.016, 0],
      ],
      BAKELITE,
      s * 0.115,
      1.475,
      z + 0.16,
    );
  }
  b.tube(
    'plain',
    [
      [-0.115, 1.43, z + 0.17],
      [-0.17, 1.2, z + 0.2],
      [-0.12, 0.98, z + 0.17],
      [0, 1.02, z + 0.12],
    ],
    0.006,
    BAKELITE,
    24,
  );
  // Shelf with a directory and a pencil, and cards pinned beside the phone.
  b.box('wood', [0.86, 0.03, 0.27], { ...WALNUT, gloss: 0.5 }, 0, 0.9, z + 0.14);
  b.box('plain', [0.2, 0.05, 0.16], { colour: '#e2c46a' }, 0.26, 0.94, z + 0.14, [0, 0.2, 0]);
  b.box('plain', [0.19, 0.035, 0.155], { colour: '#efe2c4' }, 0.26, 0.982, z + 0.14, [0, 0.05, 0]);
  b.rod(
    'plain',
    [0.004, 0.004],
    0.16,
    { colour: '#e8b51e' },
    -0.24,
    0.92,
    z + 0.18,
    [Math.PI / 2, 0, 0.6],
    6,
  );
  const cards = ['#efe2c4', '#8fd6cf', '#ffb347', '#efe2c4', '#e58aa5'];
  cards.forEach((c, i) =>
    b.box(
      'plain',
      [0.085, 0.055, 0.003],
      { colour: c },
      i < 3 ? -0.32 : 0.33,
      1.62 - (i % 3) * 0.11,
      z - 0.018,
      [0, 0, (i - 2) * 0.09],
    ),
  );
  b.lathe(
    'plain',
    [
      [0, 0],
      [0.15, 0],
      [0.165, 0.03],
      [0.15, 0.05],
      [0, 0.055],
    ],
    RED,
    0.1,
    0.5,
    0.05,
    22,
  );
  b.rod('plain', [0.018, 0.018], 0.5, BRASS, 0.1, 0.25, 0.05);
}
