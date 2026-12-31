import { isDoubleHit, reportShot } from '../rules/report';
import { practiceFouls } from '../rules/practiceFouls';
import type { ChoiceId, RuleId } from '../rules/types';
import { ChoiceBar, MatchPanel } from '../ui/matchPanel';
import { DEFAULT_SETUP, toConfig, type SetupChoice } from '../ui/matchSetup';
import type { RulesTab } from '../ui/rulesContent';
import { MatchSession } from './matchSession';
import { AimState } from '../input/aim';
import { Controls } from '../input/controls';
import { aimRay } from '../physics/predict';
import type { ShotOutcome } from '../physics/shot';
import type { Ball, Shot } from '../physics/types';
import { ballColour } from '../render/textures';
import { View } from '../render/view';
import type { RackKind } from '../rules/racks';
import { h } from '../ui/dom';
import { ShotHud } from '../ui/hud';
import { Menus } from '../ui/menus';
import { PracticePanel } from '../ui/practicePanel';
import { Playback } from './playback';
import { PracticeSession } from './practice';
import { Predictor } from './predictor';
import { CLOTHS, CUES, loadSettings, saveSettings, type Settings } from './settings';

const POWER_PER_NOTCH = 0.04;
const DEGREES_PER_NOTCH = 3;
const PULL_TIME = 0.22;
const PUSH_TIME = 0.07;

type Phase =
  | { name: 'aim' }
  | { name: 'strike'; t: number; shot: Shot; pull: number; from: { x: number; y: number } }
  | {
      name: 'roll';
      before: Ball[];
      outcome: ShotOutcome;
      shot: Shot;
      play: Playback;
      from: { x: number; y: number };
    };

const newSeed = (): number => crypto.getRandomValues(new Uint32Array(1))[0]!;

