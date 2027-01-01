/* Playing darts: the hand, the darts in the air, the scores and the people at the line. */
import { flightOf } from '../../darts/flight';
import {
  activeSeat,
  isX01,
  seatAverage,
  suggestion,
  type DartsState,
  type Target,
  type Throw,
} from '../../darts/match';
import { Hand } from '../../darts/throw';
import type { Point } from '../../darts/board';
import type { ToClient } from '../../net/protocol';
import {
  BOARD_AT,
  LINE_X,
  THROW_POSE,
  THROWER,
  throwingHand,
  WATCH_POSE,
} from '../../render/darts';
import { DARTS, type Pose } from '../../render/room/plan';
import { DartsHud } from '../../ui/dartsHud';
import { Look, orbit, typing } from './look';
import type { SideGame, SideLink, SidePerson, SidePort, SideWho } from './types';

/** Seconds between two darts of somebody else, as they are shown. */
const PACE = 1;
/** Seconds until a finished visit is pulled out of the board. */
const COLLECT = 1.6;
const AIM_EVERY = 0.07;
const FAR = 0.34;

const hash = (text: string): number =>
  Array.from(text).reduce((h, c) => Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0, 2166136261);

const seconds = (): number => performance.now() / 1000;

export class DartsGame implements SideGame {
  readonly kind = 'darts';
  private readonly hud: DartsHud;
  /** What the host says, and what has been shown of it. */
  private state: DartsState | undefined;
  private shown: DartsState | undefined;
  private queue: Throw[] = [];
  private nextAt = 0;
  /** The dart in the air: what counts once it is in. */
  private landing: { at: number; after: DartsState } | undefined;
  private collectAt = Infinity;
  private readonly hand = new Hand(crypto.getRandomValues(new Uint32Array(1))[0]!);
  private aim: Point = { x: 0, y: 0.05 };
  /** Our own dart was sent and the host has not answered. */
  private sent = false;
  /** Where another's hand points. */
  private theirs: { x: number; y: number; ring: number } | undefined;
  private aimedAt = 0;
  private drawing = 0;
  private who: SideWho = { names: [], mine: -1, levels: [], looks: [], away: false, agreed: false };
  private readonly look: Look;
  private recorded = false;
  /** Paused on this computer: nothing new is shown. */
  private held = false;
  private readonly off = new AbortController();

  constructor(
    private readonly link: SideLink,
    private readonly port: SidePort,
  ) {
    this.hud = new DartsHud({
      next: () => link.send({ t: 'dartNext' }),
      target: (target?: Target) => link.send({ t: 'dartTarget', ...(target ? { target } : {}) }),
      reset: () => link.send({ t: 'dartReset' }),
      rematch: () => port.rematch(),
      again: () => port.again(),
      leave: () => port.leave(),
    });
    this.look = new Look(port, () => this.camera(), 2);
    const { signal } = this.off;
    const view = document.querySelector<HTMLElement>('#view')!;
    view.addEventListener('pointermove', (e) => this.point(e), { signal });
    view.addEventListener('pointerdown', (e) => this.press(e), { signal });
    window.addEventListener('pointerup', (e) => this.release(e), { signal });
    window.addEventListener('pointercancel', () => this.hand.cancel(), { signal });
    window.addEventListener('keydown', (e) => this.key(e), { signal });
    window.addEventListener(
      'keyup',
      (e) => {
        if (e.key === 'Shift') this.hand.letGo(e.timeStamp / 1000);
      },
      { signal },
    );
    window.addEventListener('blur', () => this.hand.cancel(), { signal });
    window.addEventListener('focusin', (e) => typing(e.target) && this.hand.cancel(), { signal });
  }

  get el(): HTMLElement {
    return this.hud.el;
  }
  get online(): boolean {
    return this.link.online;
  }

  private get thrower(): number {
    return this.shown ? activeSeat(this.shown) : -1;
  }

  /**
   * We may draw the arm back. Our own dart may still be in the air: it is what the host says that
   * counts, so quick hands do not lose a press.
   */
  private get myTurn(): boolean {
    const s = this.state;
    if (!s || s.phase !== 'play' || this.who.away || this.sent) return false;
    return activeSeat(s) === this.who.mine && this.queue.every((t) => t.seat === this.who.mine);
  }

  /** No sips between the darts of our own visit. */
  get maySip(): boolean {
    const s = this.shown;
    return !s || s.phase !== 'play' || this.thrower !== this.who.mine;
  }

