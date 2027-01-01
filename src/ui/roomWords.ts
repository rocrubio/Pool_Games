import { fits } from '../net/kept';
import type { DartsTerms } from '../net/side';
import { DARTS_NAMES } from './dartsHud';
import type { Change, KeptView, RoomSetup, RoomView } from '../net/protocol';
import { AIM_LEVELS, gameName } from './matchSetup';
import { CLOTH_OPTIONS } from './settingsPanel';

// What is going on in a room, in words.

/** "Ann", "Ann & Bo", "Ann, Bo & Cy". */
export const listOf = (names: string[], and = '&'): string =>
  names.length < 2 ? (names[0] ?? '') : `${names.slice(0, -1).join(', ')} ${and} ${names.at(-1)}`;

/** Names of the seated people, other than `you`, who have not agreed to start. */
export const waitingFor = (r: RoomView, you: string): string[] =>
  r.people
    .filter((p) => !p.bot && p.id !== you && r.seats.includes(p.id) && !r.ready.includes(p.id))
    .map((p) => p.name);

/** What still keeps the next match from starting, apart from people who are not ready. */
export function missing(r: RoomView): string | undefined {
  const filled = r.seats.filter(Boolean).length;
  const kept = r.kept.find((k) => k.id === r.resuming);
  const away = r.people.find((p) => !p.connected && r.seats.includes(p.id));
  if (away) return `${away.name} is offline`;
  if (kept) return filled === kept.ids.length ? undefined : 'A seat of this game is free';
  if (fits(r.setup.game, filled)) return undefined;
  if (r.setup.game === 'darts') return 'Needs 2 to 4 players';
  return r.setup.game === 'cutthroat' ? 'Needs exactly 3 players' : 'Needs 2 or 4 players';
}

/** "Ann against Bo", "Ann & Cy against Bo & Di". */
export const lineUp = (players: string[], teams: number[][]): string =>
  teams.map((t) => listOf(t.map((s) => players[s]!))).join(' against ');

export const scoreOf = (k: KeptView): string => {
  const of = { darts: 'legs', foosball: 'games' }[k.game as string] ?? 'frames';
  const frames = k.score.some(Boolean) ? [`${k.score.join('–')} in ${of}`] : [];
  const what = { darts: 'on the board', foosball: 'in goals' }[k.game as string] ?? 'in points';
  const points = k.points ? [`${k.points.join('–')} ${what}`] : [];
  return [...frames, ...points].join(', ') || 'first frame';
};

/** The last change as a sentence. */
export function changeText(c: Change, me: string | undefined): string {
  const you = c.by === me;
  const who = you ? 'You' : c.by;
  switch (c.k) {
    case 'terms':
      return `${who} would like ${termsText(c.terms)}`;
    case 'resume':
      return `${who} would like to go on with the ${gameName(c.game)} game`;
    case 'seats':
      return `${who} changed the seats`;
    case 'joined':
      return you ? 'You have a seat' : `${who} came in and has a seat`;
    case 'gone':
      return `${who} left the room`;
    case 'left':
      return c.kept
        ? `${who} left the table. The ${gameName(c.game)} game is kept`
        : `${who} would like to play something else`;
  }
}

function termsText(t: Partial<RoomSetup>): string {
  const parts = [
    t.game && gameName(t.game),
    t.reds && `${t.reds} reds`,
    t.bestOf && `a race to ${(t.bestOf + 1) / 2}`,
    t.aimHelp && `aim help “${AIM_LEVELS.find(([v]) => v === t.aimHelp)![1]}”`,
    t.darts && dartsText(t.darts),
    t.foos &&
      `games to ${t.foos.goals} goals${t.foos.games > 1 ? `, best of ${t.foos.games}` : ''}`,
    t.cloth && `the cloth “${CLOTH_OPTIONS.find(([v]) => v === t.cloth)![1]}”`,
  ];
  return listOf(
    parts.filter((p): p is string => !!p),
    'and',
  );
}

const dartsText = (d: DartsTerms): string =>
  [
    DARTS_NAMES[d.game],
    d.game === '501' || d.game === '301' ? (d.doubleOut ? 'double out' : 'straight out') : '',
    d.legs > 1 ? `best of ${d.legs}` : 'one leg',
    d.pairs ? 'two against two' : '',
  ]
    .filter(Boolean)
    .join(', ');

/** How long ago something was, given in milliseconds. */
export function ago(ms: number): string {
  const minutes = Math.round(ms / 60_000);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.round(hours / 24);
  return days === 1 ? 'yesterday' : `${days} days ago`;
}