export class App {
  private settings: Settings = loadSettings();
  private readonly practice = new PracticeSession('8-ball', newSeed());
  private match: MatchSession | undefined;
  private setup: SetupChoice = DEFAULT_SETUP;
  private asking: 'rerack' | 'concede' | undefined;
  private pots: number[] = [];
  private readonly aim = new AimState();
  private readonly view: View;
  private readonly controls: Controls;
  private readonly hud: ShotHud;
  private readonly panel: PracticePanel;
  private readonly matchPanel: MatchPanel;
  private readonly choices: ChoiceBar;
  private readonly menus: Menus;
  private readonly corner: HTMLElement;
  private readonly predictor: Predictor;
  private phase: Phase = { name: 'aim' };
  private playing = false;
  private editing = false;
  private dragged: { id: number; x: number; y: number } | undefined;
  private dirty = true;
  private last = 0;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    ui: HTMLElement,
  ) {
    this.view = new View(canvas, this.session.table, CLOTHS[this.settings.cloth]);
    this.predictor = new Predictor((paths) => {
      if (this.phase.name !== 'aim' || this.settings.aimHelp < 4) return;
      const kind = this.session.table.spec.kind;
      this.view.lines.showPaths(paths, (id) =>
        id === 0 ? '#fff6df' : id === 8 && kind === 'pool' ? '#8d8d8d' : ballColour(kind, id),
      );
      const pots = paths.flatMap((p) => (p.pocket === undefined ? [] : [p.pocket]));
      this.pots = this.settings.aimHelp === 5 ? pots : [];
      this.highlight();
    });
    this.hud = new ShotHud(
      (side, top) => this.edit(() => this.aim.setTip(side, top)),
      () => this.applyChalk(),
    );
    this.panel = new PracticePanel('8-ball', this.settings.aimHelp, {
      rack: (kind) => this.rack(kind),
      aimHelp: (aimHelp) => this.change({ aimHelp }),
      undo: () => this.edit(() => this.practice.undo()),
      redo: () => this.edit(() => this.practice.redo()),
      toggleEdit: () => this.toggleEdit(),
      add: (id) => this.addBall(id),
    });
    this.matchPanel = new MatchPanel({
      safety: () => this.edit(() => this.match?.toggleSafety()),
      pushOut: () => this.edit(() => this.match?.togglePushOut()),
      spotNearest: () => this.edit(() => this.match?.spotNearest()),
      ask: (what) => this.act(() => (this.asking = what)),
      rules: (rule) => this.openRules(rule),
    });
    this.choices = new ChoiceBar({
      choose: (id) => this.choose(id),
      nextFrame: () => this.newRack((m) => m.nextFrame(newSeed())),
      swap: (t) => this.act((m) => m.swapOrder(t)),
      rematch: () => this.startMatch(this.setup),
      setup: () => this.menus.show('setup'),
      leave: () => this.leave(),
      answer: (yes) => this.answer(yes),
    });
    this.menus = new Menus(
      () => this.settings,
      () => this.setup,
      {
        practice: () => this.startPractice(),
        match: (c) => this.startMatch(c),
        close: () => this.menus.show(undefined),
        leave: () => this.leave(),
        change: (s) => this.change(s),
      },
    );
    this.corner = h(
      'nav',
      { class: 'corner' },
      h('button', { click: () => this.nextView(), title: 'V' }, 'View'),
      h('button', { click: () => this.openRules() }, 'Rules'),
      h('button', { click: () => this.menus.show('keys') }, 'Controls'),
      h('button', { click: () => this.menus.show('settings'), title: 'Esc' }, 'Menu'),
    );
    ui.append(
      this.panel.el,
      this.matchPanel.el,
      this.corner,
      this.hud.el,
      this.hud.hintEl,
      this.choices.el,
      this.hud.toast,
      this.menus.el,
    );

    this.controls = new Controls(canvas, {
      enabled: () => this.playing && !this.menus.screen,
      aim: (px, fine) =>
        this.edit(() =>
          this.aim.turn(px, this.settings.sensitivity, fine, this.settings.fineFactor),
        ),
      power: (n) => this.edit(() => this.aim.addPower(n * POWER_PER_NOTCH)),
      elevation: (n) => this.edit(() => this.aim.raise(n * DEGREES_PER_NOTCH)),
      tip: (dx, dy) =>
        this.edit(() => this.aim.setTip(this.aim.side + dx / 90, this.aim.top - dy / 90)),
      zoom: (n) => this.view.rig.zoom(n),
      orbit: (dx, dy) => this.view.rig.orbit(dx, dy),
      shoot: () => this.shoot(),
      pick: (x, y) => this.pick(x, y),
      grab: (x, y) => this.grab(x, y),
      drag: (x, y) => this.drag(x, y),
      drop: (x, y) => this.drop(x, y),
      hover: (x, y) => this.hover(x, y),
      key: (code) => this.key(code),
    });

    this.applySettings();
    this.rack('8-ball');
    this.showGame(false);
    this.menus.show('main');
    requestAnimationFrame(this.frame);
  }

  private get session(): PracticeSession | MatchSession {
    return this.match ?? this.practice;
  }

  // --- screens ------------------------------------------------------------------------

  private showGame(on: boolean): void {
    this.playing = on;
    this.hud.el.hidden = this.corner.hidden = !on;
    this.panel.el.hidden = !on || !!this.match;
    this.matchPanel.el.hidden = !on || !this.match;
    this.dirty = true;
  }

  private startPractice(): void {
    if (this.match) {
      this.match = undefined;
      this.layTable();
    }
    this.enterGame();
  }

  private startMatch(c: SetupChoice): void {
    this.setup = c;
    this.editing = false;
    this.asking = undefined;
    const seats = c.doubles ? 4 : 2;
    this.match = new MatchSession(toConfig(c), c.names.slice(0, seats), newSeed());
    this.layTable();
    this.enterGame();
    this.hud.say(`${this.match.names[this.match.seat]} breaks`);
  }

  private enterGame(): void {
    this.menus.show(undefined);
    this.view.rig.mode = 'aim';
    this.showGame(true);
  }

  private openRules(rule?: RuleId): void {
    const kind = this.match?.state.config.game ?? this.practice.rack;
    const tab: RulesTab = kind === 'snooker' ? 'basics' : kind;
    this.menus.showRules(tab, rule);
  }

  private leave(): void {
    this.phase = { name: 'aim' };
    this.view.rig.follow(false);
    this.showGame(false);
    this.hud.toast.hidden = true;
    this.menus.show('main');
  }

  private change(s: Partial<Settings>): void {
    this.settings = { ...this.settings, ...s };
    saveSettings(this.settings);
    this.applySettings();
    this.dirty = true;
  }

  private applySettings(): void {
    const s = this.settings;
    this.view.table.setCloth(CLOTHS[s.cloth]);
    this.view.cue.setStyle(CUES[s.cue]);
    this.view.rig.reducedMotion = s.reducedMotion;
    if (this.appliedQuality !== s.quality) this.view.setQuality(s.quality);
    this.appliedQuality = s.quality;
  }
  private appliedQuality: Settings['quality'] | undefined;

  private nextView(): void {
    const names = { aim: 'Aim view', top: 'Top view', free: 'Free view' };
    this.hud.say(names[this.view.rig.next()], 900);
  }

  private key(code: string): boolean {
    switch (code) {
      case 'KeyC':
        this.applyChalk();
        return true;
      case 'KeyR':
        this.edit(() => this.aim.reset());
        return true;
      case 'KeyS':
        this.edit(() => this.match?.toggleSafety());
        return true;
      case 'KeyV':
        this.nextView();
        return true;
      case 'Escape':
        if (this.menus.screen) this.menus.dismiss();
        else if (this.playing) this.menus.show('settings');
        return true;
      default:
        return false;
    }
  }

  // --- table edits --------------------------------------------------------------------

  /** Runs a change that is only allowed while lining up. */
  private edit(f: () => void): void {
    if (this.phase.name !== 'aim' || (this.match && !this.match.canPlay)) return;
    f();
    this.dirty = true;
  }

  private rack(kind: RackKind): void {
    this.edit(() => {
      this.practice.reset(kind, newSeed());
      this.layTable();
      if (kind === 'snooker') {
        const cue = this.session.ball(0)!;
        this.aim.angle = Math.atan2(-cue.y, this.session.table.halfL / 2 - cue.x);
      }
    });
  }

  /** Shows the balls of a new rack and squares up the aim. */
  private layTable(): void {
    const ids = this.session.balls.map((b) => b.id);
    this.view.setTable(this.session.table, ids, CLOTHS[this.settings.cloth]);
    this.aim.angle = 0;
    this.aim.reset();
    this.dirty = true;
  }

  // --- match decisions ----------------------------------------------------------------

  /** Runs a match action that is allowed whenever the balls are at rest. */
  private act(f: (m: MatchSession) => void): void {
    if (this.phase.name !== 'aim' || !this.match) return;
    f(this.match);
    this.dirty = true;
  }

  private newRack(f: (m: MatchSession) => void): void {
    this.act((m) => {
      f(m);
      this.layTable();
      this.hud.say(`${m.names[m.seat]} breaks`);
    });
  }

  private choose(id: ChoiceId): void {
    if (id === 'break-self' || id === 'break-again') this.newRack((m) => m.choose(id, newSeed()));
    else this.act((m) => m.choose(id, newSeed()));
  }

  private answer(yes: boolean): void {
    const what = this.asking;
    this.act(() => (this.asking = undefined));
    if (!yes) return;
    if (what === 'rerack') this.newRack((m) => m.rerack(newSeed()));
    if (what === 'concede') this.act((m) => m.concede());
  }

  /** 8-ball calls: a click on a ball or pocket. */
  private pick(x: number, y: number): boolean {
    const m = this.match;
    if (!m?.needsCall || this.phase.name !== 'aim') return false;
    const id = this.view.ballAt(x, y);
    const pocket = id === undefined ? this.view.pocketAt(x, y) : undefined;
    let used = false;
    this.edit(() => {
      if (id !== undefined) used = m.callBall(id);
      else if (pocket !== undefined) used = m.callPocket(pocket);
    });
    return used;
  }

  private highlight(): void {
    const called = this.match?.call.safety ? undefined : this.match?.call.pocket;
    this.view.table.highlight(called === undefined ? this.pots : [...this.pots, called]);
  }

  private toggleEdit(): void {
    this.edit(() => (this.editing = !this.editing));
  }

  private addBall(id: number): void {
    this.edit(() => {
      if (!this.practice.add(id, 0, 0)) this.hud.say('No room for that ball');
    });
  }

  private applyChalk(): void {
    this.edit(() => this.session.applyChalk());
  }

  private grabbable(x: number, y: number): number | undefined {
    if (this.phase.name !== 'aim') return undefined;
    if (this.match && !this.match.inHand) return undefined;
    const id = this.view.ballAt(x, y);
    return id === 0 || this.editing ? id : undefined;
  }

  private hover(x: number, y: number): void {
    let cursor = this.grabbable(x, y) === undefined ? '' : 'grab';
    if (!cursor && this.match?.needsCall && this.phase.name === 'aim') {
      const id = this.view.ballAt(x, y);
      const hit =
        id === undefined ? this.view.pocketAt(x, y) !== undefined : this.match.callable(id);
      if (hit) cursor = 'pointer';
    }
    this.canvas.style.cursor = cursor;
  }

  private grab(x: number, y: number): boolean {
    const id = this.grabbable(x, y);
    if (id === undefined) return false;
    const b = this.session.ball(id)!;
    this.dragged = { id, x: b.x, y: b.y };
    this.canvas.style.cursor = 'grabbing';
    return true;
  }

  private drag(x: number, y: number): void {
    const d = this.dragged;
    const p = this.view.pointOnTable(x, y);
    if (!d || !p) return;
    const outside = !this.onTable(p);
    if (this.session.canMove(d.id, p.x, p.y) || (outside && this.editing && d.id !== 0)) {
      this.view.balls.place(d.id, (d.x = p.x), (d.y = p.y));
    }
  }

  private drop(clientX: number, clientY: number): void {
    const d = this.dragged;
    this.dragged = undefined;
    this.canvas.style.cursor = '';
    if (!d) return;
    this.edit(() => {
      const p = this.view.pointOnTable(clientX, clientY);
      if (this.editing && d.id !== 0 && (!p || !this.onTable(p))) this.practice.remove(d.id);
      else {
        const b = this.session.ball(d.id);
        if (b && (b.x !== d.x || b.y !== d.y)) this.session.move(d.id, d.x, d.y);
      }
    });
  }

  private onTable(p: { x: number; y: number }): boolean {
    const { halfL, halfW } = this.session.table;
    return Math.abs(p.x) <= halfL && Math.abs(p.y) <= halfW;
  }

  // --- shot ---------------------------------------------------------------------------

  private shoot(): void {
    if (this.phase.name !== 'aim' || !this.playing || this.dragged) return;
    if (this.editing) {
      this.hud.say('Turn off "Move balls" to shoot');
      return;
    }
    if (this.match) {
      if (!this.match.canPlay || this.asking) return;
      const missing = this.match.missing();
      if (missing) {
        this.hud.say(missing);
        return;
      }
    }
    if (this.aim.power <= 0) {
      this.hud.say('Scroll up to add power');
      return;
    }
    const { x, y } = this.session.ball(0)!;
    const shot = this.aim.shot();
    this.phase = { name: 'strike', t: 0, shot, pull: 0, from: { x, y } };
    this.predictor.cancel();
    this.view.lines.clear();
    this.pots = [];
    this.highlight();
    this.view.rig.follow(true);
    this.dirty = true;
  }

  private strikeNow(shot: Shot, from: { x: number; y: number }): void {
    const before = this.session.balls;
    const outcome = this.session.shoot(shot, newSeed());
    const play = new Playback(outcome.frames, outcome.duration);
    this.phase = { name: 'roll', before, outcome, shot, play, from };
    if (outcome.miscue) this.hud.say('Miscue');
    this.dirty = true;
  }

  private finish(before: Ball[], shot: Shot, outcome: ShotOutcome): void {
    this.phase = { name: 'aim' };
    this.view.rig.follow(false);
    this.dirty = true;
    if (this.match) {
      const v = this.match.settle(shot, outcome);
      this.aim.reset();
      this.hud.say(v.message, 5000, () => this.openRules(v.rule));
      return;
    }
    const { rack, table } = this.practice;
    const fouls = practiceFouls(rack, before, reportShot(table, before, shot, outcome));
    if (!fouls.length) return;
    const text = `Foul: ${fouls.map((f) => f.text).join(' ')}`;
    // The snooker rules arrive with the snooker referee.
    this.hud.say(text, 4000, rack === 'snooker' ? undefined : () => this.openRules(fouls[0]!.rule));
  }

  // --- frame --------------------------------------------------------------------------

  private readonly frame = (now: number): void => {
    requestAnimationFrame(this.frame);
    const dt = Math.min(0.1, Math.max(0, (now - this.last) / 1000));
    this.last = now;
    this.controls.update(dt);

    const p = this.phase;
    let cue: { x: number; y: number } = this.session.ball(0)!;
    let from = cue;
    if (p.name === 'strike') {
      p.t += dt;
      const reach = 0.05 + 0.22 * p.shot.power;
      p.pull =
        p.t < PULL_TIME
          ? reach * Math.sin((p.t / PULL_TIME) * (Math.PI / 2))
          : reach * Math.max(0, 1 - (p.t - PULL_TIME) / PUSH_TIME);
      from = p.from;
      if (p.t >= PULL_TIME + PUSH_TIME) this.strikeNow(p.shot, p.from);
    } else if (p.name === 'roll') {
      const data = p.play.advance(dt);
      this.view.balls.animate(p.before, data, dt);
      const i = p.before.findIndex((b) => b.id === 0);
      cue = { x: data[i * 6]!, y: data[i * 6 + 1]! };
      from = p.from;
      if (p.play.done) this.finish(p.before, p.shot, p.outcome);
    }
    if (this.dirty) this.refresh();
    this.poseCue();
    this.view.rig.update(dt, cue, from, this.aim.angle);
    this.view.render();
  };

  private refresh(): void {
    this.dirty = false;
    const { session, aim, view } = this;
    const aiming = this.phase.name === 'aim';
    this.hud.update(aim, session.chalk);
    view.cue.setChalk(session.chalk);
    if (this.match && aiming) this.match.suggest(aim.angle);
    if (this.match) this.matchPanel.update(this.match, !aiming);
    else this.panel.update(this.practice, this.editing, !aiming, (id) => this.addBall(id));
    this.choices.update(this.playing ? this.match : undefined, !aiming, this.asking);
    this.updateHint(aiming);
    Object.assign(document.body.dataset, {
      phase: this.phase.name,
      aim: aim.angle.toFixed(6),
      view: view.rig.mode,
    });
    if (!aiming) return;
    if (!this.dragged) view.balls.show(session.balls);
    const level = this.settings.aimHelp;
    const canPlay = !this.match || this.match.canPlay;
    const show = this.playing && !this.editing && canPlay;
    const called = this.match?.call.safety ? undefined : this.match?.call.ball;
    view.lines.mark(
      show && called !== undefined ? session.ball(called) : undefined,
      session.table.spec.ballRadius,
    );
    const predicted = show && level >= 4 && aim.power > 0;
    const ray =
      show && level > 1 && !predicted ? aimRay(session.table, session.balls, aim.angle) : undefined;
    view.lines.showRay(ray, level >= 3, session.table.spec.ballRadius);
    if (predicted) {
      this.predictor.request({
        table: session.table.spec.kind,
        balls: session.balls,
        shot: aim.shot(),
        mode: level === 4 ? 'near' : 'full',
      });
    } else {
      this.predictor.cancel();
      view.lines.showPaths([], () => '');
      this.pots = [];
    }
    this.highlight();
  }

  private updateHint(aiming: boolean): void {
    const m = this.match;
    if (!aiming || !this.playing || (m && (!m.canPlay || this.asking)))
      return this.hud.hint(undefined);
    if (!this.editing && isDoubleHit(this.session.table, this.session.balls, this.aim)) {
      return this.hud.hint('Too close: straight into that ball is a double hit, a foul', true);
    }
    if (!m) return this.hud.hint(undefined);
    const f = m.state.frame;
    const warn = f.game === '9-ball' && f.fouls[f.team] === 2;
    const parts = [
      ...(warn ? ['Two fouls in a row: a third loses the frame.'] : []),
      ...(f.placement === 'anywhere' ? ['Ball in hand: drag the cue ball.'] : []),
      ...(f.placement === 'kitchen' ? ['Drag the cue ball anywhere behind the head string.'] : []),
    ];
    this.hud.hint(parts.join(' ') || undefined, warn);
  }

  private poseCue(): void {
    const p = this.phase;
    const cue = this.view.cue;
    cue.group.visible =
      this.playing &&
      p.name !== 'roll' &&
      !this.editing &&
      !this.dragged &&
      (!this.match || this.match.canPlay || p.name === 'strike');
    if (!cue.group.visible) return;
    const shot = p.name === 'strike' ? p.shot : this.aim;
    const from = p.name === 'strike' ? p.from : this.session.ball(0)!;
    const { halfL, halfW, spec } = this.session.table;
    const [dx, dy] = [-Math.cos(shot.angle), -Math.sin(shot.angle)];
    const toX = (Math.sign(dx) * halfL - from.x) / (dx || 1e-9);
    const toY = (Math.sign(dy) * halfW - from.y) / (dy || 1e-9);
    const pull = p.name === 'strike' ? p.pull : 0.012 + 0.12 * shot.power;
    cue.pose(from, shot, spec.ballRadius, pull, {
      distance: Math.min(toX, toY),
      height: this.view.table.railTop,
    });
  }
}