  private camera(): Pose {
    const pose = this.shown && this.thrower === this.who.mine ? THROW_POSE : WATCH_POSE;
    return orbit(pose, this.look.yaw, this.look.pitch, this.look.zoom);
  }

  enter(): void {
    this.port.view.play(this.camera());
  }

  receive(m: ToClient): void {
    if (m.t === 'dsnap') this.load(m.state);
    else if (m.t === 'darts') {
      this.sent = false;
      this.theirs = undefined;
      this.queue.push(...m.throws);
      this.state = m.throws.at(-1)?.after ?? this.state;
    } else if (m.t === 'dartAim') this.theirs = m;
  }

  /** A match as it stands: after joining, after a new leg, after a refused dart. */
  private load(state: DartsState): void {
    this.sent = false;
    this.state = this.shown = state;
    this.queue = [];
    this.landing = undefined;
    this.collectAt = Infinity;
    this.port.view.darts.clear(true);
    const seat = activeSeat(state);
    for (const d of state.visit) this.fly({ aim: d.at, error: { x: 0, y: 0 } }, seat, 60);
    this.port.view.sideMoved = true;
  }

  private fly(release: Throw['release'], seat: number, age = 0): void {
    this.port.view.darts.throw(flightOf(release), this.sideOf(seat), age);
  }

  private sideOf(seat: number): number {
    return Math.max(0, this.state?.config.teams.findIndex((t) => t.includes(seat)) ?? 0);
  }

  seat(who: SideWho): void {
    this.who = who;
  }

  private point(e: PointerEvent): void {
    if (!this.port.active() || e.buttons & 2) return;
    const ray = this.port.view.roomRay(e.clientX, e.clientY);
    const t = (BOARD_AT[0] - ray.origin.x) / ray.direction.x;
    if (!(t > 0)) return;
    const y = ray.origin.y + ray.direction.y * t - BOARD_AT[1];
    const x = BOARD_AT[2] - (ray.origin.z + ray.direction.z * t);
    const limit = (v: number): number => Math.min(FAR, Math.max(-FAR, v));
    this.aim = { x: limit(x), y: limit(y) };
  }

  private press(e: PointerEvent): void {
    if (e.button !== 0 || !this.port.active() || !this.myTurn) return;
    (document.activeElement as HTMLElement | null)?.blur();
    this.point(e);
    this.hand.press(e.timeStamp / 1000);
  }

  private release(e: PointerEvent): void {
    if (e.button !== 0) return;
    if (!this.myTurn || !this.port.active()) return this.hand.cancel();
    const release = this.hand.release(e.timeStamp / 1000, this.aim, this.port.drunkenness());
    if (!release) return;
    this.sent = true;
    this.nextAt = 0;
    // A dart still in the air is counted first.
    if (this.landing) this.land(this.landing.after, seconds());
    this.landing = undefined;
    this.link.send({ t: 'dartThrow', release });
  }

  private key(e: KeyboardEvent): void {
    if (!this.port.active() || e.repeat || typing(e.target)) return;
    if (e.key === 'Shift') return void this.hand.steady(e.timeStamp / 1000);
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    // Esc is the app's: it opens and closes the pause screen.
    if (e.code === 'KeyH') this.port.toggleHints();
    else if (e.code === 'Space') this.skip();
    else return;
    e.preventDefault();
  }

  /** Shows the rest of a visit at once. */
  private skip(): void {
    const last = this.queue.at(-1);
    if (!last || this.thrower === this.who.mine) return;
    // A dart still in the air belongs to the visit that is shown.
    let visit = (this.landing?.after ?? this.shown!).visit.length;
    for (const t of this.queue) {
      if (!visit) this.port.view.darts.clear(true);
      this.fly(t.release, t.seat, 60);
      visit = t.after.visit.length;
    }
    this.queue = [];
    this.landing = undefined;
    this.land(last.after, seconds());
    this.port.view.sideMoved = true;
  }

  /** A dart is in the board: the score counts now. */
  private land(after: DartsState, now: number): void {
    this.shown = after;
    this.collectAt = after.visit.length ? Infinity : now + COLLECT;
    if (after.phase === 'over') {
      this.port.sound.play('applause', after.winner === undefined ? 0.5 : 0.9);
      this.collectAt = Infinity;
    }
  }

