/* What is written over the foosball table: the score, who plays what, the keys and the news. */
import type { FoosEvent, FoosState } from '../foosball/match';
import type { SideWho } from '../game/side/types';
import { foosSeat } from '../net/side';
import { h, keys, reels, title } from './dom';
import { listOf } from './roomWords';

export interface FoosHudActions {
  resume(): void;
  rematch(): void;
  again(): void;
  leave(): void;
}

const HALVES = { all: 'All four bars', defence: 'Defence', attack: 'Attack' };
const BARS: [string[], string, string][] = [
  [['Q', 'W', 'E'], 'Keeper', 'defence'],
  [['U', 'I', 'O'], 'Defence', 'defence'],
  [['A', 'S', 'D'], 'Midfield', 'attack'],
  [['J', 'K', 'L'], 'Attack', 'attack'],
];

export class FoosHud {
  private readonly top = h('div', { class: 'side-score foos-score cab' });
  private readonly news = h('p', { class: 'side-news', role: 'status', id: 'foos-news' });
  private readonly big = h('div', { class: 'side-big', id: 'foos-big', hidden: true });
  private readonly hints = h('div', { class: 'side-hints', 'aria-label': 'Keys' });
  private readonly result = h('section', { class: 'side-result cab arch', hidden: true });
  readonly el = h(
    'div',
    { class: 'side-hud foos-hud' },
    this.top,
    this.big,
    this.result,
    h('div', { class: 'side-bottom' }, this.news, this.hints),
  );
  private drawn: Record<string, string> = {};
  private timer = 0;

  constructor(private readonly on: FoosHudActions) {}

  private once(part: string, value: unknown): boolean {
    const text = JSON.stringify(value);
    if (this.drawn[part] === text) return false;
    this.drawn[part] = text;
    return true;
  }

  say(text: string, ms = 2400): void {
    this.news.textContent = text;
    window.clearTimeout(this.timer);
    this.timer = window.setTimeout(() => (this.news.textContent = ''), ms);
  }

  event(e: FoosEvent, names: string[], at: number): void {
    const side = (s: number | undefined): string =>
      s === undefined ? '' : listOf(namesOf(names, s));
    if (e.type === 'goal') this.say(`Goal! ${side(e.side)}`);
    else if (e.type === 'game') this.say(`Game to ${side(e.side)}`, 3800);
    else if (e.type === 'dead') {
      this.say(e.reason === 'off' ? 'Off the table: a new ball' : 'Dead ball: a new one');
    } else if (e.type === 'swap') this.say(`${side(e.side)}: halves swapped`);
    else if (e.type === 'kickoff') this.say(`${side(e.side)} to kick off`);
    else if (e.type === 'roll' && at >= 0) this.say('Kick-off');
  }

  update(s: Omit<FoosState, 'sim'>, who: SideWho, at: number, hints: boolean): void {
    const me = s.seats[at];
    const practice = s.config.mode === 'practice';
    const n = s.seats.length;
    const name = (i: number): string => who.names[foosSeat(i, n)] ?? '';
    const sides = [0, 1].map((side) =>
      s.seats.flatMap((seat, i) =>
        seat.side === side ? [{ name: name(i), half: seat.half, you: i === at }] : [],
      ),
    );
    if (this.once('top', [sides, s.goals, s.games, s.config, s.asks])) {
      const team = (side: 0 | 1): HTMLElement =>
        h(
          'div',
          { class: `team side-${side}` },
          ...sides[side]!.map((p) =>
            h('p', {}, h('b', {}, p.name), h('small', {}, HALVES[p.half])),
          ),
        );
      this.top.replaceChildren(
        ...(practice
          ? [h('p', {}, h('b', {}, 'Practice'), h('small', {}, 'The other side is lifted away'))]
          : [
              team(0),
              h('span', { class: 'goals', id: 'foos-goals-0' }, reels(s.goals[0])),
              h(
                'div',
                { class: 'middle' },
                h('small', {}, `To ${s.config.goals}`),
                ...(s.config.games > 1
                  ? [h('b', { id: 'foos-games' }, `${s.games[0]} – ${s.games[1]}`)]
                  : []),
              ),
              h('span', { class: 'goals', id: 'foos-goals-1' }, reels(s.goals[1])),
              team(1),
            ]),
      );
    }
    this.bigLine(s, who, at);
    const roles = me?.half ?? 'all';
    if (this.once('hints', [hints, roles, s.config.mode, at >= 0])) {
      const row = (k: string[], text: string): HTMLElement => h('span', {}, keys(...k), text);
      this.hints.hidden = !hints;
      this.hints.replaceChildren(
        ...(at < 0
          ? [row(['Drag'], 'Look around')]
          : [
              h(
                'div',
                { class: 'bars' },
                ...BARS.filter(([, , half]) => roles === 'all' || half === roles).map(([k, text]) =>
                  row(k, text),
                ),
              ),
              h(
                'div',
                {},
                row(['Shift'], 'Finer'),
                row(['Space'], 'Tilt, with a shoot key'),
                ...(s.config.mode === '2v2' ? [row(['T'], 'Swap')] : []),
                ...(practice ? [row(['R'], 'New ball')] : []),
                row(['Esc'], 'Pause'),
                row(['H'], 'Hide keys'),
              ),
            ]),
      );
    }
    this.end(s, who);
  }

