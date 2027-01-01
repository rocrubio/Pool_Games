/* Playing foosball: the keys, the picture of the table, the sounds and what is written over it. */
import { FOOSBALL_KEYS } from '../../foosball/keys';
import { HALF_ROLES, type FoosEvent, type FoosInput, type FoosState } from '../../foosball/match';
import { createSim, copySim } from '../../foosball/sim';
import type { SimState } from '../../foosball/types';
import type { ToClient } from '../../net/protocol';
import { foosSeat } from '../../net/side';
import { poseFor, shelfSpot, stationOf } from '../../render/foosball/layout';
import type { Pose } from '../../render/room/plan';
import { FoosHud } from '../../ui/foosHud';
import { fromBase64, FoosPredictor } from './foosPredict';
import { orbit, Look, typing } from './look';
import type { SideGame, SideLink, SidePerson, SidePort, SideWho } from './types';

export class FoosballGame implements SideGame {
  readonly kind = 'foosball';
  private readonly hud: FoosHud;
  private readonly predictor = new FoosPredictor();
  /** Keys that are down, with the bar they work. */
  private readonly down = new Map<string, FoosInput>();
  private fine = false;
  private who: SideWho = { names: [], mine: -1, levels: [], looks: [], away: false, agreed: false };
  private sim: SimState = createSim();
  private readonly look: Look;
  /** Bars that were running at the last picture, for the sound of a start. */
  private running: boolean[] = [];
  private recorded = false;
  private started = false;
  private readonly off = new AbortController();

  constructor(
    private readonly link: SideLink,
    private readonly port: SidePort,
  ) {
    this.hud = new FoosHud({
      resume: () => link.send({ t: 'fpause', yes: false }),
      rematch: () => port.rematch(),
      again: () => port.again(),
      leave: () => port.leave(),
    });
    this.look = new Look(port, () => this.camera());
    const { signal } = this.off;
    window.addEventListener('keydown', (e) => this.key(e, true), { signal });
    window.addEventListener('keyup', (e) => this.key(e, false), { signal });
    window.addEventListener('blur', () => this.letGo(), { signal });
    window.addEventListener('focusin', (e) => typing(e.target) && this.letGo(), { signal });
  }

  get el(): HTMLElement {
    return this.hud.el;
  }
  get online(): boolean {
    return this.link.online;
  }

  private get state(): Omit<FoosState, 'sim'> | undefined {
    return this.link.foos?.state ?? this.predictor.state;
  }

  /** Our seat at the table, or -1. */
  private get at(): number {
    const { mine, names } = this.who;
    return mine < 0 ? -1 : foosSeat(mine, names.length);
  }

  private get side(): 0 | 1 {
    return this.state?.seats[this.at]?.side ?? 0;
  }

  /** In foosball a glass is only lifted while play stands still. */
  get maySip(): boolean {
    const s = this.state;
    return !s || this.at < 0 || s.pausedBy >= 0 || s.phase !== 'play';
  }

  /** The little shelf at our end of the table, where a glass stands for the match. */
  get shelf(): [number, number, number] {
    return shelfSpot(this.side);
  }

  private camera(): Pose {
    return orbit(poseFor(this.side), this.look.yaw, this.look.pitch, this.look.zoom);
  }

  enter(): void {
    this.port.view.play(this.camera());
  }

  receive(m: ToClient): void {
    if (m.t === 'fsnap' && !this.link.foos) {
      const ack = m.ack[this.at] ?? 0;
      const now = performance.now() / 1000;
      const was = this.predictor.state;
      this.predictor.picture(m.state, fromBase64(m.sim), ack, this.link.rtt() / 1000, now);
      // A guest presses what is still held again once the picture says play goes on.
      const resumed = !!was && was.pausedBy >= 0 && m.state.pausedBy < 0;
      if (resumed || (was && was.seats[this.at]?.half !== m.state.seats[this.at]?.half)) {
        this.pressAgain();
      }
    } else if (m.t === 'fev') {
      for (const e of m.events) this.event(e);
    }
  }

  private event(e: FoosEvent): void {
    this.port.sound.foosball(e);
    this.hud.event(e, this.who.names, this.at);
    // A pause has let go of every key: those still held are pressed again.
    if (this.link.foos && (e.type === 'resume' || e.type === 'swap')) {
      queueMicrotask(() => this.pressAgain());
    }
  }

  private pressAgain(): void {
    const half = this.state?.seats[this.at]?.half;
    for (const [code, input] of this.down) {
      // After a swap the keys of the other half are no longer ours.
      if (half && input.role !== undefined && !HALF_ROLES[half].includes(input.role)) {
        this.down.delete(code);
      } else this.send({ ...input, fine: this.fine });
    }
  }

  seat(who: SideWho): void {
    this.who = who;
  }

