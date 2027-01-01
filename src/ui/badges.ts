import type { MatchSession } from '../game/matchSession';
import { lookKey } from '../game/you';
import type { Level } from '../bots/level';
import type { AvatarLook } from '../characters/look';
import { ballsOf, groupName } from '../rules/cutthroat';
import { groupOf } from '../rules/eightBall';
import { lowestBall } from '../rules/nineBall';
import { colourName, pointsLeft } from '../rules/snooker';
import type { On, Team } from '../rules/types';
import { ballIcon } from './ballIcon';
import { cap, h } from './dom';
import { face, personFace } from './face';

export const onText = (on: On): string =>
  on === 'red' ? 'a red' : on === 'colour' ? 'any colour' : `the ${colourName(on)}`;

/** Colour of each side's ball until they have a group of their own. */
const SIDE_BALLS = [2, 3, 4];

/** Who is playing, whose turn it is and how it stands. One badge per side, along the top. */
export class Badges {
  readonly el = h('div', { class: 'badges' });
  private readonly shown: string[] = [];
  private state: unknown;
  private who = '';

  /** `looks` are the players' own people, by seat, as far as they are known. */
  update(
    m: MatchSession | undefined,
    levels: readonly (Level | undefined)[],
    looks: readonly (AvatarLook | undefined)[] = [],
  ): void {
    const known = looks.map((l) => (l ? lookKey(l) : '')).join();
    const who = m ? `${m.names.join('|')} ${levels.join()} ${known}` : '';
    // This runs while the player aims, so do nothing unless the match has moved on.
    if (m && m.state === this.state && who === this.who) return;
    this.state = m?.state;
    this.who = who;
    const teams = m ? m.state.config.teams : [];
    this.el.dataset.count = String(teams.length);
    while (this.el.childElementCount > teams.length) this.el.lastElementChild!.remove();
    teams.forEach((_, t) => {
      const el = badge(m!, t, { levels, looks });
      if (this.shown[t] === el.outerHTML && this.el.children[t]) return;
      this.shown[t] = el.outerHTML;
      const old = this.el.children[t];
      if (old) old.replaceWith(el);
      else this.el.append(el);
    });
    this.shown.length = teams.length;
  }

  /** On our own there is only the table to show. */
  practice(game: string, text: string): void {
    const key = `${game}|${text}`;
    if (this.shown.length === 1 && this.shown[0] === key) return;
    this.shown.splice(0, Infinity, key);
    this.state = undefined;
    this.el.dataset.count = '1';
    this.el.replaceChildren(
      h(
        'div',
        { class: 'badge active' },
        h('span', { class: 'medal' }, ballIcon('pool', 0)),
        h('div', { class: 'who' }, h('strong', {}, 'Practice'), h('small', {}, `${game}. ${text}`)),
      ),
    );
  }
}

interface People {
  levels: readonly (Level | undefined)[];
  looks: readonly (AvatarLook | undefined)[];
}

function badge(m: MatchSession, t: Team, people: People): HTMLElement {
  const { state } = m;
  const { frame, score, config } = state;
  const going = state.winner === undefined && frame.phase !== 'over';
  const seats = config.teams[t]!;
  const active = going && seats.includes(m.seat);
  const k = frame.snooker;
  const names = seats.map((seat) =>
    h('span', { class: active && seat === m.seat ? 'name turn' : 'name' }, m.names[seat] ?? ''),
  );
  const wins = (config.bestOf + 1) / 2;
  const el = h(
    'div',
    { class: active ? 'badge team active' : 'badge team', 'data-score': score[t] },
    medals(m, t, people),
    h(
      'div',
      { class: 'who' },
      ...(side(m, t) ? [h('small', { class: 'side' }, side(m, t))] : []),
      h('strong', {}, ...names),
      h('small', { class: 'state', ...(k && active ? { id: 'snooker' } : {}) }, stateText(m, t)),
      ...balls(m, t),
    ),
    ...(k ? [h('b', { class: 'points', title: 'Points' }, String(k.points[t]))] : []),
    ...(wins > 1
      ? [
          h(
            'span',
            { class: 'frames', role: 'img', 'aria-label': `${score[t]} of ${wins} frames` },
            ...Array.from({ length: wins }, (_, i) =>
              h('i', { class: i < score[t]! ? 'lit' : '' }),
            ),
          ),
        ]
      : []),
  );
  return el;
}

