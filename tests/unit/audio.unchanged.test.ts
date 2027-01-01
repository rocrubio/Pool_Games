import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { Band } from '../../src/audio/band';
import { BAND_RATE } from '../../src/audio/instruments';
import { compose, perform } from '../../src/audio/music';
import { createRng } from '../../src/physics/dmath';

/**
 * The three jazz records as they were before the others joined them: every note of a
 * performance, and how loud each side of its first 24 seconds is, four seconds at a time.
 */
const BEFORE = [
  [
    'slow-train',
    '2fb788c621252b19',
    [
      0.037147, 0.055328, 0.053935, 0.068351, 0.05903, 0.068305, 0.094062, 0.085945, 0.089686,
      0.085698, 0.097738, 0.093433,
    ],
  ],
  [
    'brass-rail',
    'f0529bccb43a5283',
    [
      0.081153, 0.084349, 0.08518, 0.089228, 0.101149, 0.101763, 0.112581, 0.110604, 0.106897,
      0.105715, 0.102665, 0.100749,
    ],
  ],
  [
    'wet-streets',
    '446353135bbe3d9e',
    [
      0.043391, 0.056564, 0.057188, 0.06841, 0.069117, 0.08326, 0.09218, 0.071782, 0.106403,
      0.085254, 0.120397, 0.099576,
    ],
  ],
] as const;

describe('the jazz records', () => {
  it.each(BEFORE)('%s is played and sounds as before', (id, digest, levels) => {
    const rng = createRng(9);
    const { notes } = perform(id, compose(id, rng), rng);
    const score = notes
      .map((n) =>
        [
          n.voice,
          n.lead ?? '',
          n.pitch,
          n.time.toFixed(5),
          n.seconds.toFixed(5),
          n.gain.toFixed(5),
          n.scoop ?? 0,
        ].join(' '),
      )
      .join('\n');
    expect(createHash('sha256').update(score).digest('hex').slice(0, 16)).toBe(digest);

    const sides = new Band(id, 9).next(24);
    const heard: number[] = [];
    for (let from = 0; from < 24; from += 4) {
      for (const side of sides) {
        const part = side.subarray(from * BAND_RATE, (from + 4) * BAND_RATE);
        heard.push(Math.sqrt(part.reduce((s, v) => s + v * v, 0) / part.length));
      }
    }
    heard.forEach((v, i) => expect(v).toBeCloseTo(levels[i]!, 5));
  });
});
