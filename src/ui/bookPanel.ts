import { LEVELS } from '../bots/level';
import type { Stats, Tally } from '../game/stats';
import { GAME_IDS } from '../game/stats';
import { h, sure, title, reels } from './dom';
import { character, face } from './face';
import { gameName, ROOM_GAMES } from './matchSetup';

export const WINS_TO_COLLECT = GAME_IDS.length * LEVELS.length;

const share = ([won, lost]: Tally): string =>
  won + lost ? `${Math.round((100 * won) / (won + lost))}%` : '–';

function table(first: string, rows: [string, Stats['opponents'][string]][]): HTMLElement {
  const cells = (...c: string[]): HTMLElement[] => c.map((t) => h('td', {}, t));
  return h(
    'table',
    {},
    h('thead', {}, h('tr', {}, ...[first, 'Frames', 'Matches', 'Won'].map((t) => h('th', {}, t)))),
    h(
      'tbody',
      {},
      ...rows.map(([name, r]) =>
        h(
          'tr',
          {},
          h('th', { scope: 'row' }, name),
          // Darts and foosball are counted by matches only.
          ...cells(
            r.frames.some(Boolean) ? r.frames.join('–') : '–',
            r.matches.join('–'),
            share(r.matches),
          ),
        ),
      ),
    ),
  );
}

/** Which regulars have been beaten at what. */
function board(s: Stats): HTMLElement {
  const won = new Set(s.beaten);
  return h(
    'div',
    { class: 'board' },
    h(
      'div',
      { class: 'board-row head' },
      h('span'),
      ...GAME_IDS.map((g) => h('span', {}, gameName(g))),
    ),
    ...LEVELS.map((level) => {
      const { name } = character(level);
      return h(
        'div',
        { class: 'board-row' },
        h('span', { class: 'rival' }, face(level), h('b', {}, name)),
        ...GAME_IDS.map((g) => {
          const yes = won.has(`${g} ${name}`);
          return h('span', {
            class: yes ? 'won' : '',
            role: 'img',
            'aria-label': `${name}, ${gameName(g)}: ${yes ? 'beaten' : 'not yet'}`,
          });
        }),
      );
    }),
  );
}

export function bookPanel(
  s: Stats,
  on: { clearStats(): void; clearAll(): void; back(): void },
): HTMLElement {
  const games = ROOM_GAMES.flatMap(([g]): [string, Stats['opponents'][string]][] =>
    s.games[g] ? [[gameName(g), s.games[g]]] : [],
  );
  const rivals = Object.entries(s.opponents).sort(
    ([, a], [, b]) => b.frames[0] + b.frames[1] - a.frames[0] - a.frames[1],
  );
  const past = s.history.slice(0, 30).map((m) => {
    const when = new Date(m.at).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
    const score = m.sides.map((q) => `${q.names} ${q.score}`).join(' – ');
    const mark = m.won === undefined ? '' : m.won ? 'Won' : 'Lost';
    return h('li', {}, h('span', {}, when), `${gameName(m.game)}: ${score}`, h('b', {}, mark));
  });
  return h(
    'section',
    { class: 'book cab', 'aria-label': 'House book' },
    h(
      'div',
      { class: 'page' },
      title('House book'),
      h(
        'p',
        { class: 'lead' },
        reels(s.beaten.length),
        ` of ${WINS_TO_COLLECT} wins against the regulars`,
      ),
      board(s),
      h('p', { id: 'high-break' }, 'Highest snooker break ', h('b', {}, reels(s.highBreak))),
      h(
        'p',
        { id: 'darts-best' },
        'Best darts average ',
        h('b', {}, s.dartsAverage.toFixed(1)),
        ' · Highest checkout ',
        h('b', {}, String(s.highCheckout)),
      ),
      h('p', { id: 'foos-goals' }, 'Foosball goals ', h('b', {}, String(s.goals))),
    ),
    h(
      'div',
      { class: 'page' },
      h(
        'div',
        { class: 'page-body scroll', tabindex: 0 },
        ...(games.length
          ? [table('Game', games), table('Against', rivals)]
          : [
              h(
                'p',
                { class: 'lead empty' },
                'Nothing written yet. Win or lose a frame and it goes in the book.',
              ),
            ]),
        ...(past.length ? [h('h3', {}, 'Matches'), h('ol', { class: 'past' }, ...past)] : []),
      ),
      h(
        'footer',
        {},
        h('p', {}, 'Kept only in this browser.'),
        sure('Clear the book', 'Really clear it?', on.clearStats, 'link'),
        sure('Clear all saved data', 'Really? Also name and settings', on.clearAll, 'link'),
        h('button', { class: 'gold', click: on.back, 'data-focus': true }, 'Close'),
      ),
    ),
  );
}
