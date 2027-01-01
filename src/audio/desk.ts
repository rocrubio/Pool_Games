import type { FoosEvent } from '../foosball/match';
import type { SimEvent } from '../physics/types';
import { impulse, type Bed } from './ambience';
import { between, pick, type Rng, type Samples } from './dsp';
import { BAND_RATE, OVERLAP } from './instruments';
import { EFFECTS, RATE, type Effect } from './samples';

/**
 * The mixing desk: places every sound in the room. It works on any audio context, so a whole
 * scene can also be rendered to a file.
 */

export interface Hit {
  gain?: number;
  rate?: number;
  /** 0 soft to 1 hard: picks the timbre. */
  force?: number;
  /** When, on the clock of the context; now if left out. */
  at?: number;
  /** Table position. Without one the sound comes from the player. */
  x?: number;
  y?: number;
  pan?: number;
  /** Share that goes to the room. */
  room?: number;
  /** Hz above which the sound is cut. */
  cut?: number;
}

/** Loudness of each sound at gain 1, and how much of the room answers. */
const LEVELS: Record<Effect, readonly [number, number]> = {
  click: [1, 0.3],
  strike: [0.6, 0.16],
  cushion: [0.72, 0.24],
  pocket: [0.62, 0.3],
  roll: [1, 0],
  crack: [0.95, 0.4],
  whump: [0.6, 0.3],
  tick: [0.2, 0.06],
  select: [0.17, 0.14],
  back: [0.17, 0.12],
  card: [0.13, 0.12],
  whoosh: [0.13, 0.1],
  place: [0.26, 0.2],
  step: [0.11, 0.22],
  chalk: [0.24, 0.12],
  miscue: [0.5, 0.24],
  slate: [0.8, 0.28],
  floor: [0.75, 0.45],
  applause: [0.26, 0.5],
  cheer: [0.24, 0.55],
  aww: [0.09, 0.6],
  clink: [0.09, 0.8],
  bottle: [0.13, 0.7],
  creak: [0.05, 0.7],
  car: [0.035, 0.15],
  woodWall: [0.6, 0.2],
  figure: [0.72, 0.18],
  rodSlide: [0.07, 0.08],
  rodStop: [0.5, 0.2],
  rodSwing: [0.16, 0.1],
  goalDrop: [0.85, 0.26],
  ballIn: [0.45, 0.22],
  bead: [0.3, 0.2],
  dartBoard: [0.65, 0.24],
  dartWire: [0.38, 0.24],
  dartFall: [0.34, 0.35],
  dartPull: [0.26, 0.2],
};

/** How loud each part of the room is, in the hub and at a table. */
const BED_LEVELS: Record<Bed, readonly [number, number, number]> = {
  rainLeft: [0.23, 0.115, -0.75],
  rainRight: [0.23, 0.115, 0.75],
  talkNear: [0.032, 0.015, -0.4],
  talkFar: [0.036, 0.017, 0.5],
  hum: [0.005, 0.0035, 0.65],
};

const MAX_VOICES = 24;
/** Two clicks closer than this are heard as one. */
const MERGE = 0.0015;
/** Events arrive once per picture; this delay lets them keep their exact distances. */
const AHEAD = 0.014;

interface Voice {
  source: AudioBufferSourceNode;
  level: GainNode;
  gain: number;
  at: number;
  end: number;
  name: Effect;
}

export type Where = 'hub' | 'table';

export class Desk {
  readonly effects: GainNode;
  readonly music: GainNode;
  private readonly bus: GainNode;
  private readonly room: GainNode;
  private readonly bed: GainNode;
  private readonly jukebox: BiquadFilterNode;
  private readonly rolling: GainNode;
  private readonly rollTone: BiquadFilterNode;
  private readonly sounds = new Map<string, AudioBuffer[]>();
  private readonly beds = new Map<Bed, GainNode>();
  private readonly lastTake = new Map<string, number>();
  private voices: Voice[] = [];
  private listener = { x: 0, y: 0, angle: 0, known: false };
  private where: Where = 'hub';
  /** Where the clock of the current shot started, on the clock of the context. */
  private shotStart = -Infinity;
  /** Contacts in the last few milliseconds of the shot: a rack coming apart has many. */
  private burst = { from: -Infinity, count: 0, top: 0 };
  private readonly due = { glass: 6, table: 4, creak: 15, car: 25 };