  /** What stands across the middle while play is stopped. */
  private bigLine(s: Omit<FoosState, 'sim'>, who: SideWho, at: number): void {
    const n = s.seats.length;
    const name = (i: number): string => who.names[foosSeat(i, n)] ?? '';
    const count = s.countdown > 0 ? Math.ceil(s.countdown) : 0;
    const swap = s.asks.findIndex(Boolean);
    let text = '';
    if (s.phase === 'over') text = '';
    else if (who.away) text = 'Waiting for a player to come back';
    else if (count) text = String(count);
    // A regular never asks for a pause: it was the host who only watches.
    else if (s.pausedBy >= 0)
      text = who.levels[foosSeat(s.pausedBy, n)] ? 'Paused' : `Paused by ${name(s.pausedBy)}`;
    else if (s.phase === 'kickoff' && !s.rolling) {
      text =
        s.seats[at]?.side === s.kickoff && s.seats[at].half !== 'defence'
          ? 'Your kick-off: press S'
          : '';
    } else if (swap >= 0) text = `${name(swap)} asks to swap: T to agree`;
    const go = s.pausedBy >= 0 && !count && (at >= 0 || !!who.referee) && !who.away;
    if (!this.once('big', [text, go])) return;
    this.big.hidden = !text;
    this.big.classList.toggle('count', !!count);
    this.big.replaceChildren(
      h('p', {}, text),
      ...(go ? [h('button', { class: 'gold', click: () => this.on.resume() }, 'Go on')] : []),
    );
  }

  private end(s: Omit<FoosState, 'sim'>, who: SideWho): void {
    const over = s.phase === 'over' && s.winner !== undefined;
    if (!this.once('end', [over, who.agreed, who.names])) return;
    this.result.hidden = !over;
    if (!over) return;
    const winners = namesOf(who.names, s.winner!);
    const score = s.config.games > 1 ? s.games : s.goals;
    this.result.replaceChildren(
      title(`${listOf(winners)} ${winners.length > 1 || winners[0] === 'You' ? 'win' : 'wins'}`),
      h('p', { id: 'foos-final' }, `${score[0]} – ${score[1]}`),
      h(
        'div',
        { class: 'row' },
        ...(who.mine < 0 && !who.referee
          ? []
          : [
              h(
                'button',
                { class: 'gold', disabled: who.agreed, click: () => this.on.rematch() },
                who.agreed ? 'Waiting for the others' : 'Rematch',
              ),
              h('button', { click: () => this.on.again() }, 'Change the game'),
            ]),
        h('button', { click: () => this.on.leave() }, 'Leave the table'),
      ),
    );
  }
}

/** The names on one side of the table, from the names by seat of the room. */
function namesOf(names: string[], side: number): string[] {
  return names.filter((_, i) => i % 2 === side);
}
