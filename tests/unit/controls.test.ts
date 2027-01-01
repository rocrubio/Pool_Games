import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AimState } from '../../src/input/aim';
import { AIM_STEP, Controls, type ControlHandlers } from '../../src/input/controls';
import { HOLD, KeyAxis } from '../../src/input/heldKeys';

const axis = (fineFactor = 8) => {
  const out = { total: 0, moves: 0, rests: 0 };
  const a = new KeyAxis({
    keys: { KeyA: -1, ArrowLeft: -1, KeyD: 1, ArrowRight: 1 },
    step: 0.15,
    speed: () => 40,
    fineFactor: () => fineFactor,
    move: (d) => {
      out.total += d;
      out.moves++;
    },
    rest: () => out.rests++,
  });
  return { a, out };
};
/** Holds a key for `time` seconds with a picture every `frame` seconds. */
const hold = (time: number, frame: number, fine = false): number => {
  const { a, out } = axis();
  a.press('KeyD', fine, 10);
  for (let t = frame; t < time; t += frame) a.update(fine, 10 + t);
  a.release('KeyD', fine, 10 + time);
  return out.total;
};

describe('a key that is tapped or held', () => {
  it('moves one exact step at once', () => {
    const { a, out } = axis();
    a.press('KeyD', false, 1);
    expect(out.total).toBe(0.15);
    a.update(false, 1 + HOLD * 0.9);
    a.release('KeyD', false, 1 + HOLD * 0.95);
    a.update(false, 3);
    expect(out).toEqual({ total: 0.15, moves: 1, rests: 0 });
  });

  it('is finer with Shift by the factor of the settings', () => {
    expect(hold(0.1, 0.016, true)).toBeCloseTo(0.15 / 8, 9);
    expect(hold(2, 0.016) / hold(2, 0.016, true)).toBeCloseTo(8, 6);
  });

  it('covers the same distance at any frame rate', () => {
    for (const time of [0.3, 0.9, 2.5]) {
      const smooth = hold(time, 1 / 144);
      expect(hold(time, 1 / 60)).toBeCloseTo(smooth, 6);
      expect(hold(time, 1 / 7)).toBeCloseTo(smooth, 6);
    }
  });

  it('gets faster up to the limit', () => {
    const at = (t: number) => hold(t + 0.1, 0.01) - hold(t, 0.01);
    expect(at(0.2)).toBeLessThan(at(0.6));
    expect(at(0.6)).toBeLessThan(at(1));
    expect(at(2)).toBeCloseTo(4, 6);
    expect(at(5)).toBeCloseTo(4, 6);
  });

  it('takes back what a late picture added after the key went up', () => {
    const { a, out } = axis();
    a.press('KeyD', false, 1);
    a.update(false, 1.4);
    expect(out.total).toBeGreaterThan(0.15);
    a.release('KeyD', false, 1.1);
    expect(out.total).toBeCloseTo(0.15, 9);
    expect(out.rests).toBe(0);
  });

  it('stands still while both sides are held, and goes on with the one that is left', () => {
    const { a, out } = axis();
    a.press('KeyA', false, 1);
    a.press('ArrowRight', false, 1.05);
    a.update(false, 3);
    expect(out.total).toBe(-0.15);
    a.release('ArrowRight', false, 3);
    a.update(false, 3.1);
    expect(out.total).toBe(-0.15);
    a.update(false, 3.5);
    expect(out.total).toBeLessThan(-0.15);
  });

  it('does not go twice as fast with two keys for the same side', () => {
    const { a, out } = axis();
    a.press('KeyD', false, 1);
    a.press('ArrowRight', false, 1);
    expect(out.total).toBe(0.15);
  });

  it('never speeds up suddenly when Shift is let go', () => {
    const { a, out } = axis();
    a.press('KeyD', true, 0);
    for (let t = 0; t < 3; t += 0.02) a.update(true, t);
    const before = out.total;
    a.update(false, 3.02);
    a.update(false, 3.04);
    expect(out.total - before).toBeLessThan(0.15);
  });

  it('can reach any angle to 0.02 degrees with the two steps', () => {
    const fine = AIM_STEP / 8;
    for (const wanted of [0.07, 1.234, 33.333]) {
      const coarse = Math.round(wanted / AIM_STEP) * AIM_STEP;
      const left = Math.round((wanted - coarse) / fine) * fine;
      expect(Math.abs(coarse + left - wanted)).toBeLessThan(0.02);
    }
  });
});

