import { newSeed } from '../net/roomMatch';
import { Vector3 } from 'three';
import type { AimPose } from '../net/protocol';
import { practiceFouls } from '../rules/practiceFouls';
import { isDoubleHit, reportShot, touchingBalls } from '../rules/report';
import { baulkLine } from '../rules/snookerSight';
import { colourName } from '../rules/snooker';
import type { Game, RuleId } from '../rules/types';
import type { MatchState } from '../rules/match';
import type { RackKind } from '../rules/racks';
import { ActionRow } from '../ui/actions';
import { Badges } from '../ui/badges';
import { barPanel } from '../ui/barPanel';
import { bookPanel, WINS_TO_COLLECT } from '../ui/bookPanel';
import { ChatBox } from '../ui/chat';
import { cueName, cuePanel } from '../ui/cuePanel';
import { Decisions } from '../ui/decisions';
import { cap, does, h, keys } from '../ui/dom';
import { helpPanel } from '../ui/helpPanel';
import { Hub } from '../ui/hub';
import { noticePanel } from '../ui/noticePanel';
import { KeyHints, Messages, ShotHud, type Note } from '../ui/hud';
import { jukeboxPanel, recordName } from '../ui/jukeboxPanel';
import {
  botsIn,
  gameName,
  loadSetup,
  saveSetup,
  seatNames,
  withGame,
  toConfig,
  type SetupChoice,
} from '../ui/matchSetup';
import { openingEnds } from '../ui/opening';
import { pausePanel } from '../ui/pausePanel';
import { Picker } from '../ui/picker';
import { rulesPanel } from '../ui/rulesPanel';
import { Screens, type Screen } from '../ui/screens';
import { settingsPanel } from '../ui/settingsPanel';
import { youPanel } from '../ui/youPanel';
import { Sound } from '../audio/sound';
import { DartsCore } from '../darts/match';
import { FoosballMatch } from '../foosball/match';
import { DartsMatch } from '../net/dartsMatch';
import { FoosMatch } from '../net/foosMatch';
import type { MatchIo } from '../net/roomMatch';
import { isSide, sidesFor, type SideKind } from '../net/side';
import type { Holder } from '../render/room/grips';
import { SidePicker } from '../ui/sidePicker';
import { loadSide, mySeat, saveSide, sideBots, sideNames, type SideChoice } from '../ui/sideSetup';
import { DartsGame } from './side/darts';
import { FoosballGame } from './side/foosball';
import { dropSide, keepSide, keptSideSummary, takeKeptSide, worthKeeping } from './side/kept';
import type { KeptSide } from './side/kept';
import { localTable, type LocalTable } from './side/localTable';
import type { SideGame, SideLink, SidePerson, SidePort, SideWho } from './side/types';
import { wakeBrain, workerBrain } from '../bots/brain';
import type { Level } from '../bots/level';
import type { AvatarLook } from '../characters/look';
import { AimState } from '../input/aim';
import { Controls } from '../input/controls';
import { loadName, saveName } from '../net/store';
import { playShot, type ShotOutcome } from '../physics/shot';
import type { Ball, Shot } from '../physics/types';
import type { Station } from '../render/station';
import type { Board } from '../render/textures';
import { View } from '../render/view';
import { AimGuide } from './aimGuide';
import { ballOn, practiceBallOn } from './ballOn';
import { blurFor, drinkOf, Drinking, feeling, type DrinkId } from './drinks';
import { Drunkmeter } from '../ui/drunkmeter';
import { ARRIVALS, ARM, freeSpot } from '../render/room/plan';
import { Company } from './company';
import type { Action, Ask, Play, Snapshot } from './matchCore';
import { dropGame, keptGame, leaveGame, takeKept } from './keptGames';
import { localMatch, MatchSession } from './matchSession';
import { PracticeSession } from './practice';
import { AimSender, RemoteAim } from './remoteAim';
import { Roam } from './roam';
import { isGame, RoomClient } from './roomClient';
import { clothFor, loadSettings, saveSettings, type Settings } from './settings';
import { restPull, ShotPlayer, type Motion, type Point } from './shotPlayer';
import {
  breakAfter,
  clearAll,
  loadStats,
  noStats,
  record,
  recordSide,
  saveStats,
  type Stats,
} from './stats';
import { TablePointer } from './tablePointer';
import { uiSound, type UiSound } from './uiSounds';
import { loadYou, saveYou } from './you';

const DEGREES_PER_NOTCH = 3;
const CHALK_TIME = 0.7;
/** Longest step for cameras and keys, and for shots, which only skip ahead in a recording. */
const LONGEST_STEP = 0.1;
const LONGEST_SKIP = 0.5;
/** Metres from one footfall to the next. */
const STEP = 0.68;
/** Seconds between sips while X stays down. */
const NEXT_SIP = 0.55;
/** From this level on walking sways. */
const SWAY_FROM = 0.6;

const LOOK = new Vector3();

/** What arrives from the host while the balls may still be rolling. */
type News = { play: Play } | { snap: Snapshot };

/** "Foul. You hit nothing. Ball in hand." becomes a title and the rest. */
function split(message: string): [title: string, text: string] {
  const at = /[.:] /.exec(message)?.index;
  return at === undefined
    ? [message.replace(/\.$/, ''), '']
    : [message.slice(0, at), cap(message.slice(at + 2))];
}