  constructor(
    private readonly ctx: BaseAudioContext,
    private readonly rng: Rng,
  ) {
    const limit = new Float32Array(2049);
    for (let i = 0; i < limit.length; i++) {
      const x = (i / 1024 - 1) * 2;
      const over = Math.abs(x) - 0.75;
      limit[i] = over <= 0 ? x : Math.sign(x) * (0.75 + 0.23 * Math.tanh(over / 0.23));
    }
    const master = new GainNode(ctx, { gain: 0.5 });
    const ceiling = new WaveShaperNode(ctx, { curve: limit });
    master.connect(ceiling).connect(ctx.destination);
    this.effects = new GainNode(ctx, { gain: 0 });
    this.music = new GainNode(ctx, { gain: 0 });
    this.effects.connect(master);
    this.jukebox = new BiquadFilterNode(ctx, { type: 'lowpass', frequency: 7000, Q: 0 });
    this.music.connect(this.jukebox).connect(master);

    this.bus = new GainNode(ctx);
    const squeeze = new DynamicsCompressorNode(ctx, {
      threshold: -4,
      knee: 4,
      ratio: 4,
      attack: 0.001,
      release: 0.06,
    });
    // The compressor raises everything by itself; this takes that back.
    const trim = new GainNode(ctx, { gain: 0.95 });
    this.bus.connect(squeeze).connect(trim).connect(this.effects);

    const [left, right] = impulse(ctx.sampleRate, rng);
    const answer = ctx.createBuffer(2, left.length, ctx.sampleRate);
    answer.copyToChannel(left, 0);
    answer.copyToChannel(right, 1);
    this.room = new GainNode(ctx);
    this.room
      .connect(new ConvolverNode(ctx, { buffer: answer, disableNormalization: true }))
      .connect(this.effects);

    this.bed = new GainNode(ctx, { gain: 0 });
    this.bed.connect(this.effects);
    this.rolling = new GainNode(ctx, { gain: 0 });
    this.rollTone = new BiquadFilterNode(ctx, { type: 'lowpass', frequency: 200, Q: 0 });
    this.rollTone.connect(this.rolling).connect(this.effects);
  }

  // --- filling the shelves ------------------------------------------------------------------

  private buffer(rate: number, ...sides: Samples[]): AudioBuffer {
    const b = this.ctx.createBuffer(sides.length, sides[0]!.length, rate);
    sides.forEach((s, i) => b.copyToChannel(s, i));
    return b;
  }

  load(name: Effect, layer: number, takes: readonly Samples[]): void {
    const buffers = takes.map((s) => this.buffer(RATE, s));
    this.sounds.set(`${name}${layer}`, buffers);
    if (name !== 'roll') return;
    const loop = new AudioBufferSourceNode(this.ctx, { buffer: buffers[0]!, loop: true });
    loop.connect(this.rollTone);
    loop.start();
  }

  loadBed(name: Bed, rate: number, data: Samples): void {
    const { ctx } = this;
    const [hub, table, pan] = BED_LEVELS[name];
    const buffer = this.buffer(rate, data);
    const loop = new AudioBufferSourceNode(ctx, { buffer, loop: true });
    const level = new GainNode(ctx, { gain: this.where === 'hub' ? hub : table });
    loop.connect(level);
    level.connect(new StereoPannerNode(ctx, { pan })).connect(this.bed);
    if (name.startsWith('talk')) level.connect(new GainNode(ctx, { gain: 0.7 })).connect(this.room);
    // Each performance of the room starts somewhere else.
    loop.start(0, this.rng() * buffer.duration);
    this.beds.set(name, level);
    this.bed.gain.setTargetAtTime(1, ctx.currentTime, 0.8);
  }

  // --- single sounds --------------------------------------------------------------------------

  setListener(x: number, y: number, angle: number): void {
    this.listener = { x, y, angle, known: true };
  }

