/* The keys of darts and foosball, without a browser: only as much of one as they touch. */
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { DartsCore } from '../../src/darts/match';
import { FoosballMatch } from '../../src/foosball/match';
import { packSim } from '../../src/foosball/pack';
import { DartsGame } from '../../src/game/side/darts';
import { FoosballGame } from '../../src/game/side/foosball';
import type { SideLink, SidePort } from '../../src/game/side/types';
import { toBase64 } from '../../src/net/foosMatch';
import type { SideMessage } from '../../src/net/protocol';

vi.mock('../../src/ui/foosHud', () => ({ FoosHud: vi.fn(function hud() {}) }));
vi.mock('../../src/ui/dartsHud', () => ({ DartsHud: vi.fn(function hud() {}) }));

const win = new EventTarget();
const view = new EventTarget();

beforeAll(() => {
  vi.stubGlobal('window', win);
  vi.stubGlobal('document', { querySelector: () => view });
});
afterAll(() => vi.unstubAllGlobals());

const field = { matches: () => true };
const fire = (type: string, props: object, target: object = {}): void => {
  const e = new Event(type);
  for (const [k, value] of Object.entries({ ...props, target })) {
    Object.defineProperty(e, k, { value });
  }
  win.dispatchEvent(e);
};
const key = (type: string, code: string, target?: object): void =>
  fire(type, { code, key: code, repeat: false, ctrlKey: false, metaKey: false }, target);

function port(thrown: number[] = []): SidePort {
  const darts = { clear: () => undefined, throw: () => thrown.push(1) };
  return {
    view: { darts, steer: () => undefined, sideMoved: false },
    sound: { play: () => undefined, foosball: () => undefined },
    active: () => true,
    hints: () => true,
  } as unknown as SidePort;
}

function link(sent: SideMessage[]): SideLink {
  return { online: true, foos: undefined, rtt: () => 0, send: (m) => void sent.push(m) };
}

const who = { names: ['A', 'B'], mine: 0, levels: [], looks: [], away: false, agreed: false };
const keys = (sent: SideMessage[]): string[] =>
  sent.flatMap((m) =>
    m.t === 'fin' ? [`${m.input.role} ${m.input.key} ${m.input.down ? 'down' : 'up'}`] : [],
  );

describe('foosball keys', () => {
  it('leaves what is typed alone, and lets go when a field gets the focus', () => {
    const sent: SideMessage[] = [];
    const game = new FoosballGame(link(sent), port());
    game.seat(who);
    key('keydown', 'KeyQ', field);
    expect(sent).toEqual([]);
    key('keydown', 'KeyQ');
    fire('focusin', {}, field);
    expect(keys(sent)).toEqual(['0 up down', '0 up up']);
  });

  it('stops play on Esc in practice too', () => {
    const sent: SideMessage[] = [];
    const game = new FoosballGame(link(sent), port());
    game.seat({ ...who, names: ['A'] });
    const match = FoosballMatch.start({ mode: 'practice', goals: 5, games: 1, computer: [] }, 1);
    const { sim, ...state } = match.state;
    game.receive({ t: 'fsnap', state, sim: toBase64(packSim(sim)), ack: [0] });
    game.paused(true);
    expect(sent.at(-1)).toEqual({ t: 'fpause', yes: true });
  });

  it('after a swap presses again only what is still ours, and after a pause what is held', () => {
    const sent: SideMessage[] = [];
    const game = new FoosballGame(link(sent), port());
    game.seat({ ...who, names: ['A', 'B', 'C', 'D'] });
    const match = FoosballMatch.start({ mode: '2v2', goals: 5, games: 1, computer: [] }, 1);
    const picture = (): void => {
      const { sim, ...state } = structuredClone(match.state);
      game.receive({ t: 'fsnap', state, sim: toBase64(packSim(sim)), ack: [0, 0, 0, 0] });
    };
    picture();
    key('keydown', 'KeyQ');
    match.pause(1);
    picture();
    sent.length = 0;
    match.state.pausedBy = -1;
    picture();
    expect(keys(sent)).toEqual(['0 up down']);
    sent.length = 0;
    match.state.seats[0]!.half = 'attack';
    picture();
    expect(keys(sent)).toEqual([]);
  });
});

describe('skipping a visit at darts', () => {
  it('does not take the dart in the air for the end of the visit', () => {
    const core = DartsCore.start({ game: '501', doubleOut: true, bestOf: 1, teams: [[0], [1]] }, 1);
    const seat = core.state.starter;
    const start = core.state;
    const release = { aim: { x: 0, y: 0 }, error: { x: 0, y: 0 } };
    const throws = [0, 1, 2].map(() => core.throwDart(seat, release)!);
    let cleared = 0;
    const p = port();
    p.view.darts.clear = () => void cleared++;
    p.view.darts.update = () => ({ sounds: [], moving: false });
    p.view.darts.setAim = () => undefined;
    const game = new DartsGame(link([]), p);
    game.seat({ ...who, mine: 1 - seat });
    game.receive({ t: 'dsnap', state: start });
    game.receive({ t: 'darts', throws });
    // The first dart leaves the hand; Space while it is still on its way.
    (game as unknown as { next(now: number): void }).next(10);
    cleared = 0;
    key('keydown', 'Space');
    expect(cleared).toBe(0);
  });
});

describe('the wheel at a table', () => {
  it('does not come closer while the chat or a list is scrolled', () => {
    let steered = 0;
    const p = port();
    p.view.steer = () => void steered++;
    const game = new FoosballGame(link([]), p);
    fire('wheel', { deltaY: 1 }, { closest: () => ({}) });
    expect(steered).toBe(0);
    fire('wheel', { deltaY: 1 }, { closest: () => null });
    expect(steered).toBeGreaterThan(0);
    expect(game.kind).toBe('foosball');
  });
});
