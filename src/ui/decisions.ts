import type { Ask } from '../game/matchCore';
import type { MatchSession } from '../game/matchSession';
import type { AvatarLook } from '../characters/look';
import type { ChoiceId, Team } from '../rules/types';
import { LEVEL_NAMES, LEVELS, type Level } from '../bots/level';
import { ballIcon } from './ballIcon';
import { does, h, title as heading } from './dom';
import { character, face, personFace } from './face';
import { listOf } from './roomWords';

const CHOICES: Record<ChoiceId, [title: string, text: string]> = {
  accept: ['Play on', 'Take the table as it is'],
  'break-self': ['Rack and break', 'You break this time'],
  'break-again': ['Break again', 'Rack, and the same player breaks'],
  'spot-continue': ['Spot the 8', 'It goes back and you play on'],
  'spot-kitchen': ['Spot the 8', 'Ball in hand behind the line'],
  kitchen: ['Ball in hand', 'Behind the head string'],
  play: ['I shoot', 'From where the balls are now'],
  'hand-back': ['Hand it back', 'The other side shoots'],
  'play-again': ['They shoot again', 'From where the balls are now'],
  replace: ['Put them back', 'Same position, they shoot again'],
  'cue-anywhere': ['I shoot', 'Cue ball in hand anywhere'],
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
  /** We asked for a rematch; `keen` did too, and it waits for the others. */
  agreed: boolean;
  keen: string[];
  waiting: string[];
  /** The line to the host is down. */
  hostLost: boolean;
  /** First seat without a connected player. */
  missing?: { seat: number; name: string | undefined };
  watching: boolean;
  /** Seats played by the computer. */
  bots: { seat: number; name: string }[];
}

interface Option {
  title: string;
  text?: string;
  level?: Level;
  do(): void;
}

interface Content {
  title: string;
  text?: string;
  options?: Option[];
  /** The side that won the frame or the match. */
  winner?: Team;
}

/** Decisions between shots: options after a break, confirmations, end of a frame. */
export class Decisions {
  readonly el = h('section', { class: 'choice', 'aria-label': 'Decision', hidden: true });
  private key = '';

  constructor(private readonly on: ChoiceActions) {}

  update(
    m: MatchSession | undefined,
    levels: readonly (Level | undefined)[],
    busy: boolean,
    asking: Ask | undefined,
    looks: readonly (AvatarLook | undefined)[] = [],
    room?: RoomContext,
  ): void {
    const content =
      m && ((room && this.trouble(room)) ?? (busy ? undefined : this.content(m, asking, room)));
    this.show(content, m, levels, looks);
  }

  /** At darts and foosball only the trouble of a room is decided here. */
  away(room: RoomContext | undefined): void {
    this.show(room && this.trouble(room));
  }

  private show(
    content: Content | undefined,
    m?: MatchSession,
    levels: readonly (Level | undefined)[] = [],
    looks: readonly (AvatarLook | undefined)[] = [],
  ): void {
    this.el.hidden = !content;
    if (!content) {
      this.key = '';
      return;
    }
    // Rebuild only when something changed, so a click is never lost.
    const key = JSON.stringify(content);
    if (key === this.key) return;
    this.key = key;
    const { title, text, options = [], winner } = content;
    for (const c of ['end', 'cab', 'arch']) this.el.classList.toggle(c, winner !== undefined);
    this.el.replaceChildren(
      ...(winner === undefined ? [] : [victor(m!, winner, levels, looks)]),
      winner === undefined ? h('h2', {}, title) : heading(title),
      ...(text ? [h('p', {}, text)] : []),
      ...(options.length
        ? [
            h(
              'div',
              { class: 'choice-options' },
              ...options.map((o, i) =>
                h(
                  'button',
                  { click: o.do, class: i ? '' : 'first' },
                  ...(o.level ? [face(o.level)] : []),
                  h('b', {}, o.title),
                  ...(o.text ? [' ', h('span', {}, o.text)] : []),
                ),
              ),
            ),
          ]
        : []),
    );
  }

  private trouble(r: RoomContext): Content | undefined {
    const { on } = this;
    if (r.hostLost) {
      return {
        title: 'Waiting for the host to come back',
        text: 'You will rejoin by yourself.',
      };
    }
    if (!r.missing) return undefined;
    const { seat, name } = r.missing;
    const later: Option[] =
      r.watching && !r.isHost ? [] : [{ title: 'Keep the game for later', do: on.setup }];
    const bots = LEVELS.map((level): Option => ({
      title: LEVEL_NAMES[level],
      text: 'plays on',
      level,
      do: () => on.addBot(seat, level),
    }));
    if (name !== undefined) {
      const free: Option = { title: 'Free their seat', do: () => on.freeSeat(seat) };
      return {
        title: `${name} lost the connection`,
        text: 'The match goes on when they are back.',
        options: [...(r.isHost ? [...bots, free] : []), ...later],
      };
    }
    const take: Option = { title: 'Take the seat', do: () => on.takeSeat(seat) };
    return {
      title: 'A seat is empty',
      text: 'Someone who is watching can take it.',
      options: [...(r.watching ? [take] : []), ...(r.isHost ? bots : []), ...later],
    };
  }

