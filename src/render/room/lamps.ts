import { AdditiveBlending, CylinderGeometry, DoubleSide, Mesh, MeshBasicMaterial } from 'three';
import { beamTexture } from '../textures';
import type { Batch, Look } from './batch';
import { CEILING_Y, FLOOR_Y, LAMP_Y, TABLES, type Slot } from './plan';
import { BRASS } from './shell';

const TOP = CEILING_Y - LAMP_Y;

/** The lamps over one table. */
export function addLamps(b: Batch, slot: Slot): void {
  const t = TABLES[slot];
  const outside: Look = { colour: '#16402f', gloss: 0.62, wrap: 0.6 };
  for (const dx of t.lamps) {
    b.at(t.x + dx, t.z, 0, LAMP_Y - FLOOR_Y);
    b.lathe(
      'plain',
      [
        [0.268, 0],
        [0.262, 0.012],
        [0.18, 0.105],
        [0.1, 0.175],
        [0.062, 0.2],
        [0.05, 0.24],
        [0.034, 0.262],
        [0, 0.268],
      ],
      {
        ...outside,
        // A breath of light on the metal so the shape shows against the dark.
        emit: 1,
        paint: (_x, y, _z, c) => c.multiplyScalar(0.22 + 0.2 * Math.max(0, 1 - y / 0.2)),
      },
      0,
      0,
      0,
      40,
    );
    b.ring('plain', 0.268, 0.0065, { ...BRASS, emit: 0.55 }, 0, 0, 0, [Math.PI / 2, 0, 0]);
    // White enamel inside, brightest near the bulb.
    b.lathe(
      'inside',
      [
        [0.262, 0.002],
        [0.18, 0.095],
        [0.1, 0.165],
        [0.03, 0.18],
      ],
      {
        colour: '#ffdca8',
        emit: 1,
        paint: (_x, y, _z, c) => c.multiplyScalar(0.75 + 1.5 * (y / 0.18) ** 1.5),
      },
      0,
      0,
      0,
      40,
    );
    b.ball('inside', 0.05, { colour: '#fff0d4', emit: 3.4 }, 0, 0.075, 0, 1.1);
    b.ball('plain', 0.05, { colour: '#fff0d4', emit: 3.4 }, 0, 0.075, 0, 1.1);
    b.rod('plain', [0.012, 0.012], 0.06, BRASS, 0, 0.29, 0);
    b.rod(
      'plain',
      [0.004, 0.004],
      TOP - 0.27,
      { colour: '#1a1210' },
      0,
      0.27 + (TOP - 0.27) / 2,
      0,
      undefined,
      6,
    );
    b.rod('plain', [0.05, 0.05], 0.03, BRASS, 0, TOP - 0.24, 0);
  }
  // A brass bar ties them together.
  const span = t.lamps[t.lamps.length - 1]! - t.lamps[0]!;
  b.at(t.x, t.z, 0, LAMP_Y - FLOOR_Y);
  b.rod(
    'plain',
    [0.012, 0.012],
    span + 0.36,
    { ...BRASS, emit: 0.16 },
    0,
    0.42,
    0,
    [0, 0, Math.PI / 2],
    10,
  );
}

/** Light in the air under the lamps: only on High, because it covers so much of the picture. */
export function makeBeams(slot: Slot): Mesh[] {
  const t = TABLES[slot];
  const air = new MeshBasicMaterial({
    map: beamTexture(),
    transparent: true,
    opacity: 0.045,
    blending: AdditiveBlending,
    side: DoubleSide,
    depthWrite: false,
  });
  return t.lamps.map((dx) => {
    const m = new Mesh(new CylinderGeometry(0.26, 0.92, 1.0, 36, 1, true), air);
    m.position.set(t.x + dx, LAMP_Y - 0.51, t.z);
    m.renderOrder = 4;
    return m;
  });
}