  /** Pan and loudness of a spot on the table, heard from where the player stands. */
  private spot(x: number, y: number): { pan: number; near: number } {
    const l = this.listener;
    if (!l.known) return { pan: Math.max(-0.6, Math.min(0.6, x * 0.35)), near: 1 };
    const dx = x - l.x;
    const dy = y - l.y;
    const flat = Math.hypot(dx, dy);
    const side = flat < 1e-6 ? 0 : -Math.sin(Math.atan2(dy, dx) - l.angle);
    // Ears are above the table, so nothing is ever entirely to one side.
    const pan = 0.75 * side * (flat / (flat + 0.6));
    return { pan, near: Math.min(1.2, 2.1 / (1.1 + Math.hypot(flat, 0.7))) };
  }

  private choose(name: Effect, force: number): AudioBuffer | undefined {
    const { layers } = EFFECTS[name];
    // Near the border between two timbres either may sound, so no step is heard.
    const layer = Math.round(
      force * (layers - 1) + (layers > 1 ? between(this.rng, -0.2, 0.2) : 0),
    );
    const key = `${name}${Math.max(0, Math.min(layers - 1, layer))}`;
    const list = this.sounds.get(key);
    if (!list) return undefined;
    let take = Math.floor(this.rng() * list.length);
    if (list.length > 1 && take === this.lastTake.get(key)) take = (take + 1) % list.length;
    this.lastTake.set(key, take);
    return list[take];
  }

  hit(name: Effect, h: Hit = {}): void {
    const { ctx } = this;
    const [base, share] = LEVELS[name];
    const at = Math.max(ctx.currentTime, h.at ?? 0);
    const place = h.x === undefined ? { pan: h.pan ?? 0, near: 1 } : this.spot(h.x, h.y ?? 0);
    const gain = Math.min(1.25, (h.gain ?? 1) * base * place.near);
    if (gain < 0.0012) return;
    this.voices = this.voices.filter((v) => v.end > ctx.currentTime);
    const twin = this.voices.find((v) => v.name === name && Math.abs(v.at - at) < MERGE);
    if (twin && name === 'click') {
      twin.gain = Math.min(1.25, Math.hypot(twin.gain, gain));
      twin.level.gain.setValueAtTime(twin.gain, ctx.currentTime);
      return;
    }
    if (this.voices.length >= MAX_VOICES && !this.steal(gain)) return;
    const buffer = this.choose(name, h.force ?? 0.5);
    if (!buffer) return;
    const rate = h.rate ?? 1;
    const source = new AudioBufferSourceNode(ctx, { buffer, playbackRate: rate });
    const level = new GainNode(ctx, { gain });
    if (h.cut && h.cut < 16_000) {
      source
        .connect(new BiquadFilterNode(ctx, { type: 'lowpass', frequency: h.cut, Q: 0 }))
        .connect(level);
    } else source.connect(level);
    level.connect(new StereoPannerNode(ctx, { pan: place.pan })).connect(this.bus);
    level.connect(new GainNode(ctx, { gain: h.room ?? share })).connect(this.room);
    source.start(at);
    this.voices.push({ source, level, gain, at, end: at + buffer.duration / rate, name });
  }

  /** Gives up the quietest voice if the new one matters more. */
  private steal(gain: number): boolean {
    const age = (v: Voice): number => v.gain / (1 + 8 * Math.max(0, this.ctx.currentTime - v.at));
    const least = this.voices.reduce((a, b) => (age(a) < age(b) ? a : b));
    if (age(least) > gain) return false;
    const now = this.ctx.currentTime;
    least.level.gain.setTargetAtTime(0, now, 0.004);
    least.source.stop(now + 0.03);
    this.voices.splice(this.voices.indexOf(least), 1);
    return true;
  }

  // --- the table --------------------------------------------------------------------------------

  /** Keeps the distances between events of a shot, though they arrive in bunches. */
  private when(t: number): number {
    const now = this.ctx.currentTime;
    const at = this.shotStart + t;
    if (at >= now - 0.004 && at < now + 0.06) return at;
    this.shotStart = now + AHEAD - t;
    return now + AHEAD;
  }

