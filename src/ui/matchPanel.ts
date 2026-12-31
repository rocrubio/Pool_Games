import type { Ask } from '../game/matchCore';
import type { MatchSession } from '../game/matchSession';
import { ballColour } from '../render/textures';
import { ballsOf, groupName } from '../rules/cutthroat';
import { groupOf } from '../rules/eightBall';
import { lowestBall } from '../rules/nineBall';
import { colourName, pointsLeft } from '../rules/snooker';
import type { ChoiceId, On, RuleId, Team } from '../rules/types';
import { LEVEL_NAMES, LEVELS, type Level } from '../bots/level';
import { h } from './dom';

export interface MatchActions {
  safety(): void;
  pushOut(): void;
  spotNearest(): void;
  claim(): void;
  ask(what: Ask): void;
  rules(rule?: RuleId): void;
}

const chip = (id: number): HTMLElement => {
  const el = h('i', { class: id > 8 ? 'chip stripe' : 'chip', title: `Ball ${id}` }, `${id}`);
  el.style.setProperty('--ball', ballColour('pool', id));
  return el;
};

const NAMES = {
  '8-ball': '8-ball',
  '9-ball': '9-ball',
  cutthroat: 'Cutthroat',
  snooker: 'Snooker',
} as const;

export const lengthName = (game: keyof typeof NAMES, bestOf: number): string => {
  if (game !== 'cutthroat') return bestOf === 1 ? '1 frame' : `Best of ${bestOf}`;
  const n = (bestOf + 1) / 2;
  return `First to ${n}`;
};

const onText = (on: On): string =>
  on === 'red' ? 'a red' : on === 'colour' ? 'any colour' : `the ${colourName(on)}`;

/** Score, turn, groups, calls and the last referee message. */
export class MatchPanel {
  readonly el: HTMLElement;
  private readonly title = h('h2');
  private readonly teams = h('div', { class: 'teams' });
  private readonly info = h('p', { class: 'note', id: 'snooker' });
  private readonly call = h('p', { class: 'call', id: 'call' });
  private readonly safety: HTMLButtonElement;
  private readonly push: HTMLButtonElement;
  private readonly spot: HTMLButtonElement;
  private readonly claim: HTMLButtonElement;
  private readonly rerack: HTMLButtonElement;
  private readonly concede: HTMLButtonElement;
  private readonly concedeFrame: HTMLButtonElement;
  private readonly last = h('p', { class: 'note', id: 'last' });
  private readonly why: HTMLButtonElement;
  private rule: RuleId | undefined;

  constructor(on: MatchActions) {
    this.safety = h('button', { click: on.safety, id: 'safety', title: 'S' }, 'Safety');
    this.push = h('button', { click: on.pushOut, id: 'push-out' }, 'Push-out');
    this.spot = h('button', { click: on.spotNearest, id: 'spot' });
    this.claim = h('button', { click: on.claim, id: 'claim' }, 'Claim the frame');
    this.rerack = h('button', { click: () => on.ask('rerack') }, 'Re-rack');
    this.concede = h('button', { click: () => on.ask('concede') }, 'Concede');
    this.concedeFrame = h('button', { click: () => on.ask('concede-frame') }, 'Concede the frame');
    this.why = h('button', { class: 'link', click: () => on.rules(this.rule) }, 'Why?');
    this.el = h(
      'section',
      { class: 'panel practice', 'aria-label': 'Match', hidden: true },
      this.title,
      this.teams,
      this.info,
      this.call,
      this.safety,
      this.push,
      this.spot,
      this.claim,
      h('div', {}, this.last, this.why),
      this.concedeFrame,
      h('div', { class: 'row' }, this.rerack, this.concede),
    );
  }