describe('aiming with the keys', () => {
  /** Degrees turned by holding the key for `time` seconds. */
  const turned = (time: number, fine: boolean, aimSpeed = 65): number => {
    vi.stubGlobal('window', new EventTarget());
    let total = 0;
    let now = 0;
    const handlers = {
      enabled: () => true,
      lining: () => true,
      aimSpeed: () => aimSpeed,
      fineFactor: () => 8,
      aim: (d: number) => (total += d),
    } as unknown as ControlHandlers;
    const view = Object.assign(new EventTarget(), { setPointerCapture: () => undefined });
    const controls = new Controls(view as unknown as HTMLElement, handlers, () => now);
    const send = (type: string): void => {
      const e = new Event(type);
      for (const [k, value] of Object.entries({
        code: 'KeyD',
        shiftKey: fine,
        timeStamp: now * 1000,
      }))
        Object.defineProperty(e, k, { value });
      window.dispatchEvent(e);
    };
    send('keydown');
    while (now < time) {
      now += 0.01;
      controls.update();
    }
    vi.unstubAllGlobals();
    return total;
  };

  it('is much quicker in the first second than it was', () => {
    // At 45 degrees per second and the former ramp the first second gave about 8 degrees.
    expect(turned(1, false)).toBeGreaterThan(18);
    const late = turned(3, false) - turned(2, false);
    expect(late).toBeGreaterThan(63);
    expect(late).toBeLessThan(67);
  });

  it('is as fine with Shift as before', () => {
    expect(turned(4, true) - turned(3, true)).toBeCloseTo(45 / 8, 1);
    expect(turned(1, true)).toBeCloseTo(1.07, 1);
    // Somebody who set it slower still gets a finer Shift.
    expect(turned(4, true, 30) - turned(3, true, 30)).toBeCloseTo(30 / 8, 1);
  });
});

