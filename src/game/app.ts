import { Online } from '../net/online';
import type { LinkState } from '../net/peer';
import type { AimPose, RoomView } from '../net/protocol';
import {
  holdHost,
  releaseHost,
  isCode,
  loadHost,
  loadName,
  readCode,
  saveName,
} from '../net/store';
import { isDoubleHit, reportShot, touchingBalls } from '../rules/report';
import { practiceFouls } from '../rules/practiceFouls';
import { baulkLine } from '../rules/snookerSight';
import { colourName } from '../rules/snooker';
import type { RuleId } from '../rules/types';
import { ChatBox } from '../ui/chat';
import { lobbyPanel, onlinePanel, type OnlineState } from '../ui/lobby';
import { ChoiceBar, MatchPanel, type RoomContext } from '../ui/matchPanel';
import {
  DEFAULT_SETUP,
  GAMES,
  playersIn,
  seatNames,
  toConfig,
  withOpponents,
  type SetupChoice,
} from '../ui/matchSetup';
import type { Action, Ask, Play, Snapshot } from './matchCore';
import { localMatch, MatchSession } from './matchSession';
import { AimSender, RemoteAim } from './remoteAim';
import { Sound } from '../audio/sound';
import { statsPanel } from '../ui/statsPanel';
import { breakAfter, clearAll, loadStats, noStats, record, saveStats, type Stats } from './stats';
import type { MatchState } from '../rules/match';
import { AimState } from '../input/aim';
import { Controls } from '../input/controls';
import { aimRay } from '../physics/predict';
import { playShot, type ShotOutcome } from '../physics/shot';
import type { Ball, Shot } from '../physics/types';
import { ballColour, type Board } from '../render/textures';
import { View } from '../render/view';
import type { RackKind } from '../rules/racks';
import { h } from '../ui/dom';
import { ShotHud } from '../ui/hud';
import { Menus } from '../ui/menus';
import { PracticePanel } from '../ui/practicePanel';
import { Playback } from './playback';
import { PracticeSession } from './practice';
import { Predictor } from './predictor';
import { PULL_TIME, STRIKE_TIME, PUSH_TIME } from './timing';
import { wakeBrain, workerBrain } from '../bots/brain';
import { CLOTHS, CUES, loadSettings, saveSettings, type Settings } from './settings';

const POWER_PER_NOTCH = 0.04;
const DEGREES_PER_NOTCH = 3;
const CHALK_TIME = 0.7;

type Point = { x: number; y: number };

/** A shot being shown. The result is known from the start; this only plays it back. */
interface Motion {
  before: Ball[];
  shot: Shot;
  outcome: ShotOutcome;
  from: Point;
  done(): void;
}

type Phase =
  | { name: 'aim' }
  | { name: 'strike'; t: number; pull: number; m: Motion }
  | { name: 'roll'; play: Playback; m: Motion; heard: number; last: Float64Array | undefined };

/** What arrives from the host while the balls may still be rolling. */
type News = { play: Play } | { snap: Snapshot };

const LINK_TEXT = {
  'not-found': 'No room with that code is open. Check the code, or ask the host to open it again.',
  'no-connection':
    'Could not connect. Some strict networks block direct links between browsers, and there is no relay server. Try another network or a phone hotspot.',
  unsupported: 'This browser cannot connect directly to other players.',
};

const newSeed = (): number => crypto.getRandomValues(new Uint32Array(1))[0]!;