/** In pairs nobody should have to guess who plays with whom. */
function side(m: MatchSession, t: Team): string {
  const seats = m.state.config.teams[t]!;
  if (seats.length < 2 || m.mine.length !== 1) return '';
  return seats.includes(m.mine[0]!) ? 'Your side' : 'Against you';
}

/** Everyone on a side, whoever shoots in front. */
function medals(m: MatchSession, t: Team, people: People): HTMLElement {
  const seats = m.state.config.teams[t]!;
  const first = seats.includes(m.seat) ? m.seat : seats[0]!;
  const others = seats.filter((s) => s !== first);
  return h(
    'span',
    { class: seats.length > 1 ? 'medals pair' : 'medals' },
    medal(m, t, first, people, true),
    ...others.map((s) => medal(m, t, s, people, false)),
  );
}

/** A portrait, or a ball with the player's initial. */
function medal(
  m: MatchSession,
  t: Team,
  seat: number,
  { levels, looks }: People,
  front: boolean,
): HTMLElement {
  const { frame } = m.state;
  const level = levels[seat];
  const look = looks[seat];
  const group = frame.groups?.[t];
  const id = group ? (group === 'solids' ? 3 : 11) : SIDE_BALLS[t]!;
  const kind = frame.game === 'snooker' ? 'snooker' : 'pool';
  const initial = [...(m.names[seat] ?? '?')][0]!.toUpperCase();
  const small = front && (level || look) && group ? [ballIcon('pool', id, '')] : [];
  return h(
    'span',
    { class: 'medal' },
    level
      ? face(level)
      : look
        ? personFace(look, m.names[seat] ?? '?')
        : ballIcon(kind, kind === 'pool' ? id : t ? 19 : 1, initial),
    ...small,
  );
}

function stateText(m: MatchSession, t: Team): string {
  const { frame, balls } = m.state;
  const active = m.state.config.teams[t]!.includes(m.seat);
  if (frame.gone?.includes(t)) return 'Conceded';
  if (frame.phase === 'break') return active ? 'Breaking' : 'Waiting';
  const k = frame.snooker;
  if (k) {
    if (!active) return 'Points';
    return `Break ${k.visit} · ${pointsLeft(k.on, balls)} left · On: ${onText(k.on)}`;
  }
  if (frame.game === '8-ball') {
    const group = frame.groups?.[t];
    if (!group) return 'Open table';
    const left = balls.filter(
      (b) => b.state === 'on' && b.id > 0 && b.id !== 8 && groupOf(b.id) === group,
    ).length;
    return left ? `${cap(group)}, ${left} left` : 'On the 8';
  }
  if (frame.game === 'cutthroat') {
    const left = ballsOf(frame, balls, t).length;
    return left
      ? `Owns ${groupName(frame, t)}, ${left} left`
      : 'Out, unless a foul brings a ball back';
  }
  const n = frame.fouls[t]!;
  const fouls = n === 1 ? '1 foul' : n ? `${n} fouls in a row` : '';
  if (!active) return fouls || 'Waiting';
  const left = balls.filter((b) => b.state === 'on' && b.id > 0).length;
  return [`On the ${lowestBall(balls)}, ${left} left`, fouls].filter(Boolean).join(' · ');
}

/** The balls a side still has to pot, or to keep. */
function balls(m: MatchSession, t: Team): HTMLElement[] {
  const { frame, balls: all } = m.state;
  let ids: number[] = [];
  const group = frame.groups?.[t];
  if (group) {
    ids = all
      .filter((b) => b.state === 'on' && b.id > 0 && b.id !== 8 && groupOf(b.id) === group)
      .map((b) => b.id);
    if (!ids.length) ids = [8];
  } else if (frame.game === 'cutthroat') ids = ballsOf(frame, all, t).map((b) => b.id);
  else if (frame.game === '9-ball' && frame.phase === 'play' && frame.team === t)
    ids = [lowestBall(all)];
  return ids.length ? [h('div', { class: 'chips' }, ...ids.map((id) => ballIcon('pool', id)))] : [];
}
