import { describe, expect, it } from 'vitest';
import { listening } from '../../src/net/peer';

describe('a silent link', () => {
  it('is given up after 12 seconds of silence', () => {
    let t = 0;
    const line = listening(() => t);
    const checks: boolean[] = [];
    for (t = 2500; t <= 15_000; t += 2500) checks.push(line.tooLong());
    expect(checks).toEqual([false, false, false, false, true, true]);
  });

  it('is kept when it was our own page that stalled', () => {
    let t = 0;
    const line = listening(() => t);
    t = 2500;
    line.tooLong();
    t = 30_000;
    expect(line.tooLong()).toBe(false);
    for (t = 32_500; t <= 40_000; t += 2500) expect(line.tooLong()).toBe(false);
    t = 42_600;
    expect(line.tooLong()).toBe(true);
    line.heard();
    t = 45_100;
    expect(line.tooLong()).toBe(false);
  });
});