  update(m: MatchSession, busy: boolean): void {
    const { state } = m;
    const { frame, config } = state;
    const over = state.winner !== undefined;
    const reds = config.reds !== undefined && config.reds !== 15 ? `, ${config.reds} reds` : '';
    const length = lengthName(config.game, config.bestOf);
    this.title.textContent =
      NAMES[config.game] + reds + (config.bestOf === 1 ? '' : `, ${length.toLowerCase()}`);
    this.teams.replaceChildren(...config.teams.map((_, t) => this.team(m, t)));

    const k = frame.snooker;
    const nine = frame.game === '9-ball' && frame.phase === 'play';
    this.info.hidden = !(k || nine) || frame.phase === 'over';
    if (nine) {
      const left = state.balls.filter((b) => b.state === 'on' && b.id > 0).length;
      this.info.textContent = `On: the ${lowestBall(state.balls)} · ${left} balls left`;
    }
    if (k) {
      const parts = [`Break ${k.visit}`, `${pointsLeft(k.on, state.balls)} left`];
      this.info.textContent = `${parts.join(' · ')} · On: ${onText(k.on)}`;
    }

    const ready = !busy && m.canPlay;
    const { call } = m;
    this.call.hidden = !ready || (!m.needsCall && !m.mayNominate);
    this.call.textContent = callText(m);
    this.safety.hidden = !ready || !m.needsCall;
    this.safety.setAttribute('aria-pressed', String(!!call.safety));
    this.push.hidden = !ready || !frame.pushOutAllowed;
    this.push.setAttribute('aria-pressed', String(!!call.pushOut));
    this.spot.hidden = !ready || m.spotOffer === undefined;
    this.spot.textContent = `Spot the ${m.spotOffer}`;
    this.claim.hidden = !ready || !m.canClaim;
    const still = busy || over || m.paused || !!m.vote || m.myTeam < 0;
    this.concedeFrame.hidden = still || !m.canConcedeFrame;
    this.rerack.disabled = still || frame.phase === 'over';
    this.concede.disabled = still || !!frame.gone?.includes(m.myTeam);
    this.rerack.hidden = this.concede.hidden = m.myTeam < 0;

    this.rule = m.verdict?.rule;
    this.last.textContent =
      m.verdict?.message ??
      (k ? 'The first shot is played from the D.' : 'Break from behind the head string.');
    this.why.hidden = !m.verdict;
  }

  private team(m: MatchSession, t: Team): HTMLElement {
    const { frame, score, config, winner } = m.state;
    const active = winner === undefined && frame.phase !== 'over';
    const names = config.teams[t]!.map((seat) =>
      h('span', { class: active && seat === m.seat ? 'name turn' : 'name' }, m.names[seat] ?? ''),
    );
    const el = h(
      'div',
      { class: 'team', 'data-score': score[t] },
      h('div', {}, ...names),
      h('b', { title: 'Frames won' }, String(score[t])),
    );
    const k = frame.snooker;
    if (k) el.append(h('div', { class: 'points', title: 'Points' }, `${k.points[t]} points`));
    const chips = (label: string, ids: number[]): void =>
      el.append(h('div', { class: 'chips', 'aria-label': label }, ...ids.map(chip)));
    const group = frame.groups?.[t];
    if (group) {
      const left = m.state.balls.filter(
        (b) => b.state === 'on' && b.id > 0 && b.id !== 8 && groupOf(b.id) === group,
      );
      chips(`${group} left`, left.length ? left.map((b) => b.id) : [8]);
    }
    if (frame.game === 'cutthroat') {
      const left = ballsOf(frame, m.state.balls, t).map((b) => b.id);
      if (left.length) chips(`${groupName(frame, t)} left`, left);
      else {
        const text = frame.gone?.includes(t) ? 'Conceded' : 'Out, unless a foul brings a ball back';
        el.append(h('div', { class: 'note out' }, text));
      }
    }
    const n = frame.fouls[t]!;
    if (n > 0 && frame.game === '9-ball') {
      el.append(h('div', { class: 'warn' }, n === 1 ? '1 foul' : `${n} fouls in a row`));
    }
    return el;
  }
}

