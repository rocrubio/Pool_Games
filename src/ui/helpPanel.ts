import type { RoomGame } from '../net/side';
import { h, keys, segmented, title } from './dom';
import { ROOM_GAMES } from './matchSetup';

type Keys = [string[], string][];

const CLUB: Keys = [
  [['W', 'A', 'S', 'D'], 'Walk, with the arrows too. Shift makes you faster'],
  [['Drag'], 'Look around'],
  [
    ['E'],
    'Use what you stand at: a table, the bar, the mirror, the notice board. A click works from anywhere',
  ],
  [['X'], 'Sip your drink. Hold it to drink up'],
  [['B'], 'Put your glass down where you are, or pick it up again'],
  [['Esc'], 'Step back from a panel'],
];

const TABLE: Keys = [
  [
    ['A', 'D'],
    'Aim left and right. Tap for a small step, hold to keep turning. ← and → do the same',
  ],
  [['W', 'S'], 'More and less power, or ↑ and ↓. The pointer on the ring is your last shot'],
  [['Shift'], 'Hold it with any of these for much finer steps'],
  [['Wheel'], 'Power too, up is harder'],
  [['Space'], 'Shoot. Nothing else does, so a click is always safe'],
  [['Alt', 'Drag'], 'Spin: where the tip hits the ball. Inside the dashed ring it never slips'],
  [['Alt', 'Wheel'], 'Raise the cue, to jump over a ball or curve round it'],
  [['R'], 'Reset spin and elevation'],
  [['C'], 'Chalk the tip. The ring shrinks as it wears off'],
  [['V'], 'Change view: aim, top, free'],
  [['Drag'], 'Look around. Dragging the cue ball moves it, when you have it in hand'],
  [['Ctrl', 'Wheel'], 'Zoom'],
  [['Click'], '8-ball: call a ball, then a pocket. Snooker: name a colour or a free ball'],
  [['F'], 'Call a safety in 8-ball'],
  [['Enter'], 'Chat, in an online room. Esc closes it'],
  [['H'], 'Hide or show the keys at the bottom'],
  [['Esc'], 'Pause, or step back'],
];

const DARTS: Keys = [
  [['Mouse'], 'Aim'],
  [['Hold', 'Click'], 'Draw back, and let go when the ring is smallest'],
  [['Shift'], 'Steady your hand for a moment'],
  [['Right drag'], 'Look around. The wheel comes closer'],
  [['Space'], 'Skip to the end of a regular\u2019s visit'],
];

const FOOSBALL: Keys = [
  [['Q', 'W', 'E'], 'Keeper: up, shoot, down'],
  [['U', 'I', 'O'], 'Defence'],
  [['A', 'S', 'D'], 'Midfield'],
  [['J', 'K', 'L'], 'Attack'],
  [['Shift'], 'Finer steps'],
  [['Space'], 'With a shoot key: tilt those players'],
  [['T'], 'Swap halves with your partner'],
  [['R'], 'A new ball, in practice'],
  [['Drag'], 'Look around. The wheel comes closer'],
];

const SHORT: Record<RoomGame, [string, string, string]> = {
  darts: [
    'Three darts a visit. Hold the button, let go as the ring closes, and watch the scores on the left.',
    'At 501 and 301 you count down to exactly zero, as a rule on a double. Cricket closes 15 to 20 and the bull. Round the clock goes from 1 to 20.',
    'Drinks make the hand sway. You cannot sip in the middle of your own visit.',
  ],
  foosball: [
    'Eleven players a side on four bars, all of them yours at once in one against one.',
    'Hold a shoot key to wind up and let go to shoot. After a goal the side that conceded kicks off with S.',
    'Esc stops play for everyone. In foosball you only sip while play is stopped.',
  ],
  '8-ball': [
    'One side has the solids, 1 to 7, the other the stripes, 9 to 15. The first ball potted as called after the break decides who has which.',
    'Hit one of your own balls first, then pot something or reach a cushion. After a foul the other side puts the cue ball where it likes.',
    'Every shot is called: a ball and a pocket. Clear your group, then call the 8. Pot it early or in the wrong pocket and the frame is lost.',
  ],
  '9-ball': [
    'Balls 1 to 9. The cue ball always has to hit the lowest one first. Whatever drops after that counts, and you stay at the table.',
    'Pot the 9 on any legal shot, even the break, and the frame is yours.',
    'A foul gives the other side ball in hand. Three fouls in a row lose the frame. Right after the break you may push out.',
  ],
  snooker: [
    'Pot a red for 1 point, then a colour for 2 to 7. The colour comes back, and you go on with a red.',
    'When the reds are gone, the colours go in order: yellow, green, brown, blue, pink, black.',
    'Miss the ball that is on and the other side gets at least 4 points. They may also make you play the shot again.',
  ],
  cutthroat: [
    'Three players own five balls each: 1 to 5, 6 to 10 and 11 to 15. The player who breaks has the low ones.',
    'Pot the balls of the other two and keep your own on the table. You go on for as long as you pot.',
    'Out of balls is out of the game, but a foul by someone else brings one back. The last one with a ball wins.',
  ],
};

const keyList = (list: Keys): HTMLElement =>
  h(
    'dl',
    { class: 'key-list' },
    ...list.map(([k, v]) => h('div', {}, h('dt', {}, keys(...k)), h('dd', {}, v))),
  );

/** The keys, and each game in three paragraphs. */
export function helpPanel(
  game: RoomGame,
  rules: (game: RoomGame) => void,
  done: () => void,
): HTMLElement {
  const columns = h('div', { class: 'short' });
  let now = game;
  const show = (g: RoomGame): void => {
    now = g;
    columns.replaceChildren(...SHORT[g].map((t) => h('p', {}, t)));
  };
  show(game);
  return h(
    'section',
    { class: 'sheet wide cab arch', 'aria-label': 'How to play' },
    title('How to play'),
    h(
      'div',
      { class: 'sheet-body scroll', tabindex: 0 },
      h('h3', {}, 'In the club'),
      keyList(CLUB),
      h('h3', {}, 'At pool and snooker'),
      keyList(TABLE),
      h('h3', {}, 'At darts'),
      keyList(DARTS),
      h('h3', {}, 'At foosball'),
      keyList(FOOSBALL),
      h('div', { class: 'games' }, segmented('Game', ROOM_GAMES, game, show)),
      columns,
    ),
    h(
      'footer',
      {},
      h('button', { click: () => rules(now) }, 'All the rules'),
      h('button', { class: 'gold', click: done, 'data-focus': true }, 'Done'),
    ),
  );
}