  private next(now: number): void {
    const t = this.queue[0];
    if (!t || now < this.nextAt || this.landing || this.held) return;
    this.queue.shift();
    // The darts of the visit before come out first.
    if (!this.shown?.visit.length) this.port.view.darts.clear(true);
    this.collectAt = Infinity;
    const flight = flightOf(t.release);
    this.port.view.darts.throw(flight, this.sideOf(t.seat));
    this.landing = { at: now + flight.hit, after: t.after };
    this.nextAt = now + PACE;
  }

  frame(now: number, dt: number): void {
    const t = now / 1000;
    const { darts } = this.port.view;
    this.next(t);
    if (this.landing && t >= this.landing.at) {
      this.land(this.landing.after, t);
      this.landing = undefined;
    }
    if (t >= this.collectAt) {
      darts.clear();
      this.collectAt = Infinity;
    }
    const { sounds, moving } = darts.update(dt);
    for (const name of sounds) this.port.sound.play(name);
    if (moving) this.port.view.sideMoved = true;
    this.mark(t);
    const s = this.shown;
    if (!s) return;
    if (this.port.active()) this.port.view.steer(this.camera());
    this.hud.update(s, this.who, {
      mine: this.myTurn,
      watching: !!this.queue.length && this.thrower !== this.who.mine,
      hints: this.port.hints(),
      finish: this.finishFor(s),
    });
    this.finish(s);
  }

  private finishFor(s: DartsState): string {
    return (
      suggestion(s)
        ?.map((b) => b.name)
        .join('  ') ?? ''
    );
  }

  /** The dot and the closing ring, ours or the other's. */
  private mark(now: number): void {
    const { darts } = this.port.view;
    this.drawing = 0;
    if (this.myTurn && this.port.active()) {
      const level = this.port.drunkenness();
      const p = this.hand.point(now, this.aim, level);
      const ring = this.hand.ring(now);
      if (ring !== undefined) this.drawing = 1 - Math.abs(ring);
      darts.setAim(p, ring === undefined ? undefined : 0.004 + ring * 0.045);
      if (this.link.online && now - this.aimedAt > AIM_EVERY) {
        this.aimedAt = now;
        const clamp = (v: number): number => Math.min(1, Math.max(-1, v));
        this.link.send({ t: 'dartAim', x: clamp(p.x), y: clamp(p.y), ring: ring ?? 1 });
      }
    } else if (this.theirs && !this.queue.length && this.shown?.phase === 'play') {
      darts.setAim(this.theirs, 0.004 + this.theirs.ring * 0.045);
    } else darts.setAim(undefined);
  }

  private finish(s: DartsState): void {
    if (s.winner === undefined) {
      this.recorded = false;
      return;
    }
    const { mine, names } = this.who;
    if (this.recorded || mine < 0 || !names.length || s.config.game === 'practice') return;
    this.recorded = true;
    const side = this.sideOf(mine);
    const me = s.stats[mine]!;
    // The match as it ended tells it apart from every other one.
    const { last, legs, stats, visit } = s;
    this.port.record({
      id: `darts ${hash(JSON.stringify([last, visit, legs, stats]))}`,
      game: 'darts',
      sides: s.config.teams.map((t, i) => ({
        names: t.map((seat) => names[seat]).join(' & '),
        score: s.legs[i]!,
      })),
      mine: side,
      winner: s.winner,
      rivals: s.config.teams.flatMap((t, i) => (i === side ? [] : t.map((seat) => names[seat]!))),
      ...(isX01(s.config.game) ? { average: seatAverage(s, mine), checkout: me.checkout } : {}),
    });
  }

  /** The thrower at the line with the arm up, the others behind. We do not see ourselves. */
  people(): SidePerson[] {
    const s = this.shown;
    if (!s) return [];
    let waiting = 0;
    return s.config.teams.flat().map((seat) => {
      if (seat === this.thrower) {
        const draw = seat === this.who.mine ? this.drawing : this.queue.length ? 0.6 : 0;
        return { seat, stand: THROWER, right: throwingHand(draw) };
      }
      const k = waiting++;
      // Behind the line on the other side from where a watcher looks.
      const stand = { x: LINE_X + 0.55, z: DARTS.z - 0.85 - k * 0.55, turn: -1.1 };
      return { seat, stand };
    });
  }

  paused(on: boolean): void {
    this.held = on && !this.link.online;
    this.hand.cancel();
  }

  say(text: string): void {
    this.hud.say(text);
  }

  dispose(): void {
    this.off.abort();
    this.look.dispose();
    this.hud.el.remove();
    this.port.view.darts.setAim(undefined);
    this.port.view.darts.clear(true);
    this.port.view.sideMoved = true;
  }
}
