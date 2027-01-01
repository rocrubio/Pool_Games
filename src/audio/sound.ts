import type { FoosEvent } from '../foosball/match';
import type { SimEvent } from '../physics/types';
import type { Ask, Tell } from './audio.worker';
import { Desk, type Where } from './desk';
import type { Samples } from './dsp';
import { OVERLAP } from './instruments';
import type { RecordId } from './records';
import { RATE, type Effect } from './samples';

export type Named = Exclude<Effect, 'roll'>;

export interface Volumes {
  /** 0 to 1. */
  music: number;
  effects: number;
  musicMuted: boolean;
  effectsMuted: boolean;
}

/** Seconds of music computed at a time, and how much is kept ready. */
const STRETCH = 3;
const READY = 7;

const seed = (): number => Math.floor(Math.random() * 2 ** 31);

/** All sound. Browsers allow it only after the first click or key, so it starts then. */
export class Sound {
  private ctx: AudioContext | undefined;
  private desk: Desk | undefined;
  private readonly worker: Worker;
  /** What the worker sent before there was anywhere to put it. */
  private early: Tell[] = [];
  private volumes: Volumes = { music: 0, effects: 0, musicMuted: true, effectsMuted: true };
  private where: Where = 'hub';
  private listener: [number, number, number] | undefined;

  private record: RecordId = 'slow-train';
  private turn = 0;
  private deck: GainNode | undefined;
  private playing: AudioBufferSourceNode[] = [];
  private nextAt = 0;
  private asked = false;

