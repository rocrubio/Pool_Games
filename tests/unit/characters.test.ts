import { Vector3, type SkinnedMesh } from 'three';
import { describe, expect, it } from 'vitest';
import { LEVELS } from '../../src/bots/level';
import { crowded, HUB, makeHead } from '../../src/characters/head';
import {
  add,
  curve,
  elbow,
  ellipsoid,
  length,
  noise,
  rgb,
  smin,
  stick,
  sub,
  type V3,
} from '../../src/characters/maths';
import {
  blink,
  blinkStart,
  clampLook,
  ease,
  glance,
  lookAngles,
  MAX_PITCH,
  MAX_YAW,
  REACTION,
  reaction,
  tapping,
} from '../../src/characters/motion';
import { REGULARS } from '../../src/characters/people';
import { makeFigure, portrait } from '../../src/characters/figures';
import { ROSTER } from '../../src/characters/roster';
import { Sculptor } from '../../src/characters/sculpt';

describe('roster', () => {
  it('has the five levels in order, with one to five stars', () => {
    expect(ROSTER.map((c) => c.level)).toEqual([...LEVELS]);
    expect(ROSTER.map((c) => c.stars)).toEqual([1, 2, 3, 4, 5]);
  });

  it('gives everyone a name, a line and a tint of their own', () => {
    for (const pick of ['name', 'line', 'tint'] as const)
      expect(new Set(ROSTER.map((c) => c[pick])).size).toBe(5);
    for (const c of ROSTER) {
      expect(c.tint).toMatch(/^#[0-9a-f]{6}$/);
      expect(c.line.length).toBeLessThan(70);
    }
  });
});

describe('blinking', () => {
  it('is the same every time for the same person and differs between people', () => {
    expect(blink(blinkStart(3, 11) + 0.07, 11)).toBe(blink(blinkStart(3, 11) + 0.07, 11));
    expect(blinkStart(3, 11)).not.toBe(blinkStart(3, 23));
  });

  it('shuts the eyes fully, briefly, a dozen or so times a minute', () => {
    let shut = 0;
    let count = 0;
    let before = 0;
    for (let t = 0; t < 60; t += 0.01) {
      const b = blink(t, 5);
      expect(b).toBeGreaterThanOrEqual(0);
      expect(b).toBeLessThanOrEqual(1);
      if (b > 0.9) shut += 0.01;
      if (b > 0.5 && before <= 0.5) count++;
      before = b;
    }
    expect(count).toBeGreaterThan(10);
    expect(count).toBeLessThan(28);
    expect(shut).toBeLessThan(2.5);
  });
});

describe('looking about', () => {
  it('follows a point as far as a neck allows', () => {
    expect(lookAngles(0, 0, 2)).toEqual({ yaw: 0, pitch: 0 });
    expect(lookAngles(1, 0, 1).yaw).toBeCloseTo(Math.PI / 4);
    expect(lookAngles(1, 0, -1).yaw).toBeCloseTo(MAX_YAW);
    expect(lookAngles(-1, 0, -1).yaw).toBeCloseTo(-MAX_YAW);
    expect(lookAngles(0, 9, 1).pitch).toBeCloseTo(MAX_PITCH);
    expect(lookAngles(0, -9, 1).pitch).toBeCloseTo(-MAX_PITCH);
    expect(clampLook(9, -9, 0.3, 0.2)).toEqual({ yaw: 0.3, pitch: -0.2 });
  });

  it('glances stay within the limits', () => {
    for (let t = 0; t < 300; t += 1.3) {
      const g = glance(t, 7);
      expect(Math.abs(g.yaw)).toBeLessThan(MAX_YAW);
      expect(Math.abs(g.pitch)).toBeLessThan(MAX_PITCH);
    }
  });

  it('eases alike at any frame rate', () => {
    let x = 0;
    for (let i = 0; i < 60; i++) x = ease(x, 1, 3, 1 / 60);
    expect(x).toBeCloseTo(ease(0, 1, 3, 1), 6);
  });

  it('taps a finger without a jump from one frame to the next', () => {
    let low = 1;
    for (let t = 0; t < 8; t += 1 / 60) {
      low = Math.min(low, tapping(t));
      expect(Math.abs(tapping(t + 1 / 60) - tapping(t))).toBeLessThan(0.3);
    }
    expect(low).toBeLessThan(0.1);
  });

  it('reacts for a second and a half', () => {
    expect(reaction(-1)).toBe(0);
    expect(reaction(0.5)).toBe(1);
    expect(reaction(REACTION)).toBe(0);
    expect(reaction(99)).toBe(0);
  });
});

describe('shapes', () => {
  it('measures distances', () => {
    expect(ellipsoid(2, 0, 0, 1, 1, 1)).toBeCloseTo(1);
    expect(ellipsoid(0, 0, 0, 1, 2, 3)).toBeLessThan(0);
    expect(stick([0, 2, 0], [0, 0, 0], [0, 1, 0], 0.25)).toBeCloseTo(0.75);
    expect(smin(1, 5, 0.5)).toBe(1);
    expect(smin(1, 1, 0.4)).toBeCloseTo(0.9);
  });

  it('keeps noise repeatable and in range', () => {
    for (let i = 0; i < 200; i++) {
      const n = noise(i * 0.37, i * 0.11, -i * 0.23);
      expect(n).toBe(noise(i * 0.37, i * 0.11, -i * 0.23));
      expect(Math.abs(n)).toBeLessThanOrEqual(1);
    }
  });

  it('runs a curve through its points and bends an elbow to length', () => {
    const pts: V3[] = [
      [0, 0, 0],
      [1, 2, 0],
      [3, 1, 1],
    ];
    expect(curve(pts, 0)).toEqual(pts[0]);
    expect(length(sub(curve(pts, 0.5), pts[1]!))).toBeCloseTo(0);
    const e = elbow([0, 1, 0], [0.1, 0.7, 0.2], 0.25, 0.22, [1, 0, -1]);
    expect(length(sub(e, [0, 1, 0]))).toBeCloseTo(0.25);
    expect(length(sub(e, [0.1, 0.7, 0.2]))).toBeCloseTo(0.22);
  });

  it('turns hex colours into linear light', () => {
    expect(rgb('#ffffff')).toEqual([1, 1, 1]);
    expect(rgb('#800000')[0]).toBeCloseTo(0.2159, 3);
  });

  it('crowds steps where asked, always in order', () => {
    const c = crowded(20, (x) => (x > 0.5 ? 5 : 1));
    expect(c[0]).toBeCloseTo(0);
    expect(c[20]).toBeCloseTo(1);
    c.slice(1).forEach((x, i) => expect(x).toBeGreaterThan(c[i]!));
    expect(c.filter((x) => x > 0.5).length).toBeGreaterThan(14);
  });
});

describe('heads and bodies', () => {
  it.each(LEVELS)('%s: every line from the middle of the head meets the skin', (level) => {
    const h = makeHead(REGULARS[level].face);
    for (let a = -3; a <= 3; a += 0.25)
      for (let b = 0.3; b < 2.8; b += 0.25) {
        const dir: V3 = [Math.sin(a) * Math.sin(b), Math.cos(b), Math.cos(a) * Math.sin(b)];
        const p = add(HUB, dir, h.reach(dir));
        expect(Math.abs(h.distance(p))).toBeLessThan(0.02);
      }
    expect(h.distance(h.eye[0])).toBeLessThan(0);
  });

  it.each(LEVELS)('%s: is light enough for the room and has no broken corners', (level) => {
    const p = REGULARS[level];
    const s = new Sculptor(0.76);
    const h = makeHead(p.face);
    s.place(p.headAt, p.headSize);
    p.hair(s, h);
    s.place([0, 0, 0], 1);
    p.body(s, h);
    expect(s.triangles).toBeLessThanOrEqual(level === 'easy' ? 9000 : 7000);
    const g = s.build();
    for (const name of ['position', 'normal', 'color', 'skinWeight'])
      expect(Array.from(g.getAttribute(name).array).every(Number.isFinite)).toBe(true);
    g.computeBoundingBox();
    expect(g.boundingBox!.min.y).toBeGreaterThan(-0.01);
    expect(g.boundingBox!.max.y).toBeGreaterThan(1.55);
    expect(g.boundingBox!.max.y).toBeLessThan(1.9);
  });
});

describe('figures', () => {
  it('has a finished picture of everyone', async () => {
    const urls = await Promise.all(LEVELS.map((l) => portrait(l)));
    expect(new Set(urls).size).toBe(5);
    LEVELS.forEach((l, i) => expect(urls[i]).toContain(`${l}`));
  });

  it.each(LEVELS)('%s: stands still on the floor while the rest moves', (level) => {
    const figure = makeFigure(level);
    const mesh = figure.group.children[0] as SkinnedMesh;
    const at = mesh.geometry.getAttribute('position');
    const low = Array.from({ length: at.count }, (_, i) => i).filter((i) => at.getY(i) < 0.03);
    const place = (i: number): Vector3 =>
      mesh.applyBoneTransform(i, new Vector3().fromBufferAttribute(at, i));
    const pose = (t: number): void => {
      figure.update(t, 1 / 30);
      figure.group.updateMatrixWorld(true);
      mesh.skeleton.update();
    };
    pose(0);
    const start = low.map(place);
    figure.react('happy');
    for (let t = 0; t < 4; t += 1 / 5) {
      pose(t);
      low.forEach((i, k) => expect(place(i).distanceTo(start[k]!)).toBeLessThan(0.002));
    }
  });
});