export class App {
  private settings: Settings = loadSettings();
  private readonly sound = new Sound();
  private stats: Stats = loadStats();
  private readonly practice = new PracticeSession('8-ball', newSeed());
  private match: MatchSession | undefined;
  /** The match on this computer, with what is needed to keep it. */
  private local: { id: string; setup: SetupChoice; of: ReturnType<typeof localMatch> } | undefined;
  private setup: SetupChoice = loadSetup();
  private sideSetup: SideChoice = loadSide();
  /** Darts or foosball while it is being chosen. */
  private picking: SideKind | undefined;
  /** The match of darts or foosball that is on, and the authority if it is on this computer. */
  private side: SideGame | undefined;
  private sideLocal:
    { id: string; setup: SideChoice; table: LocalTable<DartsMatch | FoosMatch> } | undefined;
  /** The regular on each seat of the match on this computer. */
  private seated: (Level | undefined)[] = [];
  private asking: Ask | undefined;
  private inbox: News[] = [];
  private readonly remote = new RemoteAim();
  private readonly sender = new AimSender();
  private readonly aim = new AimState();
  private readonly view: View;
  private readonly guide: AimGuide;
  private readonly player: ShotPlayer;
  private readonly pointer: TablePointer;
  private readonly controls: Controls;
  private readonly room: RoomClient;
  private readonly screens: Screens;
  private readonly hub: Hub;
  private readonly roam: Roam;
  private readonly company: Company;
  private readonly chat: ChatBox;
  private readonly hud: ShotHud;
  private readonly messages = new Messages();
  private readonly hints = new KeyHints();
  private readonly badges = new Badges();
  private readonly actions: ActionRow;
  private readonly decisions: Decisions;
  /** The same, for a player who drops out of darts or foosball. */
  private readonly sideAway: Decisions;
  private readonly table: HTMLElement;
  private playing = false;
  private editing = false;
  private dirty = true;
  /** Seconds since somebody started chalking. */
  private chalking: number | undefined;
  private last = 0;
  private lastSound = 0;
  private appliedQuality: Settings['quality'] | undefined;
  private fingerprint: { of: MatchState; text: string } | undefined;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly ui: HTMLElement,
  ) {
    this.view = new View(canvas, this.session.table, clothFor(this.settings.cloth, '8-ball'));
    this.guide = new AimGuide(this.view);
    this.player = new ShotPlayer(this.view, this.sound, {
      struck: (m) => {
        if (m.outcome.miscue) this.messages.say('Miscue', 'The tip slipped off the ball');
        this.dirty = true;
      },
      still: () => {
        this.view.rig.follow(false);
        this.dirty = true;
      },
    });
    this.pointer = new TablePointer(canvas, this.view, {
      match: () => this.match,
      practice: this.practice,
      resting: () => this.player.resting,
      editing: () => this.editing,
      edit: (f) => this.edit(f),
      placed: () => this.play('place'),
    });
    this.chat = new ChatBox({
      say: (text) => this.room.online?.send({ t: 'chat', text }),
      react: (n) => this.room.online?.send({ t: 'react', n }),
    });
    this.room = new RoomClient(
      {
        settings: () => this.settings,
        match: () => this.match,
        hasMatch: () => !!this.match || !!this.side,
        sideMatch: (kind, who) => this.sideMatch(kind, who),
        sideNews: (m) => this.side?.receive(m),
        inGame: () => this.playing,
        news: (n) => this.inbox.push(n),
        forgetNews: () => (this.inbox = []),
        stopGame: () => this.stopGame(),
        stepAway: () => this.stepAway(),
        enterMatch: () => this.enterGame(),
        // A room's darts or foosball ends with the room's match, whatever ended it.
        endMatch: () => {
          this.endMatch();
          this.endSide();
        },
        leave: () => this.leave(),
        arrive: (i) => {
          const at = ARRIVALS[i];
          // Only whoever has not set off yet.
          if (at && !this.roam.walker.walked) this.roam.walker.place(at.x, at.z, at.turn);
        },
        changed: () => {
          this.applySettings();
          this.placeOpponents();
          this.showNear(this.roam.near);
          this.dirty = true;
        },
      },
      () => this.screens,
      this.chat,
      this.remote,
    );
    this.hud = new ShotHud(
      (side, top) => this.edit(() => this.aim.setTip(side, top)),
      () => this.applyChalk(),
    );
    this.actions = this.makeActions();
    this.decisions = this.makeDecisions();
    this.sideAway = this.makeDecisions();
    this.hub = new Hub({
      go: (place) => this.go(place),
      take: () => void this.takeGlass(),
      hint: (place) => {
        if (place) this.play('hover');
        this.view.hint(place);
      },
    });
    this.roam = this.makeRoam();
    this.company = new Company(this.view, this.room);
    this.screens = new Screens(
      this.makeScreens(),
      (screen) => this.screenShown(screen),
      (screen) => screen === 'hub' || screen === 'lobby',
    );
    this.table = this.makeTable();
    ui.append(
      this.table,
      this.hub.tag,
      this.screens.el,
      this.meter.el,
      this.chat.el,
      this.room.bar.el,
    );
    this.listen();
    this.controls = this.makeControls();

    this.view.setYou(loadYou());
    this.applySettings();
    this.rack('8-ball');
    this.showGame(false);
    this.screens.show('hub');
    this.room.readLink();
    openingEnds();
    requestAnimationFrame(this.frame);
    // The slow part waits until the hub has been painted.
    requestAnimationFrame(() =>
      window.setTimeout(() => {
        this.view.dress();
        wakeBrain();
      }),
    );
  }

  // --- building the interface -----------------------------------------------------------

  private makeTable(): HTMLElement {
    return h(
      'div',
      { class: 'table' },
      this.badges.el,
      this.messages.banner,
      this.decisions.el,
      h(
        'div',
        { class: 'deck' },
        h('div', { class: 'deck-left' }, this.messages.el, this.hud.el),
        h('div', { class: 'deck-middle' }, this.actions.more, this.actions.el, this.hints.el),
        h(
          'div',
          { class: 'deck-right' },
          this.actions.opener,
          h('button', { class: 'opener', click: () => this.pause() }, keys('Esc'), 'Pause'),
        ),
      ),
    );
  }

  private makeActions(): ActionRow {
    return new ActionRow({
      safety: () => this.edit(() => this.match?.toggleSafety()),
      pushOut: () => this.edit(() => this.match?.togglePushOut()),
      spotNearest: () => this.edit(() => this.match?.link.act({ k: 'spot' })),
      claim: () => this.edit(() => this.match?.link.act({ k: 'claim' })),
      ask: (what) => {
        this.actions.toggle(false);
        this.act(() => (this.asking = what));
      },
      rules: (rule) => this.openRules(rule),
      view: () => this.nextView(),
      hints: () => this.toggleHints(),
      undo: () => this.edit(() => this.practice.undo()),
      redo: () => this.edit(() => this.practice.redo()),
      toggleEdit: () => this.edit(() => (this.editing = !this.editing)),
      resetRack: () => this.rack(this.practice.rack),
      rack: (kind) => {
        this.rack(kind);
        this.view.enter(kind);
      },
      aimHelp: (aimHelp) => this.change({ aimHelp }),
      add: (id) =>
        this.edit(() => {
          if (!this.practice.add(id, 0, 0)) this.messages.say('No room for that ball');
        }),
    });
  }

  private makeDecisions(): Decisions {
    const either = (inRoom: () => void, alone: () => void) => () => {
      if (this.room.online) inRoom();
      else alone();
    };
    return new Decisions({
      choose: (id) => this.request({ k: 'choose', id }),
      nextFrame: () => this.request({ k: 'next' }),
      swap: (t) => this.act((m) => m.link.act({ k: 'swap' }, t)),
      rematch: either(
        () => this.room.ready(true),
        () => this.startMatch(),
      ),
      setup: either(
        () => this.room.leaveTable(),
        () => this.pickAgain(),
      ),
      leave: () => this.leave(),
      answer: (yes) => this.answer(yes),
      vote: (yes) => this.request({ k: 'answer', yes }),
      freeSeat: (seat) => this.room.online?.send({ t: 'free', seat }),
      takeSeat: (seat) => this.room.online?.send({ t: 'seat', seat }),
      addBot: (seat, level) => this.room.online?.send({ t: 'bot', seat, level }),
    });
  }

  private makeScreens(): Record<Screen, () => HTMLElement> {
    const done = (): void => this.back();
    const change = (s: Partial<Settings>): void => this.change(s);
    return {
      hub: () => {
        const { musicMuted, music, record: id, cue } = this.settings;
        return this.hub.draw({
          record: musicMuted || !music ? 'Off' : recordName(id),
          book: `${this.stats.beaten.length} of ${WINS_TO_COLLECT} wins`,
          cue: cueName(cue),
        });
      },
      notice: () =>
        noticePanel({
          settings: () => this.screens.show('settings', 'notice'),
          help: () => this.screens.show('help', 'notice'),
          room: this.room.room ? () => void this.room.visit('online') : undefined,
          back: done,
        }),
      pick: () => {
        if (this.picking) return this.sidePick(this.picking);
        const { setup } = this;
        const you = { look: loadYou(), name: loadName() };
        const picker = new Picker(
          setup,
          { aimHelp: this.settings.aimHelp, you, kept: keptGame(setup.game) },
          {
            you: () => this.screens.show('you', 'pick'),
            resume: () => this.resume(setup.game),
            drop: () => {
              dropGame(setup.game);
              this.screens.redraw('pick');
            },
            change: (c) => {
              const moved = c.game !== this.setup.game;
              saveSetup((this.setup = c));
              // The other game of the purple table: its balls, and what was left of it.
              if (!moved) return;
              this.rack(c.game);
              this.station = c.game;
              this.screens.redraw('pick');
            },
            aimHelp: (aimHelp) => change({ aimHelp }),
            start: () => this.startMatch(),
            online: () => {
              const { game, bestOf, reds } = this.setup;
              this.room.wanted = { game, bestOf, reds };
              this.screens.show('online', 'pick');
            },
            practise: () => this.startPractice(),
            rules: () => this.screens.showRules(this.setup.game, undefined, 'pick'),
            back: done,
            sound: (kind) => this.play(kind),
          },
        );
        return picker.el;
      },
      online: () => this.room.joinScreen(),
      lobby: () => this.room.lobbyScreen(),
      jukebox: () => jukeboxPanel(this.settings, (s) => this.changeAndRedraw(s, 'jukebox'), done),
      stats: () => this.bookScreen(),
      cue: () => cuePanel(this.settings.cue, (cue) => this.changeAndRedraw({ cue }, 'cue'), done),
      bar: () => this.barScreen(),
      you: () => this.youScreen(),
      settings: () => settingsPanel(this.settings, change, done),
      help: () =>
        helpPanel(
          this.side?.kind ?? this.picking ?? this.game,
          (game) => this.screens.showRules(game, undefined, 'help'),
          done,
        ),
      rules: () => rulesPanel(this.screens.page.tab, this.screens.page.rule, done),
      pause: () => this.pauseScreen(),
    };
  }

  /** The room is the menu: you walk about in it, and its objects can be used. */
  private makeRoam(): Roam {
    return new Roam(this.canvas, this.view, {
      mode: () =>
        this.playing
          ? undefined
          : this.screens.screen === 'hub'
            ? 'walk'
            : this.screens.screen === 'you'
              ? 'turn'
              : undefined,
      use: (place) => this.go(this.meant(place)!),
      over: (place, x, y) => {
        if (this.screens.screen !== 'hub') return;
        this.hub.over(this.meant(place), x, y);
        this.canvas.style.cursor = place && place !== 'hub' ? 'pointer' : '';
      },
      near: (place) => this.showNear(place),
      take: () => this.takeGlass(),
      sway: () => this.sway(),
    });
  }

  private showNear(place: Station | undefined): void {
    this.hub.near(this.meant(place), this.room.isOn(place) ? 'Watch the game' : undefined);
  }

  /** The purple table stands for whichever of its two games is in play there. */
  private meant(place: Station | undefined): Station | undefined {
    if (this.room.room) return this.room.meant(place);
    return place === '9-ball' ? this.setup.purple : place;
  }

  // --- the bar and the mirror -----------------------------------------------------------

  private barScreen(): HTMLElement {
    return barPanel(this.drinking.hand, this.feeling, {
      order: (id) => this.order(id),
      back: () => this.back(),
    });
  }

  private order(id: DrinkId): void {
    this.drinking.order(id);
    this.view.serve(id);
    window.setTimeout(() => this.sound.play(id === 'beer' ? 'bottle' : 'clink', 0.5), 1900);
    this.screens.redraw('bar');
  }

  /** How far from clear the head is now, from 0 to 1: for whoever aims or throws. */
  get drunkenness(): number {
    return this.drinking.level(performance.now() / 1000);
  }

  /** In the club or at a table with nothing open, but never while the shot is yours. */
  get maySip(): boolean {
    const { screen } = this.screens;
    if (screen) return screen === 'hub';
    if (!this.playing) return false;
    if (this.side) return this.side.maySip;
    const mine = !this.match || this.match.canPlay;
    return !(mine && this.player.resting);
  }

  private sip(): void {
    this.lastSip = performance.now() / 1000;
    if (this.drinking.sip(this.lastSip)) this.sound.play('clink', 0.12);
  }
  private lastSip = 0;
  /** X is held: the rest of the glass follows. */
  private drinkingUp = false;

  /** X drinks, B puts the glass down or picks one up. */
  private drinkKey(e: KeyboardEvent): void {
    if ((e.code !== 'KeyX' && e.code !== 'KeyB') || e.repeat) return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if ((e.target as HTMLElement).matches?.('input, select, textarea')) return;
    const { screen } = this.screens;
    // Keys do nothing while a panel is open.
    if (screen ? screen !== 'hub' : !this.playing) return;
    e.preventDefault();
    if (!this.maySip) {
      return this.say(
        this.side?.kind === 'foosball'
          ? 'Only while play is stopped'
          : this.side
            ? 'Not in your own visit'
            : 'Not while it is your shot',
      );
    }
    if (e.code === 'KeyX') {
      this.drinkingUp = true;
      this.sip();
    } else if (this.drinking.hand) this.putDown();
    else this.takeGlass();
  }

  private putDown(): void {
    const others = this.room.others().flatMap((o) => o.standing);
    const spot = freeSpot(this.roam.walker, [...this.drinking.standing, ...others]);
    if (!spot) return this.say('Nowhere to put it down within reach');
    this.drinking.putDown(spot, performance.now() / 1000);
    this.sound.play('clink', 0.25);
  }

  /** Our glass that stands within reach, the nearest first. */
  private get glassInReach(): number | undefined {
    const { walker } = this.roam;
    const gap = (g: { x: number; z: number }): number => Math.hypot(g.x - walker.x, g.z - walker.z);
    if (this.drinking.hand) return undefined;
    return [...this.drinking.standing].sort((a, b) => gap(a) - gap(b)).find((g) => gap(g) <= ARM)
      ?.key;
  }

  private takeGlass(): boolean {
    const key = this.glassInReach;
    if (key === undefined || !this.maySip) return false;
    this.drinking.pickUp(key);
    this.sound.play('clink', 0.25);
    return true;
  }

  /** One short line wherever we are. */
  private say(text: string): void {
    // At darts and foosball the table's own messages are not on screen.
    if (this.playing && this.side) this.side.say(text);
    else if (this.playing) this.messages.say(text, '', 2000);
    else this.hub.say(text);
  }

  /** Somebody who has had a few drifts a little as they walk. */
  private sway(): number {
    const level = this.drunkenness;
    if (level < SWAY_FROM || this.settings.reducedMotion) return 0;
    const t = performance.now() / 1000;
    return (0.12 + 0.4 * (level - SWAY_FROM)) * (Math.sin(t * 1.7) + 0.4 * Math.sin(t * 3.1));
  }

  /** Keeps the glasses, the gauge and the head up to date, and blurs the picture to match. */
  private drinkUp(now: number): void {
    const { drinking, view } = this;
    if (this.drinkingUp && now - this.lastSip > NEXT_SIP) {
      if (this.maySip && drinking.hand?.sips) this.sip();
      else this.drinkingUp = false;
    }
    drinking.tidy(now);
    const level = drinking.level(now);
    // At foosball the glass stands on the little shelf for the match.
    const shelf = this.playing && this.side instanceof FoosballGame ? this.side.shelf : undefined;
    const held = drinking.hand;
    view.holdGlass(shelf ? undefined : held);
    const there =
      shelf && held
        ? [{ id: held.id, sips: held.sips, key: -1, x: shelf[0], y: shelf[1], z: shelf[2] }]
        : [];
    view.setShelf([
      ...drinking.standing,
      ...this.room.others().flatMap((o) => o.standing),
      ...there,
    ]);
    const { screen } = this.screens;
    this.meter.update(level, drinking.hand, !screen || screen === 'hub' || screen === 'bar');
    const key = screen === 'hub' ? this.glassInReach : undefined;
    const glass = drinking.standing.find((g) => g.key === key);
    this.hub.glass(glass && drinkOf(glass.id).name.toLowerCase());
    const text = feeling(level);
    if (this.feeling.textContent !== text) this.feeling.textContent = text;
    this.feeling.style.setProperty('--level', `${Math.round(level * 100)}%`);

    // Lighter in the club than at a table.
    const pulse = this.settings.reducedMotion ? 1 : 0.78 + 0.22 * Math.sin(now * 1.15);
    const weight = this.playing ? 1 : 0.45;
    const px = (blurFor(level) * weight * pulse * window.innerHeight) / 1080;
    const filter = px < 0.15 ? '' : `blur(${px.toFixed(1)}px)`;
    if (filter === this.blurred) return;
    this.blurred = filter;
    this.canvas.style.filter = filter;
  }
  private blurred = '';
  private readonly drinking = new Drinking();
  private readonly meter = new Drunkmeter();
  private readonly feeling = h('p', { class: 'feeling', role: 'status' });

  /** The mirror shows every choice at once; it only counts once it is done. */
  private youScreen(): HTMLElement {
    let look = loadYou();
    let name = loadName();
    return youPanel(look, name, {
      show: (l) => this.view.showYou((look = l)),
      name: (n) => (name = n),
      done: () => {
        saveYou(look);
        saveName(name);
        this.room.setLook(look);
        this.room.setName(name);
        this.back();
      },
      cancel: () => this.back(),
    });
  }

  private makeControls(): Controls {
    return new Controls(this.canvas, {
      enabled: () => this.playing && !this.side && !this.screens.screen,
      lining: () =>
        this.player.resting && !this.pointer.held && (!this.match || this.match.canPlay),
      aimSpeed: () => this.settings.aimSpeed,
      fineFactor: () => this.settings.fineFactor,
      aim: (degrees) => this.edit(() => this.aim.turn(degrees)),
      power: (change, fine) =>
        this.edit(() => {
          this.aim.addPower(change);
          this.hud.precise = fine;
        }),
      powerRests: () => this.edit(() => this.aim.roundPower()),
      elevation: (n) => this.edit(() => this.aim.raise(n * DEGREES_PER_NOTCH)),
      tip: (dx, dy) =>
        this.edit(() => this.aim.setTip(this.aim.side + dx / 90, this.aim.top - dy / 90)),
      zoom: (n) => this.view.rig.zoom(n),
      orbit: (dx, dy) => this.view.rig.orbit(dx, dy),
      shoot: () => this.shoot(),
      pick: (x, y) => this.pointer.pick(x, y),
      grab: (x, y) => this.pointer.grab(x, y),
      drag: (x, y) => this.pointer.drag(x, y),
      drop: (x, y) => this.pointer.drop(x, y),
      hover: (x, y) => this.pointer.hover(x, y),
      key: (code) => this.key(code),
    });
  }

  /** Everything that is not a control of the game itself. */
  private listen(): void {
    const { canvas, ui } = this;
    ui.addEventListener('click', (e) => {
      const button = (e.target as HTMLElement).closest('button, label');
      // Whatever has a sound of its own has already made it.
      if (button && this.lastSound < e.timeStamp) this.play('select');
      // Keys go back to the table once a button there has done its work.
      if (this.playing && !this.screens.screen) {
        const now = document.activeElement as HTMLElement | null;
        if (now?.matches('button, input[type=radio]')) now.blur();
      }
    });
    canvas.addEventListener('pointerdown', () => this.actions.toggle(false));
    window.addEventListener('keydown', (e) => this.drinkKey(e));
    window.addEventListener('keyup', (e) => {
      if (e.code === 'KeyX') this.drinkingUp = false;
    });
    window.addEventListener('blur', () => (this.drinkingUp = false));
    // Closing the page is leaving the table too.
    window.addEventListener('pagehide', () => {
      this.keepLocal();
      this.keepSideNow();
    });
  }

  // --- moving about the club ------------------------------------------------------------

  private get session(): PracticeSession | MatchSession {
    return this.match ?? this.practice;
  }
  private get game(): RackKind {
    return this.match?.state.config.game ?? this.practice.rack;
  }
  private get levels(): (Level | undefined)[] {
    return this.room.online ? this.room.levels : this.seated;
  }
  private get aimHelp(): Settings['aimHelp'] {
    return this.room.room?.setup.aimHelp ?? this.settings.aimHelp;
  }
  private get cloth(): string {
    return clothFor(this.room.room?.setup.cloth ?? this.settings.cloth, this.game);
  }
  /** Where the cue ball is, or where it will come back if it is off the table. */
  private get cueSpot(): Point {
    const { table } = this.session;
    const x = table.spec.kind === 'snooker' ? baulkLine(table) : -table.halfL / 2;
    return this.session.ball(0) ?? { x, y: 0 };
  }

  private play(what: UiSound): void {
    this.lastSound = performance.now();
    uiSound(this.sound, what);
  }

  /** Something in the room was chosen. */
  private go(place: Station): void {
    this.play('select');
    this.hub.used();
    if (this.room.room && !this.match && isGame(place)) this.rack(place);
    if (this.room.visit(place)) return;
    this.picking = isSide(place) ? place : undefined;
    switch (place) {
      case 'hub':
        return;
      case 'online':
        this.room.wanted = {};
        return this.screens.show('online', 'hub');
      case 'jukebox':
      case 'stats':
      case 'cue':
      case 'bar':
      case 'you':
      case 'notice':
        return this.screens.show(place, 'hub');
      case 'darts':
      case 'foosball':
        return this.screens.show('pick', 'hub');
      default:
        saveSetup((this.setup = withGame(this.setup, place)));
        this.rack(place);
        this.screens.show('pick', 'hub');
    }
  }

  /** The camera goes to the place that belongs to a screen. */
  private screenShown(screen: Screen | undefined): void {
    // Whoever leaves the mirror without "Done" stays as they were.
    if (this.ui.dataset.screen === 'you') this.view.showYou(loadYou());
    this.ui.dataset.screen = screen ?? '';
    this.roam.stop();
    this.hub.over(undefined, 0, 0);
    this.canvas.style.cursor = '';
    this.actions.toggle(false);
    this.dirty = true;
    this.room.shown(screen);
    this.sidePause(screen);
    if (this.playing || !screen) return;
    const station: Station | undefined =
      screen === 'pick'
        ? (this.picking ?? this.setup.game)
        : screen === 'lobby'
          ? this.room.station
          : screen === 'settings' || screen === 'help' || screen === 'rules' || screen === 'pause'
            ? undefined
            : screen;
    if (!station || station === this.station) return;
    this.station = station;
    this.play('whoosh');
    this.view.visit(station);
  }

  /** Where the camera was sent last; undefined while it follows a game. */
  private station: Station | undefined = 'hub';

  private back(): void {
    // In the club with nothing open there is nothing to step back from.
    if (this.screens.screen === 'hub') return;
    this.play('back');
    this.screens.dismiss();
  }

  private pause(): void {
    if (this.playing) this.screens.show('pause');
  }

  private pauseScreen(): HTMLElement {
    if (this.side) return this.sidePauseScreen(this.side);
    const m = this.match;
    const still = !m || !this.player.resting || m.state.winner !== undefined || m.paused;
    const free = !still && !m.vote && m.myTeam >= 0;
    const ask = (what: Ask) => () => {
      this.screens.show(undefined);
      this.act(() => (this.asking = what));
    };
    return pausePanel({
      resume: () => this.screens.show(undefined),
      settings: () => this.screens.show('settings', 'pause'),
      help: () => this.screens.show('help', 'pause'),
      rules: () => this.screens.showRules(this.game, undefined, 'pause'),
      rerack: free && m.state.frame.phase !== 'over' ? ask('rerack') : undefined,
      concede: free && !m.state.frame.gone?.includes(m.myTeam) ? ask('concede') : undefined,
      aside: this.room.online && { text: this.asideText, do: () => this.room.leaveTable() },
      leave: () => this.leave(),
      leaveText: this.keepable ? 'Leave the table, keep the game' : 'Leave the table',
      leaveWarning: this.room.leaveWarning,
    });
  }

  /** A match on this computer that has begun and can go on another time. */
  private get keepable(): boolean {
    return !!this.local && this.local.of.snapshot().match.winner === undefined;
  }

  private get asideText(): string {
    const m = this.match;
    if (!m?.mine.length) return 'Walk about the club';
    return m.state.winner === undefined ? 'Leave the table, keep the game' : 'Leave the table';
  }

  private bookScreen(): HTMLElement {
    // Another tab may have added something.
    this.stats = loadStats();
    return bookPanel(this.stats, {
      clearStats: () => {
        this.keep(noStats());
        this.screens.redraw('stats');
      },
      clearAll: () => {
        clearAll();
        location.reload();
      },
      back: () => this.back(),
    });
  }

  private openRules(rule?: RuleId): void {
    this.screens.showRules(this.game, rule);
  }

  // --- starting and leaving a game ------------------------------------------------------

  private showGame(on: boolean): void {
    this.playing = on;
    this.table.hidden = !on || !!this.side;
    if (this.side) this.side.el.hidden = !on;
    this.sound.setRoom(on ? 'table' : 'hub');
    this.dirty = true;
  }

  private startPractice(): void {
    this.endMatch();
    this.endSide();
    this.enterGame();
  }

  private startMatch(from?: Snapshot, id: string = crypto.randomUUID()): void {
    const c = this.setup;
    this.endSide();
    this.putAway();
    this.editing = false;
    this.asking = undefined;
    this.inbox = [];
    this.remote.clear();
    this.seated = botsIn(c);
    const of = localMatch(
      from ?? toConfig(c),
      seatNames(c),
      this.seated,
      newSeed,
      {
        play: (play) => this.inbox.push({ play }),
        snap: (snap) => this.inbox.push({ snap }),
        aim: (seat, pose) => this.remote.set(seat, pose),
      },
      workerBrain,
    );
    this.local = { id, setup: c, of };
    this.match = of.session;
    this.layTable();
    this.enterGame();
    this.announceOpening();
  }

  /** Goes on with the game of this kind that was left on this computer. */
  resume(game: Game): void {
    const kept = takeKept(game);
    if (!kept) return;
    saveSetup((this.setup = kept.setup));
    this.startMatch(kept.snap, kept.id);
  }

  /** Stops the match on this computer and keeps it, unless it is over. */
  private putAway(): void {
    if (!this.local) return;
    this.local.of.stop();
    this.keepLocal();
    this.local = undefined;
  }

  private keepLocal(): void {
    if (!this.local) return;
    const { id, setup, of } = this.local;
    leaveGame({ id, setup, snap: of.snapshot(), when: Date.now() });
  }

  private enterGame(): void {
    if (this.side) return this.enterSide();
    this.messages.clear();
    this.view.rig.mode = 'aim';
    this.showGame(true);
    this.screens.show(undefined);
    this.station = undefined;
    this.view.enter(this.game);
    this.placeOpponents();
  }

  /** The regulars who play come to the table. */
  private placeOpponents(): void {
    const levels = this.match ? this.levels.filter((l) => l !== undefined) : [];
    const key = levels.join();
    if (key === this.placed) return;
    this.placed = key;
    this.view.setOpponents(levels);
  }
  private placed = '';

  private leave(): void {
    this.room.leave();
    this.stopGame();
    this.endSide();
    this.endMatch();
    this.screens.show('hub');
  }

  private pickAgain(): void {
    this.stopGame();
    this.endMatch();
    this.rack(this.setup.game);
    this.screens.show('pick', 'hub');
  }

  private stopGame(): void {
    this.player.stop();
    this.inbox = [];
    this.view.rig.follow(false);
    this.showGame(false);
    this.messages.clear();
    this.placeOpponents();
  }

  /** Walks away from a table where others play on: the balls keep rolling. */
  private stepAway(): void {
    this.view.rig.follow(false);
    this.showGame(false);
    this.messages.clear();
  }

  private endMatch(): void {
    this.putAway();
    this.asking = undefined;
    if (!this.match) return;
    // The table stays what it was, with a new rack on it.
    this.practice.reset(this.game, newSeed());
    this.match = undefined;
    this.seated = [];
    this.placeOpponents();
    this.layTable();
  }

  // --- darts and foosball ---------------------------------------------------------------

  private sidePick(kind: SideKind): HTMLElement {
    const you = { look: loadYou(), name: loadName() };
    return new SidePicker(
      kind,
      this.sideSetup,
      { you, kept: keptSideSummary(kind) },
      {
        resume: () => this.startSide(kind, takeKeptSide(kind)),
        drop: () => {
          dropSide(kind);
          this.screens.redraw('pick');
        },
        you: () => this.screens.show('you', 'pick'),
        change: (c) => saveSide((this.sideSetup = c)),
        start: () => this.startSide(kind),
        online: () => {
          const { darts, foos } = this.sideSetup;
          this.room.wanted = { game: kind, darts, foos };
          this.screens.show('online', 'pick');
        },
        practise: () => this.startSide(kind, undefined, true),
        rules: () => this.screens.showRules(kind, undefined, 'pick'),
        back: () => this.back(),
        sound: (s) => this.play(s),
      },
    ).el;
  }

  private startSide(kind: SideKind, kept?: KeptSide, practise = false): void {
    const setup = kept?.setup ?? this.sideSetup;
    this.endMatch();
    this.endSide();
    saveSide((this.sideSetup = setup));
    const levels = practise ? [undefined] : sideBots(kind, setup);
    const mine = practise ? 0 : mySeat(kind, setup);
    const n = levels.length;
    const snap = kept?.snap;
    const make = (io: MatchIo): DartsMatch | FoosMatch => {
      const seed = newSeed();
      if (kind === 'darts') {
        const { game, doubleOut, legs, pairs } = setup.darts;
        const core =
          snap?.kind === 'darts'
            ? DartsCore.resume(snap.darts)
            : DartsCore.start(
                practise
                  ? { game: 'practice', doubleOut: true, bestOf: 1, teams: [[0]] }
                  : { game, doubleOut, bestOf: legs, teams: sidesFor(n, pairs) },
                seed,
              );
        return new DartsMatch(core, io);
      }
      const mode = practise ? 'practice' : n === 4 ? '2v2' : '1v1';
      const computer = levels.map(() => false);
      return new FoosMatch(
        snap?.kind === 'foosball'
          ? FoosballMatch.resume(snap.foos, seed)
          : FoosballMatch.start({ mode, ...setup.foos, computer }, seed),
        io,
      );
    };
    const table = localTable(
      make,
      mine,
      levels,
      (m) => this.side?.receive(m),
      () => this.keepSideNow(),
    );
    this.sideLocal = { id: kept?.id ?? crypto.randomUUID(), setup, table };
    const game = this.newSide(kind, table.link);
    const names = sideNames(levels);
    const looks = names.map((_, i) => (i === mine ? loadYou() : undefined));
    game.seat({ names, mine, levels, looks, away: false, agreed: false });
    table.match.greet((m) => game.receive(m));
    this.enterSide();
  }

  private newSide(kind: SideKind, link: SideLink): SideGame {
    const port: SidePort = {
      view: this.view,
      sound: this.sound,
      drunkenness: () => this.drunkenness,
      active: () => this.playing && !!this.side && !this.screens.screen,
      record: (r) => this.keep(recordSide(loadStats(), r, new Date().toISOString())),
      toggleHints: () => this.toggleHints(),
      hints: () => this.settings.hints,
      rematch: () => {
        if (this.room.online) this.room.ready(true);
        else if (this.side) this.startSide(this.side.kind);
      },
      again: () => {
        if (this.room.online) return this.room.endTable();
        const kind = this.side?.kind;
        this.stopGame();
        this.endSide();
        this.picking = kind;
        this.screens.show('pick', 'hub');
      },
      // On a result screen: away from the table only, the room stays.
      leave: () => {
        if (this.room.online) this.room.leaveTable();
        else this.leave();
      },
    };
    this.side = kind === 'darts' ? new DartsGame(link, port) : new FoosballGame(link, port);
    this.side.el.append(this.sideAway.el);
    this.ui.insertBefore(this.side.el, this.screens.el);
    return this.side;
  }

  /** A room's match of darts or foosball: set up at once, whether we sit down or not. */
  private sideMatch(kind: SideKind, who: SideWho): void {
    const online = this.room.online!;
    let game = this.side;
    if (!game || game.kind !== kind || !game.online) {
      if (this.match || this.local) this.endMatch();
      this.endSide();
      game = this.newSide(kind, {
        online: true,
        get foos() {
          return online.foos;
        },
        rtt: () => online.rtt,
        send: (m, at) => {
          // On the host's own computer a key counts from the moment it moved.
          const foos = online.foos;
          if (foos && m.t === 'fin') foos.message(online.seat, m, at);
          else online.send(m);
        },
      });
      // Until we sit down it is only seen across the room.
      game.el.hidden = true;
    }
    game.seat(who);
    this.sideAway.away(this.room.context);
  }

  private enterSide(): void {
    this.messages.clear();
    this.showGame(true);
    this.screens.show(undefined);
    this.station = undefined;
    this.placeOpponents();
    this.side!.enter();
  }

  /** Whoever was played for is no longer at darts or foosball. */
  private endSide(): void {
    const { side, sideLocal } = this;
    if (!side) return;
    this.keepSideNow();
    this.side = this.sideLocal = undefined;
    this.paused = false;
    sideLocal?.table.stop();
    side.dispose();
    this.view.holdRegulars(new Map());
    this.table.hidden = !this.playing;
    this.dirty = true;
  }

  private keepSideNow(): void {
    const local = this.sideLocal;
    if (!local) return;
    const { match } = local.table;
    const snap = match.keep();
    if (!match.over && worthKeeping(snap)) {
      keepSide({ id: local.id, setup: local.setup, snap, when: Date.now() });
    } else if (match.over && takeKeptSide(snap.kind)?.id === local.id) dropSide(snap.kind);
  }

  /** The pause screen stops foosball for everyone and holds the regulars at darts. */
  private sidePause(screen: Screen | undefined): void {
    const on = screen === 'pause' || (this.paused && screen !== undefined);
    if (!this.side || !this.playing || on === this.paused) return;
    this.paused = on;
    this.side.paused(on);
    this.sideLocal?.table.hold(on);
  }
  private paused = false;

  private sidePauseScreen(side: SideGame): HTMLElement {
    const local = this.sideLocal;
    const keeps = local && !local.table.match.over && worthKeeping(local.table.match.keep());
    return pausePanel({
      resume: () => this.screens.show(undefined),
      settings: () => this.screens.show('settings', 'pause'),
      help: () => this.screens.show('help', 'pause'),
      rules: () => this.screens.showRules(side.kind, undefined, 'pause'),
      aside: this.room.online && {
        text: 'Leave the table',
        do: () => this.room.leaveTable(),
      },
      leave: () => this.leave(),
      leaveText: keeps ? 'Leave the table, keep the game' : 'Leave the table',
      leaveWarning: this.room.leaveWarning,
    });
  }

  /** Shows who stands where, and keeps the camera and the score up to date. */
  private sideFrame(now: number, dt: number): readonly SidePerson[] {
    const { side } = this;
    if (!side) return [];
    side.frame(now, dt);
    const people = side.people();
    const levels = this.room.online ? this.room.levels : this.sideLevels;
    const held = new Map<Level, Holder>();
    for (const p of people) {
      const level = levels[p.seat];
      if (level) held.set(level, p);
    }
    this.view.holdRegulars(held);
    return people;
  }

  private get sideLevels(): (Level | undefined)[] {
    const local = this.sideLocal;
    if (!local || local.table.match.players < 2) return [];
    return sideBots(local.table.match.game, local.setup);
  }

  // --- news from the engine or the host -------------------------------------------------

  /** Deals with news once the table is still. */
  private readInbox(): void {
    while (this.player.resting) {
      const news = this.inbox.shift();
      if (!news) return;
      if ('snap' in news) this.take(news.snap);
      else if (this.inbox.some((n) => 'play' in n)) this.take(news.play.after);
      else this.showPlay(news.play);
    }
  }

  private take(snap: Snapshot): void {
    const { online } = this.room;
    const game = snap.match.config.game;
    if (online && (!this.match || this.match.state.config.game !== game)) {
      this.match = new MatchSession(snap, {
        shoot: (r) => online.shoot(r),
        act: (a) => online.act(a),
      });
      this.room.seatPlayers();
      this.layTable();
      if (!this.room.atTable) return;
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
    this.pointer.held = undefined;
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
        this.announce(p.seat);
      },
    });
  }

  /** Says what the referee decided about the last shot. */
  private announce(seat: number): void {
    const m = this.match!;
    const v = m.verdict!;
    const [title, text] = split(v.message);
    if (!v.fouls.length && title !== 'Illegal break') return this.messages.say(title, text, 5000);
    this.messages.foul(title, text, () => this.openRules(v.rule));
    if (!v.fouls.length || m.state.frame.phase === 'over') return;
    const team = (s: number): number => m.state.config.teams.findIndex((t) => t.includes(s));
    this.react((s) => (team(s) === team(seat) ? 'sad' : 'happy'));
  }

  /** The regulars at the table show what they think. */
  private react(mood: (seat: number) => 'happy' | 'sad'): void {
    this.levels.forEach((level, seat) => {
      if (level) this.view.react(level, mood(seat));
    });
  }

  /** Counts finished frames and matches, and claps for them. */
  private settle(before: MatchState): void {
    const m = this.match!;
    const { frame, winner, config } = m.state;
    if (frame.phase === 'over' && before.frame.phase !== 'over') {
      this.sound.play('applause', winner === undefined ? 0.5 : 0.9);
      const won = config.teams[frame.winner ?? winner ?? 0]!;
      if (winner !== undefined) this.sound.play('cheer');
      this.react((s) => (won.includes(s) ? 'happy' : 'sad'));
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

  /** Says who starts a new rack and points the cue at it. */
  private announceOpening(): void {
    const m = this.match;
    if (!m?.opening) return;
    this.squareUp();
    const name = m.names[m.seat]!;
    if (m.state.frame.game !== 'snooker') this.messages.say(does(name, 'break'));
    else this.messages.say(`${does(name, 'play')} first`);
  }

  // --- settings and keys ----------------------------------------------------------------

  private change(s: Partial<Settings>): void {
    this.settings = { ...this.settings, ...s };
    saveSettings(this.settings);
    this.applySettings();
    this.dirty = true;
  }

  private changeAndRedraw(s: Partial<Settings>, screen: Screen): void {
    this.change(s);
    // A slider that is being dragged must stay the same element.
    if (Object.keys(s).join() !== 'music') this.screens.redraw(screen);
  }

  private applySettings(): void {
    const s = this.settings;
    this.view.table.setCloth(this.cloth);
    this.view.cue.setDesign(s.cue);
    this.view.rig.reducedMotion = s.reducedMotion;
    document.body.classList.toggle('calm', s.reducedMotion);
    this.view.setLabels(s.ballLabels);
    this.sound.setVolumes(s);
    this.sound.setRecord(s.record);
    if (this.appliedQuality !== s.quality) this.view.setQuality(s.quality);
    this.appliedQuality = s.quality;
  }

  private nextView(): void {
    const names = { aim: 'Aim view', top: 'Top view', free: 'Free view' };
    this.messages.say(names[this.view.rig.next()], '', 900);
    this.dirty = true;
  }

  private toggleHints(): void {
    this.change({ hints: !this.settings.hints });
  }

  private key(code: string): boolean {
    switch (code) {
      case 'KeyC':
        this.applyChalk();
        return true;
      case 'KeyR':
        this.edit(() => this.aim.reset());
        return true;
      case 'KeyF':
        this.edit(() => this.match?.toggleSafety());
        return true;
      case 'KeyV':
        this.nextView();
        return true;
      case 'KeyH':
        this.toggleHints();
        return true;
      case 'Escape':
        if (this.screens.screen) this.back();
        else if (!this.actions.more.hidden) this.actions.toggle(false);
        else this.pause();
        return true;
      default:
        return false;
    }
  }

  // --- at the table ---------------------------------------------------------------------

  /** Runs a change that is only allowed while lining up. */
  private edit(f: () => void): void {
    if (!this.player.resting || (this.match && !this.match.canPlay)) return;
    f();
    this.dirty = true;
  }

  /** Runs a match action that is allowed whenever the balls are at rest. */
  private act(f: (m: MatchSession) => void): void {
    if (!this.player.resting || !this.match) return;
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

  private rack(kind: RackKind): void {
    this.edit(() => {
      this.practice.reset(kind, newSeed());
      this.layTable();
    });
  }

  /** Shows the balls of a new rack and squares up the aim. */
  private layTable(): void {
    this.view.setRunning(this.match?.state.config.game);
    const ids = this.session.balls.map((b) => b.id);
    this.view.setTable(this.session.table, ids, this.cloth);
    this.view.table.setCloth(this.cloth);
    this.squareUp();
  }

  private squareUp(): void {
    const cue = this.cueSpot;
    this.aim.angle = Math.atan2(-cue.y, this.session.table.halfL / 2 - cue.x);
    this.aim.reset();
    this.dirty = true;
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
    this.play('chalk');
  }

  private shoot(): void {
    if (!this.player.resting || !this.playing || this.pointer.held) return;
    if (this.editing) {
      this.messages.say('Turn off "Move balls" to shoot');
      return;
    }
    if (this.match) {
      if (!this.match.canPlay || this.asking) return;
      const missing = this.match.missing();
      if (missing) {
        this.messages.say(missing);
        return;
      }
    }
    if (this.aim.power <= 0) {
      this.messages.say('Hold W or scroll up for power');
      return;
    }
    const { x, y } = this.session.ball(0)!;
    const shot = this.aim.shot();
    this.hud.remember(shot.power);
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
    this.player.start(m);
    this.guide.clear();
    // Someone who walks about only sees the balls roll.
    if (this.playing) this.view.rig.follow(true);
    this.dirty = true;
  }

  private practiceVerdict(before: Ball[], shot: Shot, outcome: ShotOutcome): void {
    const { rack, table } = this.practice;
    const fouls = practiceFouls(rack, before, reportShot(table, before, shot, outcome));
    if (!fouls.length) return;
    this.messages.foul('Foul', fouls.map((f) => f.text).join(' '), () =>
      this.openRules(fouls[0]!.rule),
    );
  }

  // --- every picture --------------------------------------------------------------------

  private readonly frame = (now: number): void => {
    requestAnimationFrame(this.frame);
    const passed = Math.max(0, (now - this.last) / 1000);
    const dt = Math.min(LONGEST_STEP, passed);
    this.last = now;
    this.controls.update();
    this.roam.update(dt);
    this.footsteps();
    this.drinkUp(now / 1000);
    this.readInbox();

    const other = this.otherAim(dt);
    let cue = other?.cue ?? this.cueSpot;
    let from = cue;
    let angle = other?.shot.angle ?? this.aim.angle;
    const { phase } = this.player;
    if (phase.name !== 'aim') {
      from = phase.m.from;
      angle = phase.m.shot.angle;
      cue = this.player.step(Math.min(LONGEST_SKIP, passed)) ?? cue;
    }
    if (this.dirty) this.refresh();
    if (other && this.player.resting) this.view.balls.place(0, other.cue.x, other.cue.y);
    this.streamAim(now);
    if (this.chalking !== undefined) {
      this.chalking += dt;
      if (this.chalking > CHALK_TIME || !this.player.resting) this.chalking = undefined;
    }
    this.poseCue(other);
    const side = this.sideFrame(now, dt);
    this.company.update({
      side,
      playing: this.playing,
      walker: this.roam.walker,
      glass: this.drinking.hand,
      standing: this.drinking.standing,
      match: this.match,
      shot: { ...from, angle },
    });
    this.view.rig.update(dt, cue, from, angle);
    this.listenFromCamera();
    this.view.render();
  };

  /** A foot comes down where the head is lowest: see the bob of the camera. */
  private footsteps(): void {
    const { walked, speed } = this.roam.walker;
    const steps = Math.floor(walked / STEP);
    if (steps === this.steps) return;
    this.steps = steps;
    this.sound.step(speed);
  }
  private steps = 0;

  /** The ears are where the eyes are. On the table y points the other way than in the room. */
  private listenFromCamera(): void {
    const { position, quaternion } = this.view.rig.camera;
    // Looking straight down, the top of the picture counts as ahead.
    LOOK.set(0, 0, -1).applyQuaternion(quaternion);
    if (Math.hypot(LOOK.x, LOOK.z) < 0.05) LOOK.set(0, 1, 0).applyQuaternion(quaternion);
    this.sound.setListener(position.x, -position.z, Math.atan2(-LOOK.z, LOOK.x));
  }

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
    const { online } = this.room;
    if (!online || !this.match?.canPlay || !this.player.resting) return;
    const { held } = this.pointer;
    const { x, y } = held?.id === 0 ? held : this.cueSpot;
    const pose = { shot: this.aim.shot(), cue: { x, y } };
    this.sender.offer(now, pose, (p) => online.send({ t: 'aim', pose: p }));
  }

  /** Brings the interface and the table up to date. Runs only when something changed. */
  private refresh(): void {
    this.dirty = false;
    const { session, aim, view, match } = this;
    const aiming = this.player.resting;
    if (match && aiming) match.suggest(aim.angle);
    this.hud.update(aim, session.chalk);
    view.cue.setChalk(session.chalk);
    view.setBoard(this.board);
    if (this.playing && !this.side) this.refreshTable(aiming);
    this.markBallOn(aiming);
    Object.assign(document.body.dataset, {
      phase: this.player.phase.name,
      aim: aim.angle.toFixed(6),
      view: view.rig.mode,
      turn: !match ? '' : match.canPlay ? 'mine' : 'theirs',
      table: match ? this.fingerprintOf(match) : '',
    });
    if (!aiming) return;
    if (!this.pointer.held) view.balls.show(session.balls);
    const canPlay = !match || match.canPlay;
    const called = match && !match.call.safety ? match.call : {};
    if (this.playing && !this.side && !this.editing && canPlay) {
      this.guide.show({
        table: session.table,
        balls: session.balls,
        shot: aim.shot(),
        level: this.aimHelp,
        called,
      });
    } else this.guide.clear(called.pocket);
  }

  /** Shows which ball has to be hit, on the cloth and in words, when there is only one. */
  private markBallOn(aiming: boolean): void {
    const { match, session, practice } = this;
    const { table, balls } = session;
    const shown = this.playing && !this.side && aiming && !this.editing && !this.asking;
    const id = !shown
      ? undefined
      : match
        ? ballOn(match.state, match.call)
        : practiceBallOn(practice.rack, balls);
    const mine = !match || match.canPlay;
    const still = this.settings.reducedMotion;
    this.guide.markOn(id === undefined ? undefined : { id, table, balls, calm: !mine, still });
    this.actions.showBallOn(table.spec.kind, id, mine);
  }

  /** The people on the seats. */
  private get looks(): (AvatarLook | undefined)[] {
    const { match } = this;
    if (this.room.online) return this.room.looks;
    if (match?.mine.length !== 1) return [];
    const [seat] = match.mine;
    return match.names.map((_, i) => (i === seat ? loadYou() : undefined));
  }

  private refreshTable(aiming: boolean): void {
    const { match } = this;
    if (match) {
      this.actions.updateMatch(match, !aiming);
      this.badges.update(match, this.levels, this.looks);
    } else {
      this.actions.updatePractice(this.practice, this.editing, !aiming, this.settings.aimHelp);
      this.badges.practice(
        gameName(this.practice.rack),
        this.editing ? 'Drag any ball, or off the table' : 'Drag the cue ball to move it',
      );
    }
    this.decisions.update(match, this.levels, !aiming, this.asking, this.looks, this.room.context);
    const mine = !match || (match.canPlay && !this.asking);
    const now = !aiming ? 'roll' : mine && !this.editing ? 'shot' : 'wait';
    this.table.dataset.now = now;
    this.table.dataset.deciding = String(!this.decisions.el.hidden);
    this.hints.update(
      {
        now,
        spun: this.aim.side !== 0 || this.aim.top !== 0 || this.aim.elevation !== 0,
        inHand: !match || match.inHand,
        online: !!this.room.online,
      },
      this.settings.hints,
    );
    this.messages.stand(aiming ? this.note() : undefined);
  }

  /** Reading the whole match takes a while, so it is done once per state. */
  private fingerprintOf(m: MatchSession): string {
    if (this.fingerprint?.of !== m.state) {
      this.fingerprint = { of: m.state, text: m.fingerprint };
    }
    return this.fingerprint.text;
  }

  /** What the scoreboard on the wall shows. */
  private get board(): Board {
    const m = this.match;
    if (!m) return { title: this.playing ? 'Practice' : 'Last Frame', rows: [] };
    const { config, score, frame } = m.state;
    const { snooker } = frame;
    return {
      title: gameName(config.game),
      rows: config.teams.map((_, t) => ({
        name: m.teamName(t),
        score: snooker ? `${snooker.points[t]} (${score[t]})` : String(score[t]),
        turn: m.aiming && frame.team === t,
      })),
    };
  }

  /** The line at the bottom left that stays for as long as it is true. */
  private note(): Note | undefined {
    const m = this.match;
    if (m && !m.canPlay && m.aiming && !m.isMine && !m.paused && !m.vote) {
      return { title: m.names[m.seat]!, text: 'is at the table' };
    }
    if (m && (!m.canPlay || this.asking)) return undefined;
    if (!this.editing && isDoubleHit(this.session.table, this.session.balls, this.aim)) {
      return {
        title: 'Too close',
        text: 'Straight into that ball is a double hit, a foul',
        warning: true,
      };
    }
    if (!m) return undefined;
    const f = m.state.frame;
    const touching =
      f.game === 'snooker' ? touchingBalls(this.session.table, this.session.balls) : [];
    const inHand = {
      none: undefined,
      d: 'Drag the cue ball anywhere inside the D',
      anywhere: 'Drag the cue ball anywhere',
      kitchen: 'Drag the cue ball anywhere behind the head string',
    }[f.placement];
    const notes: Note[] = [
      ...(f.game === '9-ball' && f.fouls[f.team] === 2
        ? [{ title: 'Two fouls in a row', text: 'A third loses the frame.', warning: true }]
        : []),
      ...(touching.length
        ? [
            {
              title: 'Touching ball',
              text: `It is the ${colourName(touching[0]!)}. Play away from it.`,
            },
          ]
        : []),
      ...(f.snooker?.freeBall ? [{ title: 'Free ball', text: 'You may name any ball.' }] : []),
      ...(inHand ? [{ title: 'Ball in hand', text: inHand }] : []),
    ];
    if (!notes.length) return undefined;
    return {
      title: notes[0]!.title,
      text: notes.map((n) => n.text).join(' '),
      warning: notes.some((n) => n.warning),
    };
  }

  private poseCue(other: AimPose | undefined): void {
    const p = this.player.phase;
    const { pull } = this.player;
    const { cue } = this.view;
    const busy = !!this.pointer.held || this.editing;
    // A friend's shot can be watched from anywhere in the club.
    const seen = this.playing || (!!this.match && this.station !== 'cue');
    const ours = this.playing && (!this.match || this.match.canPlay);
    cue.group.visible =
      seen && (pull !== undefined || (p.name === 'aim' && !busy && (ours || !!other)));
    // Our own hands, and nobody else's: the regulars bring theirs.
    cue.setHands(this.playing && (!this.match || this.match.isMine));
    if (!cue.group.visible) {
      // While the balls roll the view decides how we stand there.
      if (p.name !== 'roll') cue.letGo();
      return;
    }
    const shot = p.name === 'aim' ? (other?.shot ?? this.aim) : p.m.shot;
    const from = p.name === 'aim' ? (other?.cue ?? this.cueSpot) : p.m.from;
    const { halfL, halfW, spec } = this.session.table;
    const [dx, dy] = [-Math.cos(shot.angle), -Math.sin(shot.angle)];
    const toX = Math.abs(dx) < 1e-6 ? Infinity : (Math.sign(dx) * halfL - from.x) / dx;
    const toY = Math.abs(dy) < 1e-6 ? Infinity : (Math.sign(dy) * halfW - from.y) / dy;
    const chalk = this.chalking === undefined ? undefined : this.chalking / CHALK_TIME;
    cue.showChalking(chalk);
    // The cue comes back from the ball while the tip is chalked.
    const away = chalk === undefined ? 0 : 0.09 * Math.sin(Math.PI * chalk) ** 0.5;
    cue.pose(from, shot, spec.ballRadius, pull ?? restPull(shot.power) + away, {
      distance: Math.min(toX, toY),
      height: this.view.table.railTop,
    });
  }
}