  event(e: SimEvent): void {
    const { rng } = this;
    const { x, y, speed } = e;
    const at = this.when(e.t);
    const rate = between(rng, 0.96, 1.04);
    if (e.type === 'ball') {
      const force = Math.min(1, Math.max(0, Math.log(speed / 0.35) / Math.log(5 / 0.35)));
      const gain = Math.min(1.1, 0.75 * (speed / 5) ** 1.15);
      this.hit('click', {
        gain,
        force,
        x,
        y,
        at,
        rate: rate + 0.03 * force,
        cut: 2600 + 5200 * speed,
      });
      this.rack(e, at);
    } else if (e.type === 'cushion') {
      const gain = Math.min(1, 0.85 * (speed / 5) ** 1.2);
      this.hit('cushion', { gain, force: Math.min(1, speed / 4.5), x, y, at, rate });
    } else if (e.type === 'pocket') {
      const force = Math.min(1, speed / 3.5);
      this.hit('pocket', { gain: 0.42 + 0.5 * force, force, x, y, at, rate });
    } else if (e.type === 'slate') {
      this.hit('slate', { gain: Math.min(1, 0.9 * (speed / 2.5) ** 1.2), x, y, at, rate });
    } else this.hit('floor', { gain: 0.9, x, y, at, rate });
  }

  /** What happens at the foosball table. The strength of a contact is its speed in m/s. */
  foosball(e: FoosEvent): void {
    const at = this.ctx.currentTime + AHEAD;
    const rate = between(this.rng, 0.96, 1.04);
    const speed = Math.abs(e.strength);
    const force = Math.min(1, speed / 7);
    const gain = Math.min(1.1, 0.12 + (speed / 7) ** 0.9);
    if (e.type === 'kick' || e.type === 'foot') {
      if (speed > 0.08) this.hit('figure', { gain, force, at, rate, cut: 2500 + 2200 * speed });
    } else if (e.type === 'wall' || e.type === 'floor') {
      // Small hops on the floor are only the ball rolling.
      if (speed > (e.type === 'floor' ? 0.35 : 0.08)) {
        this.hit('woodWall', { gain: gain * (e.type === 'floor' ? 0.6 : 1), force, at, rate });
      }
    } else if (e.type === 'stop') {
      const k = Math.min(1, speed / 2);
      if (speed > 0.15) this.hit('rodStop', { gain: 0.25 + 0.75 * k, force: k, at, rate });
    } else if (e.type === 'swing') {
      // Here the strength is the swing's power, 0 to 1.
      this.hit('rodSwing', { gain: 0.35 + 0.65 * Math.min(1, speed), at, rate });
    } else if (e.type === 'goal') {
      this.hit('goalDrop', { at, rate });
      this.hit('bead', { at: at + 0.9 });
      this.hit('cheer', { at: at + 0.35, gain: 0.55 });
    } else if (e.type === 'rollin') {
      this.hit('ballIn', { at, rate });
    } else if (e.type === 'roll') {
      this.hit('ballIn', { at, gain: 0.35, rate: rate * 1.1 });
    } else if (e.type === 'match') {
      this.hit('cheer', { at: at + 0.6, gain: 1 });
    }
  }

  private rack({ t, x, y, speed }: SimEvent, at: number): void {
    const b = this.burst;
    if (t < b.from || t > b.from + 0.008) this.burst = { from: t, count: 1, top: speed };
    else {
      b.count++;
      b.top = Math.max(b.top, speed);
      if (b.count !== 6 || b.top < 0.8) return;
      const start = at - (t - b.from);
      const gain = Math.min(1.1, (b.top / 8) ** 1.15);
      this.hit('crack', { gain, force: Math.min(1, b.top / 8), x, y, at: start });
      if (b.top > 3) this.hit('whump', { gain: Math.min(1, (b.top - 2) / 6), x, y, at: start });
    }
  }

  /** The cue meets the ball: `power` 0 to 1, `offset` from the centre in ball radii. */
  strike(power: number, offset = 0): void {
    const thin = Math.min(1, offset / 0.55);
    this.hit('strike', {
      gain: (0.09 + 0.91 * power ** 1.3) * (1 - 0.15 * thin),
      force: power,
      // Away from the centre the ball gives way: less body, a little higher.
      rate: between(this.rng, 0.97, 1.03) * (1 + 0.07 * thin),
      cut: 2200 + 9000 * power,
    });
  }