  private content(
    m: MatchSession,
    asking: Ask | undefined,
    room: RoomContext | undefined,
  ): Content | undefined {
    const { on } = this;
    const { frame, winner, score } = m.state;
    if (m.vote) return this.vote(m);
    if (winner !== undefined) {
      const end = {
        winner,
        title: `${does(m.teamName(winner), 'take')} the match`,
        text: standing(score, winner),
      };
      const again: Option = { title: 'Rematch', do: on.rematch };
      if (room) return { ...end, ...this.afterMatch(end.text, again, room, m.names.length) };
      return {
        ...end,
        options: [
          again,
          { title: 'Another game', do: on.setup },
          { title: 'Back to the club', do: on.leave },
        ],
      };
    }
    if (asking) return this.question(m, asking, !!room);
    if (frame.phase === 'over') return this.frameEnd(m, room);
    if (frame.phase !== 'choice') return undefined;
    const who = m.names[m.seat] ?? '';
    if (!m.isMine) return { title: `${does(who, 'decide')} what happens next` };
    return {
      title: who === 'You' || room ? 'Your choice' : `${who}, your choice`,
      options: frame.choice!.options.map((id) => {
        const [title, text] = CHOICES[id];
        return { title, text, do: () => on.choose(id) };
      }),
    };
  }

  /** In a room the players decide together what comes next. */
  private afterMatch(
    score: string,
    again: Option,
    r: RoomContext,
    seats: number,
  ): { text: string; options: Option[] } {
    const alone = r.isHost && r.bots.length === seats;
    if (r.watching && !alone) {
      return { text: `${score}. The players decide what comes next.`, options: [] };
    }
    const other: Option = { title: 'Choose another game', do: this.on.setup };
    if (r.agreed) {
      const text = `${score}. Rematch: waiting for ${listOf(r.waiting)}.`;
      return { text, options: [other] };
    }
    const keen = r.keen.length ? `. ${does(listOf(r.keen), 'want')} a rematch.` : '';
    return { text: score + keen, options: [again, other] };
  }

  private vote(m: MatchSession): Content {
    const { what, team, waiting } = m.vote!;
    const about =
      what === 'rerack'
        ? 'Rack again?'
        : `${m.teamName(team)} would concede the ${what === 'concede' ? 'match' : 'frame'}`;
    if (!m.mustAnswer) {
      return { title: about, text: `Waiting for ${waiting.map((s) => m.names[s]).join(', ')}` };
    }
    return {
      title: about,
      text: 'Do you agree?',
      options: [
        { title: 'Yes, agree', do: () => this.on.vote(true) },
        { title: 'No, play on', do: () => this.on.vote(false) },
      ],
    };
  }

  private question(m: MatchSession, asking: Ask, online: boolean): Content {
    const answer = (yes: string): Option[] => [
      { title: yes, do: () => this.on.answer(true) },
      { title: 'No, play on', do: () => this.on.answer(false) },
    ];
    if (asking === 'rerack') {
      return online
        ? { title: 'Ask everyone to rack again?', options: answer('Yes, ask') }
        : {
            title: 'Rack them again?',
            text: 'Everyone at the table has to agree.',
            options: answer('Yes, re-rack'),
          };
    }
    const what = asking === 'concede' ? 'match' : 'frame';
    const name = m.teamName(m.myTeam);
    const pair = m.state.config.teams[m.myTeam]!.length > 1;
    return {
      title: `Concede the ${what}?`,
      text:
        name === 'You' || (online && !pair)
          ? 'It goes to the other side.'
          : pair
            ? `${name}, you both have to agree.`
            : `${name} would lose the ${what}.`,
      options: answer('Yes, concede'),
    };
  }

  private frameEnd(m: MatchSession, room: RoomContext | undefined): Content {
    const { on } = this;
    const { frame, score, config } = m.state;
    const winner = frame.winner!;
    const end = {
      winner,
      title: `${does(m.teamName(winner), 'take')} the frame`,
      text: standing(score, winner),
    };
    const next: Option = { title: 'Next frame', do: on.nextFrame };
    if (room?.watching) {
      const take = room.bots.map(({ seat, name }): Option => ({
        title: `Take the seat of ${name}`,
        do: () => on.takeSeat(seat),
      }));
      const alone = room.isHost && room.bots.length === m.names.length;
      return { ...end, options: [...(alone ? [next] : []), ...take] };
    }
    const swaps = config.teams
      .map((seats, t) => ({ seats, t }))
      .filter(({ seats }) => seats.length > 1 && seats.some((s) => m.mine.includes(s)))
      .map(({ t }): Option => ({
        title: 'Swap order',
        text: m.teamName(t),
        do: () => on.swap(t),
      }));
    return { ...end, options: [next, ...swaps] };
  }
}

/** "2–1", or nothing to boast about when a match was given away before its first frame ended. */
const standing = (score: number[], winner: Team): string =>
  score.some(Boolean)
    ? [score[winner], ...score.filter((_, t) => t !== winner)].join('–')
    : 'By concession';

function victor(
  m: MatchSession,
  t: Team,
  levels: readonly (Level | undefined)[],
  looks: readonly (AvatarLook | undefined)[],
): HTMLElement {
  return h(
    'div',
    { class: 'victor' },
    ...m.state.config.teams[t]!.map((seat) => {
      const level = levels[seat];
      const look = looks[seat];
      if (look) return h('span', { class: 'medal' }, personFace(look, m.names[seat] ?? '?'));
      return level
        ? h('span', { class: 'medal', title: character(level).name }, face(level))
        : h(
            'span',
            { class: 'medal' },
            ballIcon('pool', 1, [...(m.names[seat] ?? '?')][0]!.toUpperCase()),
          );
    }),
  );
}
