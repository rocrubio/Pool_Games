import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  dropGame,
  keptGame,
  leaveGame,
  parseKept,
  takeKept,
  type KeptGame,
} from '../../src/game/keptGames';
import { MatchCore, type Snapshot } from '../../src/game/matchCore';
import { localMatch } from '../../src/game/matchSession';
import { activeSeat } from '../../src/rules/match';
import { DEFAULT_SETUP, toConfig, type SetupChoice } from '../../src/ui/matchSetup';

const box = new Map<string, string>();
beforeEach(() => {
  box.clear();
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => box.get(k) ?? null,
    setItem: (k: string, v: string) => void box.set(k, v),
  });
});

/** A game with a few soft shots behind it. */
function begun(setup: SetupChoice, shots = 3): Snapshot {
  const core = MatchCore.start(toConfig(setup), 7);
  for (let i = 0; i < shots; i++) {
    const { match } = core;
    const seat = activeSeat(match);
    if (match.frame.phase === 'choice') {
      core.act(seat, { k: 'choose', id: match.frame.choice!.options[0]! }, i);
      continue;
    }
    const { x, y } = match.balls.find((b) => b.id === 0)!;
    const shot = { angle: 0, power: i ? 0.1 : 0.9, side: 0, top: 0, elevation: 0 };
    core.shoot(seat, { shot, call: i ? { safety: true } : {}, cue: { x, y } }, i);
  }
  // Storage has no -0.
  return JSON.parse(JSON.stringify(core.snapshot)) as Snapshot;
}
const setup = (over: Partial<SetupChoice> = {}): SetupChoice => ({ ...DEFAULT_SETUP, ...over });
const game = (id: string, s = setup(), shots = 3): KeptGame => ({
  id,
  setup: s,
  snap: begun(s, shots),
  when: 1000,
});

describe('games kept on this computer', () => {
  it('keeps one per kind of game and says who plays and how it stands', () => {
    leaveGame(game('a'));
    leaveGame(game('b', setup({ game: 'snooker', bestOf: 3 })));
    expect(keptGame('8-ball')).toEqual({ names: ['You', 'Noor'], score: [0, 0], when: 1000 });
    expect(keptGame('snooker')).toMatchObject({ score: [0, 0], points: [4, 0] });
    expect(keptGame('9-ball')).toBeUndefined();
    leaveGame(game('c', setup({ doubles: true })));
    expect(keptGame('8-ball')!.names).toEqual(['You & Gus', 'Noor & Baptiste']);
    dropGame('8-ball');
    expect(keptGame('8-ball')).toBeUndefined();
    expect(keptGame('snooker')).toBeDefined();
  });

  it('goes on exactly where it was left', () => {
    const k = game('a', setup({ game: '9-ball' }));
    leaveGame(k);
    const kept = takeKept('9-ball')!;
    expect(kept.snap).toEqual(k.snap);
    const { session, snapshot, stop } = localMatch(
      kept.snap,
      ['You', 'Noor'],
      [undefined, 'medium'],
      () => 1,
      { play: () => undefined, snap: () => undefined, aim: () => undefined },
      () => new Promise(() => undefined),
    );
    expect(session.state).toEqual(k.snap.match);
    expect(snapshot()).toEqual(k.snap);
    session.link.act({ k: 'chalk' });
    expect(snapshot().match).toEqual(k.snap.match);
    stop();
  });

  it('forgets a finished game, but only if it is that one', () => {
    leaveGame(game('a'));
    const end = (id: string): KeptGame => {
      const k = game(id);
      return { ...k, snap: { ...k.snap, match: { ...k.snap.match, winner: 0 } } };
    };
    leaveGame(end('other'));
    expect(keptGame('8-ball')).toBeDefined();
    leaveGame(end('a'));
    expect(keptGame('8-ball')).toBeUndefined();
  });

  it('an untouched rack does not replace a real game, and a question is not kept', () => {
    leaveGame(game('a'));
    leaveGame(game('b', setup(), 0));
    expect(takeKept('8-ball')!.id).toBe('a');
    const k = game('c');
    leaveGame({ ...k, snap: { ...k.snap, vote: { what: 'rerack', team: 0, waiting: [1] } } });
    expect(takeKept('8-ball')).toMatchObject({ id: 'c' });
    expect(takeKept('8-ball')!.snap.vote).toBeUndefined();
  });

  it('silently leaves out what was played with several people at one screen', () => {
    const old = (k: KeptGame, over: object): string =>
      JSON.stringify({ '8-ball': { ...k, setup: { ...k.setup, ...over } } });
    const two = game('a');
    expect(parseKept(old(two, { same: false, names: ['Ann', 'Bo'] }))['8-ball']).toBeDefined();
    expect(parseKept(old(two, { same: true }))).toEqual({});
    const four = game('b', setup({ doubles: true }));
    expect(parseKept(old(four, { bots: [null, 'medium', null, 'strong'] }))).toEqual({});
    expect(parseKept(old(four, {}))['8-ball']).toBeDefined();
  });

  it('survives anything in storage', () => {
    const k = game('a');
    const spoil = (f: (g: KeptGame) => void): string => {
      const copy = structuredClone(k);
      f(copy);
      return JSON.stringify({ '8-ball': copy });
    };
    expect(parseKept(spoil(() => undefined))['8-ball']).toBeDefined();
    for (const text of [
      null,
      '',
      'nonsense',
      '7',
      '[null]',
      '{"8-ball":null}',
      spoil((g) => (g.snap.match.balls = [])),
      spoil((g) => (g.snap.match.balls[3]!.x = null as unknown as number)),
      spoil((g) => (g.snap.match.config.teams = [[0], [0]])),
      spoil((g) => (g.snap.match.frame.team = 5)),
      spoil((g) => (g.snap.match.frame.phase = 'later' as 'play')),
      spoil((g) => (g.snap.tips = [1, 7])),
      spoil((g) => (g.setup.doubles = true)),
      spoil((g) => (g.setup.game = 'snooker')),
      spoil((g) => (g.when = NaN)),
    ]) {
      expect(parseKept(text), String(text).slice(0, 80)).toEqual({});
    }
  });
});
