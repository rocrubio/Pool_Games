import type { Stats, Tally } from '../game/stats';
import { GAME_IDS } from '../game/stats';
import { h } from './dom';
import { GAMES } from './matchSetup';

const share = ([won, lost]: Tally): string =>
  won + lost ? `${Math.round((100 * won) / (won + lost))}%` : '–';

const title = (id: string): string => GAMES.find(([g]) => g === id)![1].replace(' (3 players)', '');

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
          ...cells(r.frames.join('–'), r.matches.join('–'), share(r.matches)),
        ),
      ),
    ),
  );
}

/** A button that asks once more before it does anything. */
function sure(text: string, again: string, f: () => void): HTMLElement {
  const b = h('button', {}, text);
  let asked = false;
  b.addEventListener('click', () => {
    if (asked) return f();
    asked = true;
    b.textContent = again;
  });
  return b;
}

export function statsPanel(
  s: Stats,
  on: { clearStats(): void; clearAll(): void; back(): void },
): HTMLElement {
  const games = GAME_IDS.flatMap((g): [string, Stats['opponents'][string]][] =>
    s.games[g] ? [[title(g), s.games[g]]] : [],
  );
  const rivals = Object.entries(s.opponents).sort(
    ([, a], [, b]) => b.frames[0] + b.frames[1] - a.frames[0] - a.frames[1],
  );
  const past = s.history.slice(0, 30).map((m) => {
    const when = new Date(m.at).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
    const score = m.sides.map((q) => `${q.names} ${q.score}`).join(' – ');
    const mark = m.won === undefined ? '' : m.won ? 'Won' : 'Lost';
    return h('li', {}, h('span', {}, when), `${title(m.game)}: ${score}`, h('b', {}, mark));
  });
  return h(
    'section',
    { class: 'panel menu stats scroll', 'aria-label': 'Statistics' },
    h('h2', {}, 'Statistics'),
    ...(games.length
      ? [table('Game', games), table('Against', rivals)]
      : [h('p', { class: 'note' }, 'Win or lose a frame and it will show up here.')]),
    h('p', { id: 'high-break' }, `Highest snooker break: ${s.highBreak}`),
    ...(past.length ? [h('h3', {}, 'Matches'), h('ol', { class: 'past' }, ...past)] : []),
    h('p', { class: 'note' }, 'Everything is kept only in this browser.'),
    h(
      'div',
      { class: 'row' },
      sure('Clear statistics', 'Really clear them?', on.clearStats),
      sure('Clear all saved data', 'Really? Also name and settings', on.clearAll),
    ),
    h('button', { class: 'primary', click: on.back }, 'Back'),
  );
}
