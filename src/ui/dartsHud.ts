/* What is written beside the dart board: scores, the darts of the visit, the keys and results. */
import { CRICKET_NUMBERS, sideAverage, activeSide, activeSeat, isX01 } from '../darts/match';
import type { DartsState, Target } from '../darts/match';
import type { SideWho } from '../game/side/types';
import { field, h, keys, segmented, title, type Options } from './dom';
import { listOf } from './roomWords';

export interface DartsHudActions {
  next(): void;
  target(t?: Target): void;
  reset(): void;
  rematch(): void;
  again(): void;
  leave(): void;
}

export interface DartsNow {
  mine: boolean;
  /** Somebody else's visit is being shown. */
  watching: boolean;
  hints: boolean;
  /** The suggested way to finish, in words. */
  finish: string;
}

export const DARTS_NAMES = {
  '501': '501',
  '301': '301',
  cricket: 'Cricket',
  clock: 'Round the clock',
  practice: 'Practice',
};

const TARGETS: Options<number> = [
  [0, 'None'],
  ...[20, 19, 18, 17, 16, 15].map((n) => [n, String(n)] as const),
  [25, 'Bull'],
];
const RINGS: Options<number> = [
  [0, 'Any'],
  [2, 'Double'],
  [3, 'Treble'],
];

const MARK = ['', '/', 'X', 'Ⓧ'];

export class DartsHud {
  private readonly board = h('div', { class: 'side-score darts-score cab' });
  private readonly practice = h('div', { class: 'darts-practice cab', hidden: true });
  private readonly news = h('p', { class: 'side-news', role: 'status', id: 'darts-news' });
  private readonly hints = h('div', { class: 'side-hints', 'aria-label': 'Keys' });
  private timer = 0;
  private readonly result = h('section', { class: 'side-result cab arch', hidden: true });
  readonly el = h(
    'div',
    { class: 'side-hud darts-hud' },
    this.board,
    this.practice,
    this.result,
    h('div', { class: 'side-bottom' }, this.news, this.hints),
  );
  private drawn: Record<string, string> = {};

  constructor(private readonly on: DartsHudActions) {}

  private once(part: string, value: unknown): boolean {
    const text = JSON.stringify(value);
    if (this.drawn[part] === text) return false;
    this.drawn[part] = text;
    return true;
  }

  update(s: DartsState, who: SideWho, now: DartsNow): void {
    this.scores(s, who, now);
    const turn = who.names[activeSeat(s)] ?? '';
    const news = who.away
      ? 'Waiting for a player to come back'
      : s.phase === 'play' && s.message === 'Game on.'
        ? `Game on. ${turn === 'You' ? 'You start' : `${turn} starts`}.`
        : s.message;
    if (this.once('news', news)) this.show(news);
    if (this.once('hints', [now.hints, now.mine, now.watching])) {
      const row = (k: string[], text: string): HTMLElement => h('span', {}, keys(...k), text);
      this.hints.hidden = !now.hints;
      this.hints.replaceChildren(
        ...(now.mine
          ? [
              row(['Mouse'], 'Aim'),
              row(['Hold', 'Click'], 'Draw and throw'),
              row(['Shift'], 'Steady'),
            ]
          : []),
        ...(now.watching ? [row(['Space'], 'Skip')] : []),
        row(['Right drag'], 'Look around'),
        row(['Esc'], 'Pause'),
        row(['H'], 'Hide keys'),
      );
    }
    this.end(s, who);
    this.targets(s);
  }

