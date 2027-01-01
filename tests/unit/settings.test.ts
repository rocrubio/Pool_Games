import { describe, expect, it } from 'vitest';
import { DEFAULT_CUE } from '../../src/game/cueDesign';
import { CLOTHS, clothFor, DEFAULTS, parseSettings } from '../../src/game/settings';
import {
  botsIn,
  DEFAULT_SETUP,
  parseSetup,
  seatBot,
  toConfig,
  withGame,
} from '../../src/ui/matchSetup';

describe('settings', () => {
  it('turns an old cue into a design and rejects silly values', () => {
    const s = parseSettings('{"cue":"ebony","music":7,"effectsMuted":"yes","record":"nope"}');
    expect(s).toEqual({ ...DEFAULTS, cue: s.cue });
    expect(s.cue.butt).toBe('ebony');
    expect(parseSettings('{"music":0,"ballLabels":true,"cloth":"green"}')).toMatchObject({
      music: 0,
      ballLabels: true,
      cloth: 'green',
    });
  });

  it('keeps the valid parts of a cue', () => {
    const cue = { ...DEFAULT_CUE, butt: 'plum', inlay: 'checks' };
    expect(parseSettings(JSON.stringify({ cue })).cue).toEqual(cue);
    expect(parseSettings(JSON.stringify({ cue: { ...cue, wrap: '__proto__' } })).cue).toEqual({
      ...cue,
      wrap: DEFAULT_CUE.wrap,
    });
  });

  it.each(['', '{', 'null', '[]', '7', '{"cue":[],"cloth":"toString"}', '{"cue":"constructor"}'])(
    'ignores corrupt data: %s',
    (text) => expect(parseSettings(text)).toEqual(DEFAULTS),
  );

  it('takes over the aim of older versions', () => {
    expect(parseSettings('{"sensitivity":0.12,"fineFactor":8}')).toEqual(DEFAULTS);
    expect(parseSettings('{"sensitivity":0.24}').aimSpeed).toBe(90);
    expect(parseSettings('{"sensitivity":0.03}').aimSpeed).toBe(15);
    expect(parseSettings('{"fineFactor":2}').fineFactor).toBe(4);
    expect(parseSettings('{"sensitivity":0.4,"aimSpeed":30}').aimSpeed).toBe(30);
    expect(parseSettings('{"aimSpeed":1e9,"fineFactor":"x"}')).toEqual(DEFAULTS);
  });

  it('gives the former default aim speed the new one, once', () => {
    expect(parseSettings('{"aimSpeed":45}').aimSpeed).toBe(65);
    expect(parseSettings('{"aimSpeed":45,"aimScale":2}').aimSpeed).toBe(45);
    expect(parseSettings('{"aimSpeed":50}').aimSpeed).toBe(50);
    expect(parseSettings(JSON.stringify(parseSettings('{"aimSpeed":45}'))).aimSpeed).toBe(65);
  });

  it('gives every game its own cloth unless one is chosen', () => {
    expect(clothFor('house', 'snooker')).not.toBe(clothFor('house', '8-ball'));
    expect(clothFor('blue', 'snooker')).toBe(CLOTHS.blue);
  });
});

describe('the last game chosen', () => {
  it.each(['', '{', 'null', '[]', '{"game":"darts","bestOf":2,"names":7,"bots":{}}'])(
    'ignores corrupt data: %s',
    (text) => expect(parseSetup(text)).toEqual(DEFAULT_SETUP),
  );

  it('survives saving', () => {
    const c = { ...seatBot(DEFAULT_SETUP, 1, 'hard'), game: 'snooker', bestOf: 5 } as const;
    expect(parseSetup(JSON.stringify(c))).toEqual(c);
  });

  it('swaps two regulars instead of seating one twice', () => {
    const c = { ...DEFAULT_SETUP, doubles: true };
    const [, a, b] = botsIn(c);
    const swapped = botsIn(seatBot(c, 1, b!));
    expect(swapped.slice(1, 3)).toEqual([b, a]);
  });

  it('has somebody from the club on every other seat, whatever an old choice said', () => {
    const c = parseSetup('{"game":"cutthroat","same":true,"names":["A","B"],"bots":[null,null]}');
    expect(botsIn(c)).toEqual([undefined, 'medium', 'fair']);
    expect(c).not.toHaveProperty('same');
  });

  it('remembers which game the purple table had', () => {
    const c = withGame(DEFAULT_SETUP, 'cutthroat');
    expect(parseSetup(JSON.stringify(withGame(c, 'snooker'))).purple).toBe('cutthroat');
    expect(withGame(c, '9-ball').purple).toBe('9-ball');
  });

  it('makes teams for two, three and four', () => {
    expect(toConfig(DEFAULT_SETUP).teams).toEqual([[0], [1]]);
    expect(toConfig({ ...DEFAULT_SETUP, doubles: true }).teams).toEqual([
      [0, 2],
      [1, 3],
    ]);
    expect(toConfig({ ...DEFAULT_SETUP, game: 'cutthroat' }).teams).toHaveLength(3);
  });
});