function callText(m: MatchSession): string {
  const { ball, pocket, safety } = m.call;
  const k = m.state.frame.snooker;
  if (k?.on === 'colour') {
    return ball === undefined
      ? 'Aim at a colour or click it'
      : `Playing the ${colourName(ball)}. Click another colour to change.`;
  }
  if (k) {
    return ball === undefined
      ? `Free ball: aim at any ball or click it, or play ${onText(k.on)}`
      : `Free ball: the ${colourName(ball)}`;
  }
  if (safety) return 'Safety called';
  if (ball === undefined) return 'Call: click a ball';
  return `Call: the ${ball}${pocket === undefined ? ', click a pocket' : ` in the ${pocketName(pocket)}`}`;
}

/** Seen from above with the breaking end on the left. */
export const pocketName = (id: number): string =>
  ['top left', 'top side', 'top right', 'bottom right', 'bottom side', 'bottom left'][id]! +
  ' pocket';

const CHOICES: Record<ChoiceId, string> = {
  accept: 'Play the table as it is',
  'break-self': 'Rack and break',
  'break-again': 'Rack, same player breaks again',
  'spot-continue': 'Spot the 8 and play on',
  'spot-kitchen': 'Spot the 8, ball in hand behind the line',
  kitchen: 'Ball in hand behind the line',
  play: 'I shoot',
  'hand-back': 'Hand it back',
  'play-again': 'They shoot again',
  replace: 'Put the balls back, they shoot again',
  'cue-anywhere': 'I shoot, cue ball in hand anywhere',
};

export interface ChoiceActions {
  choose(id: ChoiceId): void;
  nextFrame(): void;
  swap(t: Team): void;
  rematch(): void;
  setup(): void;
  leave(): void;
  answer(yes: boolean): void;
  vote(yes: boolean): void;
  freeSeat(seat: number): void;
  takeSeat(seat: number): void;
  addBot(seat: number, level: Level): void;
}

/** What only exists in a room. */
export interface RoomContext {
  isHost: boolean;
  /** The line to the host is down. */
  hostLost: boolean;
  /** First seat without a connected player. */
  missing?: { seat: number; name: string | undefined };
  watching: boolean;
  /** Seats played by the computer. */
  bots: { seat: number; name: string }[];
}

type Content = [string, [string, () => void][]];

/** Decisions between shots: options after a break, confirmations, end of a frame. */
export class ChoiceBar {
  readonly el = h('section', { class: 'panel choice', 'aria-label': 'Decision', hidden: true });
  private key = '';

  constructor(private readonly on: ChoiceActions) {}

  update(
    m: MatchSession | undefined,
    busy: boolean,
    asking: Ask | undefined,
    room?: RoomContext,
  ): void {
    const content =
      m && ((room && this.trouble(room)) ?? (busy ? undefined : this.content(m, asking, room)));
    this.el.hidden = !content;
    if (!content) {
      this.key = '';
      return;
    }
    const [title, buttons] = content;
    // Rebuild only when something changed, so a click is never lost.
    const key = title + buttons.map(([t]) => t).join('|');
    if (key === this.key) return;
    this.key = key;
    this.el.replaceChildren(
      h('p', {}, title),
      h(
        'div',
        { class: 'row' },
        ...buttons.map(([text, f], i) =>
          h('button', { click: f, class: i ? '' : 'primary' }, text),
        ),
      ),
    );
  }

  private trouble(r: RoomContext): Content | undefined {
    const { on } = this;
    if (r.hostLost) {
      return ['Waiting for the host to come back. You will rejoin by yourself.', []];
    }
    if (!r.missing) return undefined;
    const { seat, name } = r.missing;
    const lobby: [string, () => void] = ['Back to the lobby', on.setup];
    const bots = LEVELS.map((level): [string, () => void] => [
      `Computer plays (${LEVEL_NAMES[level]})`,
      () => on.addBot(seat, level),
    ]);
    if (name !== undefined) {
      return [
        `${name} lost the connection. The match goes on when they are back.`,
        r.isHost ? [...bots, ['Free their seat', () => on.freeSeat(seat)], lobby] : [],
      ];
    }
    return [
      'A seat is empty. Someone who is watching can take it.',
      [
        ...(r.watching ? [['Take the seat', () => on.takeSeat(seat)] as [string, () => void]] : []),
        ...(r.isHost ? [...bots, lobby] : []),
      ],
    ];
  }