  roll(speed: number, count = 1): void {
    const now = this.ctx.currentTime;
    const many = Math.sqrt(Math.min(8, Math.max(1, count)));
    const gain = speed < 0.015 ? 0 : 0.06 * Math.min(1, speed / 3.2) ** 0.8 * Math.min(1.8, many);
    this.rolling.gain.setTargetAtTime(gain, now, gain ? 0.05 : 0.035);
    this.rollTone.frequency.setTargetAtTime(190 + 260 * Math.min(5, speed), now, 0.06);
  }

  // --- the room --------------------------------------------------------------------------------

  setRoom(where: Where): void {
    this.where = where;
    const now = this.ctx.currentTime;
    for (const [name, level] of this.beds) {
      level.gain.setTargetAtTime(BED_LEVELS[name][where === 'hub' ? 0 : 1], now, 0.5);
    }
    // At a table the jukebox is behind other people and furniture.
    this.jukebox.frequency.setTargetAtTime(where === 'hub' ? 7000 : 4600, now, 0.5);
  }

  /** The people in the room. Call it a few times a second with the time on the clock. */
  tend(now: number): void {
    const { rng, due } = this;
    const far = this.where === 'hub' ? 1 : 0.55;
    const side = (): number => between(rng, -0.8, 0.8);
    if (now > due.glass) {
      due.glass = now + between(rng, 8, 25);
      const gain = far * between(rng, 0.4, 1);
      const rate = between(rng, 0.92, 1.08);
      this.hit(rng() < 0.55 ? 'clink' : 'bottle', { gain, rate, pan: side() });
    }
    if (now > due.table) {
      due.table = now + between(rng, 5, 20);
      this.neighbours(now, far);
    }
    if (now > due.creak) {
      due.creak = now + between(rng, 25, 70);
      this.hit('creak', { gain: far * between(rng, 0.4, 1), pan: side(), cut: 1800 });
    }
    if (now > due.car) {
      due.car = now + between(rng, 50, 140);
      this.hit('car', { gain: far * between(rng, 0.6, 1), pan: pick(rng, [-0.7, 0.7]) });
    }
  }

  /** A shot on another table: the cue, a contact or two, sometimes a pot. */
  private neighbours(now: number, far: number): void {
    const { rng } = this;
    const pan = pick(rng, [-0.55, 0.45]) + between(rng, -0.1, 0.1);
    const cut = between(rng, 1500, 2400);
    let gain = far * between(rng, 0.06, 0.12);
    let at = now + 0.05;
    this.hit('strike', { at, gain: gain * 1.1, force: 0.3, pan, cut, room: 1.1 });
    const contacts = 1 + Math.floor(rng() * rng() * 7);
    at += between(rng, 0.25, 0.7);
    for (let i = 0; i < contacts; i++) {
      const rate = between(rng, 0.95, 1.05);
      this.hit('click', {
        at,
        gain,
        force: 0.4,
        rate,
        pan: pan + between(rng, -0.1, 0.1),
        cut,
        room: 1.2,
      });
      gain *= between(rng, 0.45, 0.85);
      at += between(rng, 0.03, 0.45);
    }
    if (rng() < 0.35)
      this.hit('pocket', { at: at + 0.3, gain: far * 0.1, force: 0.2, pan, cut, room: 1.1 });
  }

  // --- the jukebox ------------------------------------------------------------------------------

  /** One stretch of music. Neighbouring stretches share an edge and are blended. */
  stretch(into: GainNode, left: Samples, right: Samples, at: number): AudioBufferSourceNode {
    const { ctx } = this;
    const buffer = this.buffer(BAND_RATE, left, right);
    const source = new AudioBufferSourceNode(ctx, { buffer });
    const edge = new GainNode(ctx, { gain: 0 });
    edge.gain.setValueAtTime(0, at);
    edge.gain.linearRampToValueAtTime(1, at + OVERLAP);
    edge.gain.setValueAtTime(1, at + buffer.duration - OVERLAP);
    edge.gain.linearRampToValueAtTime(0, at + buffer.duration);
    source.connect(edge).connect(into);
    source.start(at);
    return source;
  }

  /** A turntable of its own for each record, so one can fade while the next begins. */
  deck(): GainNode {
    const deck = new GainNode(this.ctx, { gain: 0 });
    deck.connect(this.music);
    return deck;
  }
}
