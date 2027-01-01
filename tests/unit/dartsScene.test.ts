import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { bedAt, spotOf } from '../../src/darts/board';
import {
  BOARD_RADIUS,
  BULL_HEIGHT,
  DOUBLE_OUTER,
  LINE_DISTANCE,
  ORDER,
  TREBLE_OUTER,
} from '../../src/darts/config';
import { flightOf } from '../../src/darts/flight';
import { bedColour, boardGeometry, wedgeAngle } from '../../src/render/darts/board';
import { BOARD_AT, boardToRoom, FACE, LINE_X } from '../../src/render/darts/layout';
import { DartsScene, onWire } from '../../src/render/darts/scene';
import { DARTS, FLOOR_Y } from '../../src/render/room/plan';

const throwAt = (x: number, y: number) => flightOf({ aim: { x, y }, error: { x: 0, y: 0 } });

describe('the dart board', () => {
  it('stands where the rules have it', () => {
    expect(BOARD_AT[1]).toBeCloseTo(FLOOR_Y + BULL_HEIGHT);
    expect(LINE_X - BOARD_AT[0]).toBeCloseTo(LINE_DISTANCE);
    expect(BOARD_AT[0]).toBeCloseTo(DARTS.x + FACE);
    // The thrower's right is north.
    expect(boardToRoom(0.1, 0)[2]).toBeCloseTo(DARTS.z - 0.1);
  });

  it('paints every point in the colour of the bed that scores there', () => {
    const { beds } = boardGeometry();
    const pos = beds.getAttribute('position');
    const index = beds.index!;
    const col = beds.getAttribute('color');
    let checked = 0;
    for (let i = 0; i < index.count; i += 3) {
      const ids = [0, 1, 2].map((k) => index.getX(i + k));
      const x = ids.reduce((s, k) => s + pos.getX(k), 0) / 3;
      const y = ids.reduce((s, k) => s + pos.getY(k), 0) / 3;
      const bed = bedAt(x, y);
      if (!bed.multiplier || bed.number === 25) continue;
      const wedge = ORDER.indexOf(bed.number as (typeof ORDER)[number]);
      const ring = bed.multiplier === 3 ? 'treble' : bed.multiplier === 2 ? 'double' : 'single';
      const want = bedColour(wedge, ring);
      const red = col.getX(ids[0]!);
      const green = col.getY(ids[0]!);
      if (want === bedColour(0, 'treble')) expect(red).toBeGreaterThan(green * 3);
      else if (want === bedColour(1, 'treble')) expect(green).toBeGreaterThan(red * 3);
      else if (want === bedColour(1, 'single')) expect(red).toBeGreaterThan(0.4);
      else expect(red).toBeLessThan(0.02);
      checked++;
    }
    expect(checked).toBeGreaterThan(1000);
  });

  it('has the numbers clockwise from the top', () => {
    ORDER.forEach((n, i) => {
      const a = wedgeAngle(i);
      expect(bedAt(0.13 * Math.cos(a), 0.13 * Math.sin(a)).number).toBe(n);
    });
    expect(TREBLE_OUTER).toBeLessThan(DOUBLE_OUTER);
    expect(DOUBLE_OUTER).toBeLessThan(BOARD_RADIUS);
  });
});

describe('darts', () => {
  it('flies to its landing, sticks, quivers and comes to rest', () => {
    const scene = new DartsScene();
    const spot = spotOf(20, 1);
    scene.throw(throwAt(spot.x, spot.y), 1);
    const dart = scene.meshes[0]!;
    expect(dart.position.z).toBeCloseTo(LINE_DISTANCE);
    const heard = [];
    for (let i = 0; i < 100; i++) heard.push(...scene.update(0.016).sounds);
    expect(heard).toEqual(['dartBoard']);
    expect(dart.position.x).toBeCloseTo(spot.x);
    expect(dart.position.y).toBeCloseTo(spot.y);
    expect(dart.position.z).toBeLessThan(0);
    const first = dart.rotation.x;
    expect(Math.abs(first)).toBeLessThan(0.3);
    expect(scene.update(1).moving).toBe(false);
    expect(dart.rotation.x).toBe(first);
    scene.clear();
    expect(scene.update(0.1).sounds).toEqual(['dartPull']);
    scene.update(1);
    expect(scene.count).toBe(0);
    scene.dispose();
  });

  it('drops a miss to the floor', () => {
    const scene = new DartsScene();
    scene.throw(throwAt(0.3, 0), 0);
    const heard = [];
    for (let i = 0; i < 100; i++) heard.push(...scene.update(0.016).sounds);
    expect(heard).toEqual(['dartFall']);
    const at = new Vector3();
    scene.group.updateMatrixWorld(true);
    scene.meshes[0]!.getWorldPosition(at);
    expect(at.y).toBeLessThan(FLOOR_Y + 0.03);
    scene.dispose();
  });

  it('knows the wires', () => {
    expect(onWire(0, TREBLE_OUTER)).toBe(true);
    expect(onWire(0, 0.13)).toBe(false);
    const a = wedgeAngle(0) - Math.PI / 20;
    expect(onWire(0.13 * Math.cos(a), 0.13 * Math.sin(a))).toBe(true);
  });
});