  private content(
    m: MatchSession,
    asking: Ask | undefined,
    room: RoomContext | undefined,
  ): Content | undefined {
    const { on } = this;
    const { frame, winner, score, config } = m.state;
    const who = m.names[m.seat] ?? '';
    if (m.vote) {
      const what =
        m.vote.what === 'rerack'
          ? 'to rack again'
          : `for ${m.teamName(m.vote.team)} to concede the ${m.vote.what === 'concede' ? 'match' : 'frame'}`;
      if (!m.mustAnswer) {
        const names = m.vote.waiting.map((s) => m.names[s]).join(', ');
        return [`Proposal ${what}. Waiting for ${names}.`, []];
      }
      return [
        `Proposal ${what}. Do you agree?`,
        [
          ['Yes, agree', () => on.vote(true)],
          ['No, play on', () => on.vote(false)],
        ],
      ];
    }
    if (winner !== undefined) {
      const rest = score.filter((_, t) => t !== winner).join('–');
      const text = `${m.teamName(winner)} won the match, ${score[winner]}–${rest}.`;
      if (room) {
        return room.isHost
          ? [
              text,
              [
                ['Rematch', on.rematch],
                ['Back to the lobby', on.setup],
              ],
            ]
          : [`${text} The host decides what comes next.`, []];
      }
      return [
        text,
        [
          ['Rematch', on.rematch],
          ['Change game', on.setup],
          ['Main menu', on.leave],
        ],
      ];
    }
    if (asking === 'rerack') {
      return [
        room ? 'Ask everyone to rack again?' : 'Does everyone agree to rack again?',
        [
          [room ? 'Yes, ask' : 'Yes, re-rack', () => on.answer(true)],
          ['No, play on', () => on.answer(false)],
        ],
      ];
    }
    if (asking) {
      const what = asking === 'concede' ? 'match' : 'frame';
      const pair = config.teams[m.myTeam]!.length > 1;
      return [
        pair && !room
          ? `${m.teamName(m.myTeam)}: do you both agree to concede the ${what}?`
          : `${room ? 'Do you want' : `${m.teamName(m.myTeam)}, do you want`} to concede the ${what}?`,
        [
          ['Yes, concede', () => on.answer(true)],
          ['No, play on', () => on.answer(false)],
        ],
      ];
    }
    if (frame.phase === 'over') {
      const text = `${m.teamName(frame.winner!)} won the frame.`;
      if (room?.watching) {
        const take = room.bots.map(({ seat, name }): [string, () => void] => [
          `Take the seat of ${name}`,
          () => on.takeSeat(seat),
        ]);
        const alone = room.isHost && room.bots.length === m.names.length;
        return [
          text,
          [...(alone ? [['Next frame', on.nextFrame] as [string, () => void]] : []), ...take],
        ];
      }
      const swaps = config.teams
        .map((seats, t) => ({ seats, t }))
        .filter(({ seats }) => seats.length > 1 && seats.some((s) => m.mine.includes(s)))
        .map(({ t }): [string, () => void] => [`Swap order: ${m.teamName(t)}`, () => on.swap(t)]);
      return [text, [['Next frame', on.nextFrame], ...swaps]];
    }
    if (frame.phase === 'choice') {
      if (!m.isMine) return [`${who} is choosing what to do.`, []];
      return [
        `${who}, what do you want to do?`,
        frame.choice!.options.map((id) => [CHOICES[id], () => on.choose(id)]),
      ];
    }
    return undefined;
  }
}