  private scores(s: DartsState, who: SideWho, now: DartsNow): void {
    const { config } = s;
    if (
      !this.once('board', [
        s.scores,
        s.legs,
        s.marks,
        s.visit,
        s.last,
        s.turn,
        who.names,
        now.finish,
        s.hits,
        s.target,
        s.stats,
      ])
    ) {
      return;
    }
    const side = s.phase === 'play' ? activeSide(s) : (s.legWinner ?? -1);
    const darts = s.visit.length ? s.visit : (s.last?.darts ?? []);
    const practice = config.game === 'practice';
    const cricket = config.game === 'cricket';
    const unit = cricket ? 'marks' : config.game === 'clock' ? 'steps' : 'points';
    const rows = config.teams.map((team, i) => {
      const score = s.scores[i]!;
      const shown =
        config.game === 'clock'
          ? score >= 20
            ? score > 20
              ? 'Done'
              : 'Bull'
            : score + 1
          : score;
      return h(
        'li',
        { class: i === side ? 'turn' : '', 'data-score': score },
        h(
          'div',
          {},
          h(
            'b',
            {},
            ...team.map((seat) =>
              h(
                'span',
                { class: i === side && seat === activeSeat(s) ? 'name at' : 'name' },
                who.names[seat] ?? '',
              ),
            ),
          ),
          h(
            'small',
            {},
            [
              config.bestOf > 1 ? `Legs ${s.legs[i]}` : '',
              `Average ${sideAverage(s, i).toFixed(1)} ${unit}`,
            ]
              .filter(Boolean)
              .join(' · '),
          ),
        ),
        h('strong', { id: `darts-score-${i}` }, String(shown)),
        ...(cricket
          ? [
              h(
                'dl',
                { class: 'marks' },
                ...CRICKET_NUMBERS.map((n, k) =>
                  h(
                    'div',
                    {},
                    h('dt', {}, n === 25 ? 'B' : String(n)),
                    h('dd', {}, MARK[s.marks[i]![k]!]!),
                  ),
                ),
              ),
            ]
          : []),
      );
    });
    const kind = DARTS_NAMES[config.game];
    const head = isX01(config.game)
      ? `${kind}, ${config.doubleOut ? 'double out' : 'straight out'}`
      : kind;
    this.board.replaceChildren(
      h('h2', {}, head),
      h('ol', {}, ...rows),
      h(
        'p',
        { class: 'visit', id: 'darts-visit', 'aria-label': 'Darts of this visit' },
        ...Array.from({ length: 3 }, (_, i) => h('span', {}, darts[i]?.bed.name ?? '')),
        h(
          'b',
          {},
          s.visit.length ? '' : s.last?.bust ? 'Bust' : darts.length ? String(s.last!.scored) : '',
        ),
      ),
      ...(now.finish ? [h('p', { class: 'finish' }, `Finish: ${now.finish}`)] : []),
      ...(practice && s.target ? [h('p', { class: 'finish' }, `On target: ${s.hits}`)] : []),
    );
  }

  private targets(s: DartsState): void {
    const practice = s.config.game === 'practice';
    if (!this.once('targets', [practice, s.target])) return;
    this.practice.hidden = !practice;
    if (!practice) return;
    const { target } = s;
    const number = target?.number ?? 0;
    const ring = target?.multiplier ?? 0;
    const set = (n: number, m: number): void =>
      this.on.target(
        n
          ? {
              number: n,
              ...(m && !(n === 25 && m === 3) ? { multiplier: m as 2 | 3 } : {}),
            }
          : undefined,
      );
    this.practice.replaceChildren(
      field(
        'Target',
        segmented('Target', TARGETS, number, (n) => set(n, ring)),
      ),
      field(
        'Ring',
        segmented('Ring', RINGS, ring, (m) => set(number, m)),
      ),
      h('button', { click: () => this.on.reset() }, 'Reset'),
    );
  }

  private show(text: string): void {
    window.clearTimeout(this.timer);
    this.news.textContent = text;
  }

  /** A short word in the news line, which then comes back. */
  say(text: string): void {
    const news = this.news.textContent;
    this.show(text);
    this.timer = window.setTimeout(() => this.show(news), 2400);
  }

  private end(s: DartsState, who: SideWho): void {
    const over = s.phase === 'over';
    if (!this.once('end', [over, s.winner, s.legWinner, who.agreed, who.names])) return;
    this.result.hidden = !over;
    if (!over) return;
    const match = s.winner !== undefined;
    const names = s.config.teams[s.winner ?? s.legWinner!]!.map((seat) => who.names[seat] ?? '');
    const verb = names.length > 1 || names[0] === 'You' ? 'win' : 'wins';
    const button = (text: string, click: () => void, cls = '', off = false): HTMLElement =>
      h('button', { class: cls, disabled: off, click }, text);
    this.result.replaceChildren(
      title(`${listOf(names)} ${verb} the ${match ? 'match' : 'leg'}`),
      h('p', { id: 'darts-final' }, s.legs.join(' – ')),
      h(
        'div',
        { class: 'row' },
        ...(!match
          ? [button('Next leg', () => this.on.next(), 'gold')]
          : who.mine < 0 && !who.referee
            ? []
            : [
                button(
                  who.agreed ? 'Waiting for the others' : 'Rematch',
                  () => this.on.rematch(),
                  'gold',
                  who.agreed,
                ),
                button('Change the game', () => this.on.again()),
              ]),
        button('Leave the table', () => this.on.leave()),
      ),
    );
  }
}