  private send(input: FoosInput, at = performance.now()): void {
    if (this.at < 0) return;
    if (this.link.foos) return this.link.send({ t: 'fin', input }, at);
    const { n, t } = this.predictor.input(this.at, input, at / 1000);
    this.link.send({ t: 'fin', n, input: { ...input, t } });
  }

  private key(e: KeyboardEvent, down: boolean): void {
    const active = this.port.active();
    if (down && (!active || typing(e.target))) return;
    const { code } = e;
    // Shift makes every bar of ours finer, at once.
    if (e.key === 'Shift') {
      this.fine = down;
      if (active) this.send({ key: 'fine', down, fine: down }, e.timeStamp);
      return;
    }
    const binding = FOOSBALL_KEYS[code];
    if (!binding) {
      if (down) this.command(e);
      return;
    }
    if (!down) {
      const held = this.down.get(code);
      if (!held) return;
      this.down.delete(code);
      e.preventDefault();
      this.send({ ...held, down: false, fine: this.fine }, e.timeStamp);
      return;
    }
    if (e.ctrlKey || e.metaKey) return;
    e.preventDefault();
    if (e.repeat || this.down.has(code)) return;
    this.fine = e.shiftKey;
    const half = this.state?.seats[this.at]?.half;
    const { role } = binding;
    if (role !== undefined && half && !HALF_ROLES[half].includes(role)) return;
    const input: FoosInput = { ...binding, down: true, fine: this.fine };
    this.down.set(code, input);
    this.send(input, e.timeStamp);
  }

  private command(e: KeyboardEvent): void {
    if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
    // Esc is the app's: it opens and closes the pause screen.
    if (e.code === 'KeyH') this.port.toggleHints();
    else if (e.code === 'KeyT') this.link.send({ t: 'fswap' });
    else if (e.code === 'KeyR' && this.state?.config.mode === 'practice') {
      this.link.send({ t: 'fback' });
    } else return;
    e.preventDefault();
  }

  /** Every key is let go: the window lost the focus, or something covers the table. */
  private letGo(): void {
    const held = [...this.down.values()];
    this.down.clear();
    for (const input of held) this.send({ ...input, down: false, fine: false });
    if (this.fine) this.send({ key: 'fine', down: false, fine: false });
    this.fine = false;
  }

  paused(on: boolean): void {
    if (on) this.letGo();
    // The host who only watches regulars stops and starts their match too.
    if (this.at >= 0 || this.who.referee) {
      this.link.send({ t: 'fpause', yes: on });
    }
  }

  frame(now: number, dt: number): void {
    const { foos } = this.link;
    foos?.tick();
    const sim = foos ? foos.state.sim : this.predictor.view(now / 1000);
    this.sim = sim;
    const s = this.state;
    const table = this.port.view.foos;
    const show = !!s && s.phase !== 'rollin' && s.phase !== 'between';
    if (table.update(sim, sim, 1, dt, show)) this.port.view.sideMoved = true;
    sim.bars.forEach((bar, i) => {
      const runs = Math.abs(bar.v) > 0.15;
      if (runs && !this.running[i]) this.port.sound.barSlide(bar.v);
      this.running[i] = runs;
    });
    if (!s) return;
    table.setScore(s.goals, s.games, !this.started);
    this.started = true;
    if (this.port.active()) this.port.view.steer(this.camera());
    this.hud.update(s, this.who, this.at, this.port.hints());
    this.finish(s);
  }

  private finish(s: Omit<FoosState, 'sim'>): void {
    if (s.phase !== 'over' || s.winner === undefined) {
      this.recorded = false;
      return;
    }
    if (this.recorded || this.at < 0 || !this.who.names.length) return;
    this.recorded = true;
    const mine = this.side;
    const n = this.who.names.length;
    const names = (side: number): string[] =>
      s.seats.flatMap((seat, i) => (seat.side === side ? [this.who.names[foosSeat(i, n)]!] : []));
    // With several games the history keeps the games, otherwise the goals.
    const score = s.config.games > 1 ? s.games : s.goals;
    this.port.record({
      id: `foosball ${s.seed}`,
      game: 'foosball',
      sides: [0, 1].map((side) => ({ names: names(side).join(' & '), score: score[side]! })),
      mine,
      winner: s.winner,
      rivals: names(1 - mine),
      goals: s.goals[mine]!,
    });
  }

  people(): SidePerson[] {
    const s = this.state;
    if (!s) return [];
    const n = s.seats.length;
    return s.seats.map((seat, i) => {
      const station = stationOf(seat.side, seat.half, this.sim.bars);
      const { stand, left, right } = station;
      return { seat: foosSeat(i, n), stand, left, right };
    });
  }

  say(text: string): void {
    this.hud.say(text);
  }

  dispose(): void {
    this.letGo();
    this.off.abort();
    this.look.dispose();
    this.hud.el.remove();
    const rest = createSim();
    this.port.view.foos.update(rest, copySim(rest), 1, 0, false);
    this.port.view.foos.setScore([0, 0], [0, 0], true);
    this.port.view.sideMoved = true;
  }
}
