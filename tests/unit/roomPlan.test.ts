import { describe, expect, test } from 'vitest';
import {
  bend,
  besideTable,
  BLOCKS,
  FLOOR_Y,
  HOMES,
  keepClear,
  poseOf,
  ROOM,
  ROUNDS,
  sight,
  SLOTS,
  TABLES,
  within,
  type Block,
  type Pose,
} from '../../src/render/room/plan';
import { stuck, Walker } from '../../src/game/walker';
import { lightAt, type Rgb } from '../../src/render/room/light';
import { STATIONS } from '../../src/render/station';

const outside = (b: Block, x: number, z: number): number =>
  Math.max(Math.abs(x - b.x) - b.hx, Math.abs(z - b.z) - b.hz);
const isTable = (b: Block): boolean =>
  SLOTS.some((s) => TABLES[s].x === b.x && TABLES[s].z === b.z);
const inRoom = (x: number, z: number, margin = 0): boolean =>
  x > ROOM.west + margin &&
  x < ROOM.east - margin &&
  z > ROOM.north + margin &&
  z < ROOM.south - margin;

describe('floor plan', () => {
  test('there is room to play on every side of every table', () => {
    for (const s of SLOTS) {
      const t = TABLES[s];
      expect(t.x - t.hx - ROOM.west).toBeGreaterThan(1.6);
      expect(ROOM.east - t.x - t.hx).toBeGreaterThan(1.6);
      expect(t.z - t.hz - ROOM.north).toBeGreaterThan(1.6);
      expect(ROOM.south - t.z - t.hz).toBeGreaterThan(1.6);
      for (const b of BLOCKS) {
        if (b.x === t.x && b.z === t.z) continue;
        const gap = Math.max(Math.abs(b.x - t.x) - b.hx - t.hx, Math.abs(b.z - t.z) - b.hz - t.hz);
        expect(gap, `${s} to ${JSON.stringify(b)}`).toBeGreaterThan(1.29);
      }
    }
  });

  test('furniture does not overlap', () => {
    BLOCKS.forEach((a, i) =>
      BLOCKS.slice(i + 1).forEach((b) => {
        const gap = Math.max(Math.abs(a.x - b.x) - a.hx - b.hx, Math.abs(a.z - b.z) - a.hz - b.hz);
        expect(gap, JSON.stringify([a, b])).toBeGreaterThan(0);
      }),
    );
  });

  test('people stand on free floor', () => {
    const spots = [...Object.values(HOMES), ...SLOTS.flatMap(besideTable)];
    for (const p of spots) {
      expect(inRoom(p.x, p.z, 0.3)).toBe(true);
      for (const b of BLOCKS)
        expect(outside(b, p.x, p.z), JSON.stringify([p, b])).toBeGreaterThan(0.2);
    }
  });
});

describe('walking up to things', () => {
  const spots = ((): { x: number; z: number }[] => {
    const all = [];
    for (let x = ROOM.west + 0.3; x < ROOM.east; x += 0.35)
      for (let z = ROOM.north + 0.3; z < ROOM.south; z += 0.35) all.push({ x, z });
    return all.filter((p) => !stuck(p));
  })();

  test('stools and round tables are not inside the furniture', () => {
    for (const r of ROUNDS) expect(inRoom(r.x, r.z, r.r), JSON.stringify(r)).toBe(true);
  });

  test('every place can be used by somebody standing near it', () => {
    const found = new Set<string>();
    for (const p of spots)
      for (let k = 0; k < 8; k++) {
        const place = within({ ...p, turn: (k * Math.PI) / 4 });
        if (place) found.add(place);
      }
    const wanted = STATIONS.filter((s) => s !== 'hub' && s !== 'cutthroat');
    expect([...found].sort()).toEqual([...wanted].sort());
  });

  test('the way from anywhere to every place is free', () => {
    const w = new Walker();
    const bad: string[] = [];
    for (const p of spots.filter((_, i) => i % 7 === 0))
      for (const to of STATIONS) {
        if (to === 'hub') continue;
        w.place(p.x, p.z, 0);
        const [a, c] = [sight(w).at, poseOf(to, 'eight').at];
        const b = bend(a, c);
        for (let i = 0; i <= 24; i++) {
          const t = i / 24;
          const at = [0, 1, 2].map(
            (n) => (1 - t) ** 2 * a[n]! + 2 * t * (1 - t) * b[n]! + t * t * c[n]!,
          );
          const into = BLOCKS.some(
            (q) => at[1]! < FLOOR_Y + q.h && outside(q, at[0]!, at[2]!) < -0.02,
          );
          if (into) {
            bad.push(`${to} from ${p.x.toFixed(2)},${p.z.toFixed(2)}`);
            break;
          }
        }
      }
    expect(bad).toEqual([]);
  });
});

describe('camera', () => {
  const clear = ([x, y, z]: Pose['at']): void => {
    expect(inRoom(x, z, 0.15)).toBe(true);
    for (const b of BLOCKS) {
      const free = y > FLOOR_Y + b.h + 0.05 || outside(b, x, z) > 0.1;
      expect(free, JSON.stringify([x, y, z, b])).toBe(true);
    }
  };

  test('no glide between two places goes through anything', () => {
    for (const slot of SLOTS) {
      for (const from of STATIONS) {
        for (const to of STATIONS) {
          const [a, c] = [poseOf(from, slot).at, poseOf(to, slot).at];
          const b = bend(a, c);
          for (let i = 0; i <= 24; i++) {
            const t = i / 24;
            const at = ([0, 1, 2] as const).map(
              (k) => (1 - t) ** 2 * a[k] + 2 * t * (1 - t) * b[k] + t * t * c[k],
            );
            clear(at as [number, number, number]);
          }
        }
      }
    }
  });

  test('a free camera is pushed out of furniture and stays in the room', () => {
    for (let x = -7; x <= 7; x += 0.5) {
      for (let z = -9; z <= 9; z += 0.5) {
        const p = { x, y: 0.3, z };
        keepClear(p);
        expect(inRoom(p.x, p.z)).toBe(true);
        const table = BLOCKS.filter(isTable).find((b) => outside(b, p.x, p.z) < 0);
        if (table) expect(p.y).toBeGreaterThan(FLOOR_Y + table.h);
      }
    }
  });
});

test('tables are bright, the floor under them is not, and nowhere is black', () => {
  const at = (x: number, y: number, z: number): number => {
    const out: Rgb = [0, 0, 0];
    lightAt(x, y, z, 0, 1, 0, out);
    return out[0] + out[1] + out[2];
  };
  for (const s of SLOTS) {
    const { x, z } = TABLES[s];
    expect(at(x, 0, z)).toBeGreaterThan(5 * at(x, FLOOR_Y, z));
  }
  for (let x = -5; x <= 5; x++)
    for (let z = -7; z <= 8; z++) expect(at(x, FLOOR_Y, z)).toBeGreaterThan(0.12);
});
