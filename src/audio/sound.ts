import type { SimEvent } from '../physics/types';
import { bar, BEAT, BEATS, hertz, type Note } from './music';
import type { RecordId } from './records';
import * as samples from './samples';

type Effect = Exclude<keyof typeof samples, 'RATE'>;
type Named = Exclude<Effect, 'roll'>;

export interface Volumes {
  /** 0 to 1. */
  music: number;
  effects: number;
  musicMuted: boolean;
  effectsMuted: boolean;
}

/** All sound. Browsers allow it only after the first click or key, so it starts then. */
export class Sound {
  private ctx: AudioContext | undefined;
  private readonly buffers = new Map<Effect, AudioBuffer>();
  private effects!: GainNode;
  private music!: GainNode;
  private rolling!: GainNode;
  private volumes: Volumes = { music: 0, effects: 0, musicMuted: true, effectsMuted: true };
  private bars = 0;
  private nextBar = 0;

  constructor() {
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
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    this.effects.gain.setTargetAtTime(v.effectsMuted ? 0 : v.effects ** 1.5, now, 0.03);
    this.music.gain.setTargetAtTime(v.musicMuted ? 0 : 0.6 * v.music ** 1.5, now, 0.2);
  }

  play(name: Named, gain = 1, rate = 1): void {
    const buffer = this.buffers.get(name);
    if (!this.ctx || !buffer || gain < 0.004 || this.ctx.state !== 'running') return;
    const source = new AudioBufferSourceNode(this.ctx, { buffer, playbackRate: rate });
    source.connect(new GainNode(this.ctx, { gain: Math.min(1, gain) })).connect(this.effects);
    source.start();
  }

  /** What is heard when something happens on the table; louder when harder. */
  event(e: SimEvent): void {
    const vary = 0.95 + Math.random() * 0.1;
    if (e.type === 'ball') this.play('click', (e.speed / 4) ** 0.9, vary * (0.92 + 0.03 * e.speed));
    else if (e.type === 'cushion') this.play('cushion', (e.speed / 5) ** 1.1, vary);
    else if (e.type === 'pocket') this.play('pocket', 0.35 + e.speed / 6, vary);
    else if (e.type === 'slate') this.play('cushion', e.speed / 6, 1.5 * vary);
    else this.play('pocket', 0.8, 0.7);
  }

  /** The room itself: rain, murmur, glasses. On from the first click. */
  setRoom(where: 'hub' | 'table'): void {
    void where;
  }

  /** Puts on a record of the jukebox. */
  setRecord(id: RecordId): void {
    void id;
  }

  /** Speed of the fastest ball, in metres per second. */
  roll(speed: number): void {
    if (!this.ctx) return;
    const gain = Math.min(0.32, speed * 0.13);
    this.rolling.gain.setTargetAtTime(gain, this.ctx.currentTime, 0.05);
  }

  private start(): void {
    const ctx = (this.ctx = new AudioContext());
    const out = new DynamicsCompressorNode(ctx, { threshold: -14, ratio: 4 });
    out.connect(ctx.destination);
    this.effects = new GainNode(ctx, { gain: 0 });
    this.music = new GainNode(ctx, { gain: 0 });
    this.effects.connect(out);
    this.music.connect(out);
    const names = [
      'tick',
      'strike',
      'click',
      'miscue',
      'cushion',
      'pocket',
      'chalk',
      'roll',
      'applause',
    ];
    for (const name of names as Effect[]) {
      const data = samples[name]();
      const buffer = ctx.createBuffer(1, data.length, samples.RATE);
      buffer.copyToChannel(data, 0);
      this.buffers.set(name, buffer);
    }
    this.rolling = new GainNode(ctx, { gain: 0 });
    const loop = new AudioBufferSourceNode(ctx, { buffer: this.buffers.get('roll')!, loop: true });
    loop.connect(this.rolling).connect(this.effects);
    loop.start();
    this.setVolumes(this.volumes);
    window.setInterval(() => this.compose(), 400);
  }

  // --- music ----------------------------------------------------------------------------

  /** Writes the next bar shortly before it is needed. */
  private compose(): void {
    const ctx = this.ctx!;
    if (ctx.state !== 'running' || this.volumes.musicMuted || this.volumes.music === 0) return;
    if (this.nextBar < ctx.currentTime) this.nextBar = ctx.currentTime + 0.15;
    if (this.nextBar > ctx.currentTime + 1.2) return;
    for (const n of bar(this.bars++, Math.random)) this.note(n, this.nextBar + n.at * BEAT);
    this.nextBar += BEATS * BEAT;
  }

  private note(n: Note, at: number): void {
    const ctx = this.ctx!;
    const length = n.beats * BEAT;
    const envelope = new GainNode(ctx, { gain: 0 });
    const shape = (peak: number, attack: number, decay: number): void => {
      envelope.gain.setValueAtTime(0, at);
      envelope.gain.linearRampToValueAtTime(peak, at + attack);
      envelope.gain.setTargetAtTime(peak * 0.25, at + attack, decay);
      envelope.gain.setTargetAtTime(0, at + length, 0.12);
    };
    const end = at + length + 0.8;
    const tone = (type: OscillatorType, hz: number, gain: number): void => {
      const o = new OscillatorNode(ctx, { type, frequency: hz });
      o.connect(new GainNode(ctx, { gain })).connect(envelope);
      o.start(at);
      o.stop(end);
    };
    if (n.voice === 'brush') {
      const source = new AudioBufferSourceNode(ctx, {
        buffer: this.buffers.get('chalk')!,
        playbackRate: 1.6,
      });
      envelope.gain.setValueAtTime(n.gain * 0.16, at);
      envelope.gain.setTargetAtTime(0, at + 0.05, 0.05);
      source
        .connect(new BiquadFilterNode(ctx, { type: 'highpass', frequency: 2500 }))
        .connect(envelope);
      source.start(at);
      source.stop(at + 0.4);
    } else if (n.voice === 'bass') {
      shape(n.gain * 0.5, 0.015, 0.5);
      tone('sine', hertz(n.pitch), 1);
      tone('triangle', hertz(n.pitch), 0.25);
    } else {
      const lead = n.voice === 'lead';
      shape(n.gain * (lead ? 0.3 : 0.2), lead ? 0.02 : 0.008, lead ? 0.5 : 0.9);
      tone('sine', hertz(n.pitch), 1);
      tone('sine', hertz(n.pitch) * 2.003, lead ? 0.12 : 0.22);
      if (!lead) tone('sine', hertz(n.pitch) * 7, 0.03);
    }
    envelope.connect(this.music);
  }
}