  constructor() {
    this.worker = new Worker(new URL('./audio.worker.ts', import.meta.url), { type: 'module' });
    this.worker.onmessage = ({ data }: MessageEvent<Tell>): void => {
      if (this.desk && !this.early.length) this.receive(data);
      else this.early.push(data);
    };
    this.ask({ type: 'effects', seed: seed() });
    this.ask({ type: 'room', seed: seed() });
    const start = (): void => {
      window.removeEventListener('pointerdown', start);
      window.removeEventListener('keydown', start);
      this.start();
    };
    window.addEventListener('pointerdown', start);
    window.addEventListener('keydown', start);
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) void this.ctx?.suspend();
      else void this.ctx?.resume();
    });
  }

  setVolumes(v: Volumes): void {
    this.volumes = v;
    if (!this.ctx || !this.desk) return;
    const now = this.ctx.currentTime;
    const { effects, music } = this.desk;
    effects.gain.setTargetAtTime(v.effectsMuted ? 0 : 1.35 * v.effects ** 1.5, now, 0.03);
    music.gain.setTargetAtTime(v.musicMuted ? 0 : 0.72 * v.music ** 1.5, now, 0.2);
    this.feed();
  }

  /** Plays a sound by name; `gain` 1 is its natural loudness. */
  play(name: Named, gain = 1, rate = 1): void {
    if (!this.running || !(gain > 0)) return;
    if (name === 'strike') this.desk!.strike(Math.min(1, gain));
    else this.desk!.hit(name, { gain: Math.min(1.2, gain), rate, force: Math.min(1, gain) });
  }

  /** The cue hits the ball: `power` 0 to 1, `offset` of the tip from the centre in ball radii. */
  strike(power: number, offset = 0): void {
    if (this.running) this.desk!.strike(power, offset);
  }

  /** One step of somebody on foot: `pace` in metres per second, left and right in turn. */
  step(pace: number): void {
    if (!this.running) return;
    this.foot = -this.foot;
    const vary = (a: number, b: number): number => a + (b - a) * Math.random();
    this.desk!.hit('step', {
      gain: vary(0.7, 1) * Math.min(1.25, 0.6 + 0.2 * pace),
      rate: vary(0.93, 1.07) * (this.foot > 0 ? 1.02 : 0.98),
      pan: 0.09 * this.foot,
    });
  }
  private foot = 1;

  /** What is heard when something happens on the table; louder and brighter when harder. */
  event(e: SimEvent): void {
    if (this.running) this.desk!.event(e);
  }

  /** What is heard when something happens at the foosball table. */
  foosball(e: FoosEvent): void {
    if (this.running) this.desk!.foosball(e);
  }

  /** A bar starting to run, at `speed` metres per second. */
  barSlide(speed: number): void {
    const k = Math.min(1, Math.abs(speed) / 1.5);
    if (this.running && k > 0.15) this.desk!.hit('rodSlide', { gain: k, rate: 0.8 + 0.4 * k });
  }

  /** Speed of the fastest ball in metres per second, and how many balls are moving. */
  roll(speed: number, count = 1): void {
    this.desk?.roll(speed, count);
  }

  /** Where the player stands, in table coordinates, and looks (radians, like a shot). */
  setListener(x: number, y: number, angle: number): void {
    this.listener = [x, y, angle];
    this.desk?.setListener(x, y, angle);
  }

  /** The room itself: rain, murmur, glasses. On from the first click. */
  setRoom(where: Where): void {
    if (where === this.where) return;
    this.where = where;
    this.desk?.setRoom(where);
  }

  /** Puts on a record of the jukebox. */
  setRecord(id: RecordId): void {
    if (id === this.record && this.turn) return;
    this.record = id;
    if (this.ctx) this.putOn();
  }

  private get running(): boolean {
    return this.ctx?.state === 'running';
  }

  private ask(message: Ask): void {
    this.worker.postMessage(message);
  }

  private start(): void {
    this.ctx = new AudioContext({ sampleRate: RATE });
    this.desk = new Desk(this.ctx, Math.random);
    this.desk.setRoom(this.where);
    if (this.listener) this.desk.setListener(...this.listener);
    this.unpack();
    this.setVolumes(this.volumes);
    this.putOn();
    window.setInterval(() => {
      if (!this.running) return;
      if (!this.volumes.effectsMuted) this.desk!.tend(this.ctx!.currentTime);
      this.feed();
    }, 300);
  }

  /** Puts the finished sounds on the desk a few at a time, so that the picture never waits. */
  private unpack(): void {
    const until = performance.now() + 4;
    while (this.early.length && performance.now() < until) this.receive(this.early.shift()!);
    if (this.early.length) window.setTimeout(() => this.unpack(), 0);
  }

  private receive(m: Tell): void {
    const desk = this.desk!;
    if (m.type === 'effect') desk.load(m.name, m.layer, m.takes);
    else if (m.type === 'bed') desk.loadBed(m.name, m.rate, m.data);
    else if (m.turn === this.turn) this.spin(m.left, m.right);
  }

  // --- the jukebox ----------------------------------------------------------------------------

  /** Fades the old record out and asks for the new one. */
  private putOn(): void {
    const ctx = this.ctx!;
    const now = ctx.currentTime;
    this.deck?.gain.setTargetAtTime(0, now, 0.15);
    this.playing.forEach((s) => s.stop(now + 0.9));
    this.playing = [];
    this.deck = this.desk!.deck();
    this.deck.gain.setTargetAtTime(1, now, 0.12);
    this.nextAt = 0;
    this.asked = false;
    this.ask({ type: 'record', id: this.record, seed: seed(), turn: ++this.turn });
    this.feed();
  }

  /** Keeps a few seconds of music ready. */
  private feed(): void {
    const ctx = this.ctx!;
    const { musicMuted, music } = this.volumes;
    if (this.asked || !this.turn || musicMuted || music === 0) return;
    if (this.nextAt > ctx.currentTime + READY) return;
    this.asked = true;
    // A short first stretch, so that a new record is heard at once.
    this.ask({ type: 'more', seconds: this.nextAt ? STRETCH : 1, turn: this.turn });
  }

  private spin(left: Samples, right: Samples): void {
    const now = this.ctx!.currentTime;
    this.asked = false;
    const at = Math.max(this.nextAt, now + 0.04);
    const source = this.desk!.stretch(this.deck!, left, right, at);
    source.onended = () => (this.playing = this.playing.filter((s) => s !== source));
    this.playing.push(source);
    this.nextAt = at + source.buffer!.duration - OVERLAP;
    this.feed();
  }
}
