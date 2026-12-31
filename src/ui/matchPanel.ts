import type { MatchSession } from '../game/matchSession';
import { ballColour } from '../render/textures';
import { groupOf } from '../rules/eightBall';
import type { ChoiceId, RuleId, Team } from '../rules/types';
import { h } from './dom';

export interface MatchActions {
  safety(): void;
  pushOut(): void;
  spotNearest(): void;
  ask(what: 'rerack' | 'concede'): void;
  rules(rule?: RuleId): void;
}

const chip = (id: number): HTMLElement => {
  const el = h('i', { class: id > 8 ? 'chip stripe' : 'chip', title: `Ball ${id}` }, `${id}`);
  el.style.setProperty('--ball', ballColour('pool', id));
  return el;
};

/** Score, turn, groups, calls and the last referee message. */
export class MatchPanel {
  readonly el: HTMLElement;
  private readonly title = h('h2');
  private readonly teams = h('div', { class: 'teams' });
  private readonly call = h('p', { class: 'call', id: 'call' });
  private readonly safety: HTMLButtonElement;
  private readonly push: HTMLButtonElement;
  private readonly spot: HTMLButtonElement;
  private readonly rerack: HTMLButtonElement;
  private readonly concede: HTMLButtonElement;
  private readonly last = h('p', { class: 'note', id: 'last' });
  private readonly why: HTMLButtonElement;
  private rule: RuleId | undefined;

  constructor(on: MatchActions) {
    this.safety = h('button', { click: on.safety, id: 'safety', title: 'S' }, 'Safety');
    this.push = h('button', { click: on.pushOut, id: 'push-out' }, 'Push-out');
    this.spot = h('button', { click: on.spotNearest, id: 'spot' });
    this.rerack = h('button', { click: () => on.ask('rerack') }, 'Re-rack');
    this.concede = h('button', { click: () => on.ask('concede') }, 'Concede');
    this.why = h('button', { class: 'link', click: () => on.rules(this.rule) }, 'Why?');
    this.el = h(
      'section',
      { class: 'panel practice', 'aria-label': 'Match', hidden: true },
      this.title,
      this.teams,
      this.call,
      this.safety,
      this.push,
      this.spot,
      h('div', {}, this.last, this.why),
      h('div', { class: 'row' }, this.rerack, this.concede),
    );
  }

  update(m: MatchSession, busy: boolean): void {
    const { state } = m;
    const { frame, config } = state;
    this.title.textContent =
      config.bestOf === 1 ? config.game : `${config.game}, best of ${config.bestOf}`;
    this.teams.replaceChildren(...([0, 1] as const).map((t) => this.team(m, t)));

    const ready = !busy && m.canPlay;
    const { call } = m;
    this.call.hidden = !ready || !m.needsCall;
    this.call.textContent = call.safety
      ? 'Safety called'
      : call.ball === undefined
        ? 'Call: click a ball'
        : `Call: the ${call.ball}${call.pocket === undefined ? ', click a pocket' : ` in the ${pocketName(call.pocket)}`}`;
    this.safety.hidden = !ready || !m.needsCall;
    this.safety.setAttribute('aria-pressed', String(!!call.safety));
    this.push.hidden = !ready || !frame.pushOutAllowed;
    this.push.setAttribute('aria-pressed', String(!!call.pushOut));
    this.spot.hidden = !ready || m.spotOffer === undefined;
    this.spot.textContent = `Spot the ${m.spotOffer}`;
    this.rerack.disabled = busy || frame.phase === 'over' || state.winner !== undefined;
    this.concede.disabled = busy || state.winner !== undefined;

    this.rule = m.verdict?.rule;
    this.last.textContent = m.verdict?.message ?? 'Break from behind the head string.';
    this.why.hidden = !m.verdict;
  }

  private team(m: MatchSession, t: Team): HTMLElement {
    const { frame, score, config, winner } = m.state;
    const active = winner === undefined && frame.phase !== 'over';
    const names = config.teams[t].map((seat) =>
      h('span', { class: active && seat === m.seat ? 'name turn' : 'name' }, m.names[seat]!),
    );
    const el = h(
      'div',
      { class: 'team', 'data-score': score[t] },
      h('div', {}, ...names),
      h('b', {}, String(score[t])),
    );
    const group = frame.groups?.[t];
    if (group) {
      const left = m.balls.filter(
        (b) => b.state === 'on' && b.id > 0 && b.id !== 8 && groupOf(b.id) === group,
      );
      const show = left.length ? left.map((b) => chip(b.id)) : [chip(8)];
      el.append(h('div', { class: 'chips', 'aria-label': `${group} left` }, ...show));
    }
    const n = frame.fouls[t];
    if (n > 0 && frame.game === '9-ball') {
      el.append(h('div', { class: 'warn' }, n === 1 ? '1 foul' : `${n} fouls in a row`));
    }
    return el;
  }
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
};

export interface ChoiceActions {
  choose(id: ChoiceId): void;
  nextFrame(): void;
  swap(t: Team): void;
  rematch(): void;
  setup(): void;
  leave(): void;
  answer(yes: boolean): void;
}

/** Decisions between shots: options after a break, confirmations, end of a frame. */
export class ChoiceBar {
  readonly el = h('section', { class: 'panel choice', 'aria-label': 'Decision', hidden: true });
  private key = '';

  constructor(private readonly on: ChoiceActions) {}

  update(
    m: MatchSession | undefined,
    busy: boolean,
    asking: 'rerack' | 'concede' | undefined,
  ): void {
    const content = m && !busy ? this.content(m, asking) : undefined;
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

  private content(
    m: MatchSession,
    asking: 'rerack' | 'concede' | undefined,
  ): [string, [string, () => void][]] | undefined {
    const { on } = this;
    const { frame, winner, score, config } = m.state;
    const who = m.names[m.seat]!;
    if (winner !== undefined) {
      return [
        `${m.teamName(winner)} won the match, ${score[winner]}–${score[winner === 0 ? 1 : 0]}.`,
        [
          ['Rematch', on.rematch],
          ['Change game', on.setup],
          ['Main menu', on.leave],
        ],
      ];
    }
    if (asking === 'rerack') {
      return [
        'Does everyone agree to rack again?',
        [
          ['Yes, re-rack', () => on.answer(true)],
          ['No, play on', () => on.answer(false)],
        ],
      ];
    }
    if (asking === 'concede') {
      const team = m.teamName(frame.choice?.team ?? frame.team);
      return [
        config.teams[frame.choice?.team ?? frame.team].length > 1
          ? `${team}: do you both agree to concede the match?`
          : `${team}: concede the match?`,
        [
          ['Yes, concede', () => on.answer(true)],
          ['No, play on', () => on.answer(false)],
        ],
      ];
    }
    if (frame.phase === 'over') {
      const swaps = ([0, 1] as const)
        .filter((t) => config.teams[t].length > 1)
        .map((t): [string, () => void] => [`Swap order: ${m.teamName(t)}`, () => on.swap(t)]);
      return [
        `${m.teamName(frame.winner!)} won the frame.`,
        [['Next frame', on.nextFrame], ...swaps],
      ];
    }
    if (frame.phase === 'choice') {
      return [
        `${who}, what do you want to do?`,
        frame.choice!.options.map((id) => [CHOICES[id], () => on.choose(id)]),
      ];
    }
    return undefined;
  }
}