describe('the table controls', () => {
  let now = 0;
  let state = { enabled: true, lining: true };
  let calls: string[] = [];
  let view: EventTarget;
  let controls: Controls;
  const aim = new AimState();
  const say = (name: string) => (): void => void calls.push(name);

  const fire = (to: EventTarget, type: string, props: Record<string, unknown> = {}): Event => {
    const e = new Event(type, { cancelable: true });
    for (const [k, value] of Object.entries({ timeStamp: now * 1000, ...props }))
      Object.defineProperty(e, k, { value });
    to.dispatchEvent(e);
    return e;
  };
  const key = (code: string, props = {}): Event => fire(window, 'keydown', { code, ...props });
  const lift = (code: string): Event => fire(window, 'keyup', { code });
  const pass = (seconds: number): void => {
    for (let t = 0; t < seconds; t += 0.02) {
      now += 0.02;
      controls.update();
    }
  };
  const pointer = (type: string, clientX: number, clientY: number, button = 0): Event =>
    fire(view, type, { clientX, clientY, button, pointerId: 1 });
  const degrees = (): number => {
    const d = (aim.angle * 180) / Math.PI;
    return d > 180 ? d - 360 : d;
  };

  beforeEach(() => {
    now = 5;
    calls = [];
    state = { enabled: true, lining: true };
    Object.assign(aim, { angle: 0, power: 0 });
    vi.stubGlobal('window', new EventTarget());
    vi.stubGlobal('document', { activeElement: null });
    view = Object.assign(new EventTarget(), { setPointerCapture: () => undefined });
    const on: ControlHandlers = {
      aim: (d) => aim.turn(d),
      power: (p) => aim.addPower(p),
      powerRests: () => aim.roundPower(),
      elevation: say('elevation'),
      zoom: say('zoom'),
      tip: say('tip'),
      orbit: say('orbit'),
      shoot: say('shoot'),
      pick: say('pick'),
      grab: (x) => x < 100,
      drag: say('drag'),
      drop: say('drop'),
      hover: say('hover'),
      key: (code) => code === 'KeyF',
      enabled: () => state.enabled,
      lining: () => state.lining,
      aimSpeed: () => 45,
      fineFactor: () => 8,
    };
    controls = new Controls(view as HTMLElement, on, () => now);
  });
  afterEach(() => vi.unstubAllGlobals());

  it('turns with A, D and the arrows, and powers with W, S and the arrows', () => {
    for (const [code, turn] of [
      ['KeyD', -0.15],
      ['ArrowRight', -0.3],
      ['KeyA', -0.15],
      ['ArrowLeft', 0],
    ] as const) {
      key(code);
      lift(code);
      expect(degrees()).toBeCloseTo(turn, 9);
    }
    key('KeyW');
    lift('KeyW');
    key('ArrowUp');
    lift('ArrowUp');
    expect(aim.power).toBeCloseTo(0.02, 9);
    key('ArrowDown');
    lift('ArrowDown');
    expect(aim.power).toBeCloseTo(0.01, 9);
  });

  it('runs power smoothly and stops at a whole percent', () => {
    key('KeyW');
    pass(1.013);
    lift('KeyW');
    expect(aim.power).toBeGreaterThan(0.05);
    expect(aim.power * 100).toBeCloseTo(Math.round(aim.power * 100), 9);
  });

  it('lets go when the window loses the focus or a screen opens', () => {
    key('KeyD');
    fire(window, 'blur');
    const at = aim.angle;
    pass(1);
    expect(aim.angle).toBe(at);
    key('KeyD');
    state.enabled = false;
    controls.update();
    state.enabled = true;
    const then = aim.angle;
    pass(1);
    expect(aim.angle).toBe(then);
  });

  it('does nothing while no shot can be lined up, and starts gently afterwards', () => {
    key('KeyD');
    lift('KeyD');
    const at = aim.angle;
    state.lining = false;
    key('KeyD');
    pass(1);
    expect(aim.angle).toBe(at);
    state.lining = true;
    pass(1);
    expect(aim.angle).toBe(at);
  });

  it('shoots with Space only, never with a click', () => {
    pointer('pointerdown', 300, 300);
    pointer('pointerup', 300, 300);
    expect(calls).toEqual(['pick']);
    key('Space');
    key('Space', { repeat: true });
    expect(calls).toEqual(['pick', 'shoot']);
  });

  it('looks around with either button, moves a ball that is grabbed, and ignores plain moves', () => {
    pointer('pointermove', 200, 200);
    pointer('pointermove', 400, 250);
    expect(degrees()).toBe(0);
    expect(new Set(calls)).toEqual(new Set(['hover']));
    for (const button of [0, 2]) {
      calls = [];
      pointer('pointerdown', 300, 300, button);
      pointer('pointermove', 340, 300);
      pointer('pointerup', 340, 300, button);
      expect(calls).toEqual(['orbit']);
    }
    calls = [];
    pointer('pointerdown', 50, 300);
    pointer('pointermove', 80, 300);
    pointer('pointerup', 80, 300);
    expect(calls).toEqual(['drag', 'drop']);
  });

  it('leaves typing and browser shortcuts alone', () => {
    const typing = key('KeyD', { target: { matches: () => true } });
    const shortcut = key('KeyD', { ctrlKey: true });
    expect([typing.defaultPrevented, shortcut.defaultPrevented]).toEqual([false, false]);
    expect(aim.angle).toBe(0);
    expect(key('KeyF').defaultPrevented).toBe(true);
  });

  it('makes the wheel finer with Shift', () => {
    const wheel = (deltaY: number, props = {}) =>
      fire(window, 'wheel', { deltaY, deltaMode: 0, target: {}, ...props });
    wheel(-100);
    expect(aim.power).toBeCloseTo(0.04, 9);
    wheel(-100, { shiftKey: true });
    expect(aim.power).toBeCloseTo(0.045, 9);
  });
});