export class App {
  private settings: Settings = loadSettings();
  private readonly sound = new Sound();
  private stats: Stats = loadStats();
  private readonly practice = new PracticeSession('8-ball', newSeed());
  private match: MatchSession | undefined;
  private stopBots: (() => void) | undefined;
  private setup: SetupChoice = DEFAULT_SETUP;
  private asking: Ask | undefined;
  private online: Online | undefined;
  private link: LinkState = { s: 'connecting' };
  private inbox: News[] = [];
  private readonly remote = new RemoteAim();
  private readonly sender = new AimSender();
  private readonly chat: ChatBox;
  private joining: OnlineState = {
    name: loadName(),
    code: '',
    message: '',
    busy: false,
    saved: undefined,
  };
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
  /** Seconds since somebody started chalking. */
  private chalking: number | undefined;
  private last = 0;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    ui: HTMLElement,
  ) {
    this.view = new View(canvas, this.session.table, CLOTHS[this.settings.cloth]);
    this.predictor = new Predictor((paths) => {
      if (this.phase.name !== 'aim' || this.aimHelp < 4) return;
      const kind = this.session.table.spec.kind;
      this.view.lines.showPaths(paths, (id) =>
        id === 0 ? '#fff6df' : id === 8 && kind === 'pool' ? '#8d8d8d' : ballColour(kind, id),
      );
      const pots = paths.flatMap((p) => (p.pocket === undefined ? [] : [p.pocket]));
      this.pots = this.aimHelp === 5 ? pots : [];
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
      spotNearest: () => this.edit(() => this.match?.link.act({ k: 'spot' })),
      claim: () => this.edit(() => this.match?.link.act({ k: 'claim' })),
      ask: (what) => this.act(() => (this.asking = what)),
      rules: (rule) => this.openRules(rule),
    });
    this.choices = new ChoiceBar({
      choose: (id) => this.request({ k: 'choose', id }),
      nextFrame: () => this.request({ k: 'next' }),
      swap: (t) => this.act((m) => m.link.act({ k: 'swap' }, t)),
      rematch: () => (this.online ? this.online.send({ t: 'start' }) : this.startMatch(this.setup)),
      setup: () => (this.online ? this.online.send({ t: 'lobby' }) : this.menus.show('setup')),
      leave: () => this.leave(),
      answer: (yes) => this.answer(yes),
      vote: (yes) => this.request({ k: 'answer', yes }),
      freeSeat: (seat) => this.online?.send({ t: 'free', seat }),
      takeSeat: (seat) => this.online?.send({ t: 'seat', seat }),
      addBot: (seat, level) => this.online?.send({ t: 'bot', seat, level }),
    });
    this.menus = new Menus(
      () => this.settings,
      () => this.setup,
      {
        practice: () => this.startPractice(),
        online: () => this.onlineScreen(),
        lobby: () => this.lobbyScreen(),
        leaveText: () =>
          !this.online
            ? undefined
            : this.online.isHost
              ? 'Really? This closes the room for everyone'
              : 'Really leave?',
        match: (c) => this.startMatch(c),
        opponents: (computer) => (this.setup = withOpponents(this.setup, computer)),
        close: () => this.menus.show(undefined),
        leave: () => this.leave(),
        change: (s) => this.change(s),
        stats: () => this.statsScreen(),
      },
    );
    this.chat = new ChatBox({
      say: (text) => this.online?.send({ t: 'chat', text }),
      react: (n) => this.online?.send({ t: 'react', n }),
    });
    this.corner = h(
      'nav',
      { class: 'corner' },
      h('button', { click: () => this.nextView(), title: 'V' }, 'View'),
      h('button', { click: () => this.openRules() }, 'Rules'),
      h('button', { click: () => this.menus.show('keys') }, 'Controls'),
      h('button', { click: () => this.menus.show('settings'), title: 'Esc' }, 'Menu'),
    );
    ui.addEventListener('click', (e) => {
      if ((e.target as HTMLElement).closest('button')) this.sound.play('tick', 0.3);
    });
    ui.append(
      this.panel.el,
      this.matchPanel.el,
      this.corner,
      this.hud.el,
      this.hud.hintEl,
      this.choices.el,
      this.hud.toast,
      this.menus.el,
      this.chat.el,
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
    this.readLink();
    window.addEventListener('hashchange', () => this.readLink());
    // A page brought back from the browser's cache has lost its connections.
    window.addEventListener('pageshow', (e) => {
      if (e.persisted && this.online) location.reload();
    });
    requestAnimationFrame(this.frame);
    // The slow part waits until the menu has been painted.
    requestAnimationFrame(() =>
      window.setTimeout(() => {
        this.view.dress();
        wakeBrain();
      }),
    );
  }

  private get session(): PracticeSession | MatchSession {
    return this.match ?? this.practice;
  }

  private get aimHelp(): Settings['aimHelp'] {
    return this.online?.room?.setup.aimHelp ?? this.settings.aimHelp;
  }
  private get cloth(): string {
    return CLOTHS[this.online?.room?.setup.cloth ?? this.settings.cloth];
  }
  /** Where the cue ball is, or where it will come back if it is off the table. */
  private get cueSpot(): Point {
    const { table } = this.session;
    const x = table.spec.kind === 'snooker' ? baulkLine(table) : -table.halfL / 2;
    return this.session.ball(0) ?? { x, y: 0 };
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
    this.endMatch();
    this.enterGame();
  }

  private startMatch(c: SetupChoice): void {
    this.setup = c;
    this.editing = false;
    this.asking = undefined;
    this.stopBots?.();
    this.inbox = [];
    this.remote.clear();
    const { session, stop } = localMatch(
      toConfig(c),
      seatNames(c),
      c.bots.slice(0, playersIn(c)),
      newSeed,
      {
        play: (play) => this.inbox.push({ play }),
        snap: (snap) => this.inbox.push({ snap }),
        aim: (seat, pose) => this.remote.set(seat, pose),
      },
      workerBrain,
    );
    this.match = session;
    this.stopBots = stop;
    this.layTable();
    this.enterGame();
    this.announceOpening();
  }

  private enterGame(): void {
    this.menus.show(undefined);
    this.view.rig.mode = 'aim';
    this.showGame(true);
  }

  private openRules(rule?: RuleId): void {
    const tab = this.match?.state.config.game ?? this.practice.rack;
    this.menus.showRules(tab, rule);
  }

  private leave(): void {
    this.online?.leave();
    this.closeRoom();
    this.stopGame();
    this.menus.show('main');
  }

  private stopGame(): void {
    this.sound.roll(0);
    this.phase = { name: 'aim' };
    this.inbox = [];
    this.view.rig.follow(false);
    this.showGame(false);
    this.hud.toast.hidden = true;
  }

  private endMatch(): void {
    this.stopBots?.();
    this.stopBots = undefined;
    if (!this.match) return;
    this.match = undefined;
    this.layTable();
  }

  // --- online ---------------------------------------------------------------------------

  /** Follows a room link in the address bar. */
  private readLink(): void {
    const code = readCode(location.hash);
    if (!location.hash.includes('room=') || !code || code === this.online?.code) return;
    if (this.online) this.leave();
    this.joining = { ...this.joining, code, message: '' };
    const saved = loadHost()?.code === code;
    if (saved || this.joining.name) {
      void this.enterRoom(this.joining.name, code);
    }
    this.menus.show('online', 'main');
  }

  private onlineScreen(): HTMLElement {
    const saved = this.joining.busy ? undefined : loadHost()?.code;
    return onlinePanel(
      { ...this.joining, saved },
      {
        create: (name) => void this.enterRoom(name, saved),
        join: (name, code) => void this.enterRoom(name, code),
        back: () => {
          this.online?.leave();
          this.closeRoom();
          this.menus.dismiss();
        },
      },
    );
  }

  /** Opens a new room without a code, goes back to our own, or joins someone else's. */
  private async enterRoom(typed: string, code?: string): Promise<void> {
    if (this.joining.busy) return;
    const name = typed.trim() || 'Player';
    saveName(name);
    this.joining = { ...this.joining, name, code: code ?? '', busy: true, message: 'Connecting…' };
    this.menus.redraw('online');
    const saved = loadHost();
    const own = code !== undefined && saved?.code === code;
    const hosting = (code === undefined || own) && (await holdHost());
    if (!this.joining.busy) return;
    if (code === undefined && !hosting) {
      this.joining = {
        ...this.joining,
        busy: false,
        message: 'This browser is already hosting a room in another tab.',
      };
      this.menus.redraw('online');
      return;
    }
    const events = {
      room: (r: RoomView) => this.onRoom(r),
      snap: (snap: Snapshot) => this.inbox.push({ snap }),
      play: (play: Play) => this.inbox.push({ play }),
      aim: this.remote.set.bind(this.remote),
      chat: (from: string, text: string) => this.chat.add(from, text),
      react: (from: string, n: number) => this.chat.react(from, n),
      link: (s: LinkState) => this.onLink(s),
      ended: (text: string) => this.roomEnded(text),
    };
    this.endMatch();
    this.online = hosting
      ? Online.host(name, events, own ? saved : undefined, {
          aimHelp: this.settings.aimHelp,
          cloth: this.settings.cloth,
        })
      : Online.join(code!, name, events);
  }

  private onRoom(r: RoomView): void {
    if (this.joining.busy) {
      this.joining = { ...this.joining, busy: false, message: '' };
      history.replaceState(null, '', `#room=${r.code}`);
    }
    if (r.players) this.seatPlayers();
    else {
      if (this.match || this.playing) {
        this.stopGame();
        this.endMatch();
      }
      this.inbox = [];
      if (this.menus.screen === 'lobby') this.menus.redraw('lobby');
      else if (!this.menus.inside('lobby')) this.menus.show('lobby');
      this.chat.show(true, true);
    }
    this.applySettings();
    this.dirty = true;
  }

  private lobbyScreen(): HTMLElement {
    const { online } = this;
    if (!online?.room) return this.onlineScreen();
    const status =
      this.link.s === 'open'
        ? ''
        : this.link.s === 'failed'
          ? LINK_TEXT[this.link.why]
          : online.isHost
            ? 'Opening the room. Friends can join in a moment…'
            : 'Waiting for the host to come back…';
    return lobbyPanel(online.room, online.you, status, {
      setup: (setup) => online.send({ t: 'setup', setup }),
      addBot: (seat, level) => online.send({ t: 'bot', seat, level }),
      sit: (seat, person) => online.send({ t: 'seat', seat, ...(person ? { person } : {}) }),
      start: () => online.send({ t: 'start' }),
      rules: () => this.menus.showRules(online.room!.setup.game, undefined, 'lobby'),
      settings: () => this.menus.show('settings', 'lobby'),
      leave: () => this.leave(),
    });
  }

  private onLink(s: LinkState): void {
    this.link = s;
    // A guest whose first attempts failed is not in the room at all.
    if (s.s === 'failed' && !this.online?.isHost) return this.roomEnded(LINK_TEXT[s.why]);
    this.seatPlayers();
    this.menus.redraw('lobby');
    this.dirty = true;
  }

  private roomEnded(message: string): void {
    const { code } = this.online ?? { code: '' };
    this.online?.leave();
    this.closeRoom();
    this.stopGame();
    this.joining = { ...this.joining, code: isCode(code) ? code : '', message };
    this.menus.show('online', 'main');
  }

  private closeRoom(): void {
    this.joining = { ...this.joining, busy: false, message: '', code: '' };
    if (!this.online) return;
    this.online = undefined;
    releaseHost();
    this.link = { s: 'connecting' };
    this.remote.clear();
    this.chat.show(false);
    this.asking = undefined;
    this.endMatch();
    if (location.hash) history.replaceState(null, '', location.pathname + location.search);
    this.applySettings();
  }

  /** Puts the people of the room on the seats of the match. */
  private seatPlayers(): void {
    const { online, match } = this;
    const room = online?.room;
    if (!online || !room?.players || !match) return;
    const person = (id: string | null) => room.people.find((p) => p.id === id);
    match.names = room.players.map((id) => person(id)?.name ?? 'Empty seat');
    match.mine = online.seat >= 0 ? [online.seat] : [];
    match.paused =
      (!online.isHost && this.link.s !== 'open') ||
      room.players.some((id) => !person(id)?.connected);
    this.dirty = true;
  }

  private get roomContext(): RoomContext | undefined {
    const { online } = this;
    const players = online?.room?.players;
    if (!online?.room || !players) return undefined;
    const { people } = online.room;
    const seat = players.findIndex((id) => !people.find((p) => p.id === id)?.connected);
    return {
      isHost: online.isHost,
      hostLost: !online.isHost && this.link.s !== 'open',
      watching: online.seat < 0,
      bots: players.flatMap((id, seat) => {
        const p = people.find((q) => q.id === id);
        return p?.bot ? [{ seat, name: p.name }] : [];
      }),
      ...(seat < 0
        ? {}
        : { missing: { seat, name: people.find((p) => p.id === players[seat])?.name } }),
    };
  }

  /** Deals with news from the host (or our own engine) once the table is still. */
  private readInbox(): void {
    while (this.phase.name === 'aim') {
      const news = this.inbox.shift();
      if (!news) return;
      if ('snap' in news) this.take(news.snap);
      else if (this.inbox.some((n) => 'play' in n)) this.take(news.play.after);
      else this.showPlay(news.play);
    }
  }

  private take(snap: Snapshot): void {
    const { online } = this;
    const game = snap.match.config.game;
    if (online && (!this.match || this.match.state.config.game !== game)) {
      this.match = new MatchSession(snap, {
        shoot: (r) => online.shoot(r),
        act: (a) => online.act(a),
      });
      this.seatPlayers();
      this.layTable();
      this.chat.show(true);
      this.enterGame();
      this.announceOpening();
      return;
    }
    const m = this.match;
    if (!m) return;
    const before = m.state;
    const { seat, chalk } = m;
    const changed = m.load(snap);
    if (!changed && m.seat === seat && m.chalk > chalk) this.showChalking();
    if (changed) {
      this.settle(before);
      this.asking = undefined;
      this.sender.reset();
      this.announceOpening();
    }
    this.dirty = true;
  }

  private showPlay(p: Play): void {
    const m = this.match;
    if (!m) return this.take(p.after);
    const outcome = playShot(m.table, p.before, { shot: p.shot, chalk: p.chalk, seed: p.seed });
    const { x, y } = p.before.find((b) => b.id === 0)!;
    this.dragged = undefined;
    this.view.balls.show(p.before);
    this.start({
      before: p.before,
      shot: p.shot,
      outcome,
      from: { x, y },
      done: () => {
        if (m.seat === p.seat && !m.isMine) this.aim.angle = p.shot.angle;
        const before = m.state;
        m.load(p.after);
        this.settle(before);
        if (m.mine.includes(p.seat)) this.noteBreak(breakAfter(before, m.state));
        this.sender.reset();
        this.aim.reset();
        if (m.opening) this.squareUp();
        const v = m.verdict!;
        this.hud.say(v.message, 5000, () => this.openRules(v.rule));
      },
    });
  }

  /** Counts finished frames and matches, and claps for them. */
  private settle(before: MatchState): void {
    const m = this.match!;
    if (m.state.frame.phase === 'over' && before.frame.phase !== 'over') {
      this.sound.play('applause', m.state.winner === undefined ? 0.5 : 0.9);
    }
    const now = new Date().toISOString();
    this.keep(record(this.stats, before, m.state, m.mine, m.names, now));
  }

  private noteBreak(points: number): void {
    if (points > this.stats.highBreak) this.keep({ ...this.stats, highBreak: points });
  }

  private keep(s: Stats): void {
    if (s === this.stats) return;
    this.stats = s;
    saveStats(s);
  }

  private statsScreen(): HTMLElement {
    // Another tab may have added something.
    this.stats = loadStats();
    return statsPanel(this.stats, {
      clearStats: () => {
        this.keep(noStats());
        this.menus.redraw('stats');
      },
      clearAll: () => {
        clearAll();
        location.reload();
      },
      back: () => this.menus.dismiss(),
    });
  }

  /** Says who starts a new rack and points the cue at it. */
  private announceOpening(): void {
    const m = this.match;
    if (!m?.opening) return;
    this.squareUp();
    this.hud.say(
      `${m.names[m.seat]} ${m.state.frame.game === 'snooker' ? 'plays first' : 'breaks'}`,
    );
  }

  private change(s: Partial<Settings>): void {
    this.settings = { ...this.settings, ...s };
    saveSettings(this.settings);
    this.applySettings();
    this.dirty = true;
  }

  private applySettings(): void {
    const s = this.settings;
    this.view.table.setCloth(this.cloth);
    this.view.cue.setStyle(CUES[s.cue]);
    this.view.rig.reducedMotion = s.reducedMotion;
    this.view.setLabels(s.ballLabels);
    this.sound.setVolumes(s);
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
    });
  }

  /** Shows the balls of a new rack and squares up the aim. */
  private layTable(): void {
    const ids = this.session.balls.map((b) => b.id);
    this.view.setTable(this.session.table, ids, this.cloth);
    this.squareUp();
  }

  private squareUp(): void {
    const cue = this.cueSpot;
    this.aim.angle = Math.atan2(-cue.y, this.session.table.halfL / 2 - cue.x);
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

  private request(a: Action): void {
    this.act((m) => m.link.act(a));
  }

  private answer(yes: boolean): void {
    const what = this.asking;
    this.act((m) => {
      this.asking = undefined;
      if (yes && what) m.link.act({ k: 'ask', what }, m.myTeam);
    });
  }

  /** Calls and nominations: a click on a ball or pocket. */
  private pick(x: number, y: number): boolean {
    const m = this.match;
    if (!m?.mayNominate || this.phase.name !== 'aim') return false;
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
    this.edit(() => {
      this.session.applyChalk();
      // In a match everybody sees it once the host has passed it on.
      if (!this.match) this.showChalking();
    });
  }

  private showChalking(): void {
    this.chalking = 0;
    this.sound.play('chalk', 0.5);
  }

  private grabbable(x: number, y: number): number | undefined {
    if (this.phase.name !== 'aim') return undefined;
    if (this.match && !this.match.inHand) return undefined;
    const id = this.view.ballAt(x, y);
    return id === 0 || this.editing ? id : undefined;
  }

  private hover(x: number, y: number): void {
    let cursor = this.grabbable(x, y) === undefined ? '' : 'grab';
    if (!cursor && this.match?.mayNominate && this.phase.name === 'aim') {
      const id = this.view.ballAt(x, y);
      const hit =
        id === undefined
          ? this.match.needsCall && this.view.pocketAt(x, y) !== undefined
          : this.match.callable(id);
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
    if (this.match) {
      this.match.sent = true;
      this.match.link.shoot({ shot, call: this.match.call, cue: { x, y } });
      this.dirty = true;
      return;
    }
    const before = this.practice.balls;
    const outcome = this.practice.shoot(shot, newSeed());
    this.start({
      before,
      shot,
      outcome,
      from: { x, y },
      done: () => this.practiceVerdict(before, shot, outcome),
    });
  }

  private start(m: Motion): void {
    this.phase = { name: 'strike', t: 0, pull: 0, m };
    this.predictor.cancel();
    this.view.lines.clear();
    this.pots = [];
    this.highlight();
    this.view.rig.follow(true);
    this.dirty = true;
  }

  private practiceVerdict(before: Ball[], shot: Shot, outcome: ShotOutcome): void {
    const { rack, table } = this.practice;
    const fouls = practiceFouls(rack, before, reportShot(table, before, shot, outcome));
    if (!fouls.length) return;
    const text = `Foul: ${fouls.map((f) => f.text).join(' ')}`;
    this.hud.say(text, 4000, () => this.openRules(fouls[0]!.rule));
  }

  // --- frame --------------------------------------------------------------------------

  /** Plays what happened since the last picture. */
  private hear(p: Phase & { name: 'roll' }, data: Float64Array, dt: number): void {
    const { events } = p.m.outcome;
    for (let n = 0; p.heard < events.length && events[p.heard]!.t <= p.play.time; p.heard++) {
      if (n++ < 10) this.sound.event(events[p.heard]!);
    }
    let fastest = 0;
    if (p.last && dt > 0) {
      for (let i = 0; i < data.length; i += 6) {
        const d = Math.hypot(data[i]! - p.last[i]!, data[i + 1]! - p.last[i + 1]!);
        fastest = Math.max(fastest, d / dt);
      }
    }
    p.last = data;
    this.sound.roll(p.play.done ? 0 : fastest);
  }

  private readonly frame = (now: number): void => {
    requestAnimationFrame(this.frame);
    const dt = Math.min(0.1, Math.max(0, (now - this.last) / 1000));
    this.last = now;
    this.controls.update(dt);

    this.readInbox();

    const p = this.phase;
    const other = this.otherAim(dt);
    let cue = other?.cue ?? this.cueSpot;
    let from = cue;
    let angle = other?.shot.angle ?? this.aim.angle;
    if (p.name !== 'aim') {
      from = p.m.from;
      angle = p.m.shot.angle;
    }
    if (p.name === 'strike') {
      cue = from;
      p.t += dt;
      const reach = 0.05 + 0.22 * p.m.shot.power;
      p.pull =
        p.t < PULL_TIME
          ? reach * Math.sin((p.t / PULL_TIME) * (Math.PI / 2))
          : reach * Math.max(0, 1 - (p.t - PULL_TIME) / PUSH_TIME);
      if (p.t >= STRIKE_TIME) {
        const { outcome } = p.m;
        this.phase = {
          name: 'roll',
          play: new Playback(outcome.frames, outcome.duration),
          m: p.m,
          heard: 0,
          last: undefined,
        };
        this.sound.play(outcome.miscue ? 'miscue' : 'strike', 0.25 + 0.75 * p.m.shot.power);
        if (outcome.miscue) this.hud.say('Miscue');
        this.dirty = true;
      }
    } else if (p.name === 'roll') {
      const data = p.play.advance(dt);
      this.hear(p, data, dt);
      this.view.balls.animate(p.m.before, data, dt);
      const i = p.m.before.findIndex((b) => b.id === 0);
      cue = { x: data[i * 6]!, y: data[i * 6 + 1]! };
      if (p.play.done) {
        this.phase = { name: 'aim' };
        this.view.rig.follow(false);
        this.dirty = true;
        p.m.done();
      }
    }
    if (this.dirty) this.refresh();
    if (other && this.phase.name === 'aim') this.view.balls.place(0, other.cue.x, other.cue.y);
    this.streamAim(now);
    if (this.chalking !== undefined) {
      this.chalking += dt;
      if (this.chalking > CHALK_TIME || this.phase.name !== 'aim') this.chalking = undefined;
    }
    this.poseCue(other);
    this.view.rig.update(dt, cue, from, angle);
    this.view.render();
  };

  /** What the player at the table is lining up, when it is not us. */
  private otherAim(dt: number): AimPose | undefined {
    const m = this.match;
    if (!m?.aiming || m.isMine || !this.session.ball(0)) return undefined;
    return (
      this.remote.step(m.seat, dt) ?? {
        shot: { angle: this.aim.angle, power: 0, side: 0, top: 0, elevation: 0 },
        cue: this.cueSpot,
      }
    );
  }

  private streamAim(now: number): void {
    const { online, match } = this;
    if (!online || !match?.canPlay || this.phase.name !== 'aim') return;
    const { x, y } = this.dragged?.id === 0 ? this.dragged : this.cueSpot;
    const pose = { shot: this.aim.shot(), cue: { x, y } };
    this.sender.offer(now, pose, (p) => online.send({ t: 'aim', pose: p }));
  }

  private refresh(): void {
    this.dirty = false;
    const { session, aim, view } = this;
    const aiming = this.phase.name === 'aim';
    this.hud.update(aim, session.chalk);
    view.cue.setChalk(session.chalk);
    if (this.match && aiming) this.match.suggest(aim.angle);
    if (this.match) this.matchPanel.update(this.match, !aiming);
    else this.panel.update(this.practice, this.editing, !aiming, (id) => this.addBall(id));
    this.view.setBoard(this.board);
    this.choices.update(
      this.playing ? this.match : undefined,
      !aiming,
      this.asking,
      this.roomContext,
    );
    this.updateHint(aiming);
    Object.assign(document.body.dataset, {
      phase: this.phase.name,
      aim: aim.angle.toFixed(6),
      view: view.rig.mode,
      turn: !this.match ? '' : this.match.canPlay ? 'mine' : 'theirs',
      table: this.match?.fingerprint ?? '',
    });
    if (!aiming) return;
    if (!this.dragged) view.balls.show(session.balls);
    const level = this.aimHelp;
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

  /** What the scoreboard on the wall shows. */
  private get board(): Board {
    const m = this.match;
    if (!m) return { title: this.playing ? 'Practice' : 'Last Frame', rows: [] };
    const { config, score, frame } = m.state;
    const { snooker } = frame;
    return {
      title: GAMES.find(([g]) => g === config.game)![1].replace(' (3 players)', ''),
      rows: config.teams.map((_, t) => ({
        name: m.teamName(t),
        score: snooker ? `${snooker.points[t]} (${score[t]})` : String(score[t]),
        turn: m.aiming && frame.team === t,
      })),
    };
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
    const touching =
      f.game === 'snooker' ? touchingBalls(this.session.table, this.session.balls) : [];
    const parts = [
      ...(touching.length
        ? [`Touching ball: the ${colourName(touching[0]!)}. Play away from it.`]
        : []),
      ...(f.snooker?.freeBall ? ['Free ball: you may name any ball.'] : []),
      ...(f.placement === 'd' ? ['Drag the cue ball anywhere inside the D.'] : []),
      ...(warn ? ['Two fouls in a row: a third loses the frame.'] : []),
      ...(f.placement === 'anywhere' ? ['Ball in hand: drag the cue ball.'] : []),
      ...(f.placement === 'kitchen' ? ['Drag the cue ball anywhere behind the head string.'] : []),
    ];
    this.hud.hint(parts.join(' ') || undefined, warn);
  }

  private poseCue(other: AimPose | undefined): void {
    const p = this.phase;
    const cue = this.view.cue;
    cue.group.visible =
      this.playing &&
      (p.name === 'strike' ||
        (p.name === 'aim' &&
          !this.editing &&
          !this.dragged &&
          (!this.match || this.match.canPlay || !!other)));
    if (!cue.group.visible) return;
    const shot = p.name === 'strike' ? p.m.shot : (other?.shot ?? this.aim);
    const from = p.name === 'strike' ? p.m.from : (other?.cue ?? this.cueSpot);
    const { halfL, halfW, spec } = this.session.table;
    const [dx, dy] = [-Math.cos(shot.angle), -Math.sin(shot.angle)];
    const toX = Math.abs(dx) < 1e-6 ? Infinity : (Math.sign(dx) * halfL - from.x) / dx;
    const toY = Math.abs(dy) < 1e-6 ? Infinity : (Math.sign(dy) * halfW - from.y) / dy;
    const busy = this.chalking === undefined ? undefined : this.chalking / CHALK_TIME;
    cue.showChalking(busy);
    // The cue comes back from the ball while the tip is chalked.
    const away = busy === undefined ? 0 : 0.09 * Math.sin(Math.PI * busy) ** 0.5;
    const pull = p.name === 'strike' ? p.pull : 0.012 + 0.12 * shot.power + away;
    cue.pose(from, shot, spec.ballRadius, pull, {
      distance: Math.min(toX, toY),
      height: this.view.table.railTop,
    });
  }
}
