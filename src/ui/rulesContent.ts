import type { PoolGame, RuleId } from '../rules/types';

export type DiagramId =
  'rack-8' | 'rack-9' | 'spotting' | 'three-ball' | 'push-out' | 'head-string';

export interface RuleEntry {
  /** Rule ids from the referee that this entry explains. */
  ids: RuleId[];
  title: string;
  text: string;
  example: string;
  diagram?: DiagramId;
}

export type RulesTab = 'basics' | PoolGame;

export const TABS: [RulesTab, string][] = [
  ['basics', 'Basics and controls'],
  ['8-ball', '8-ball'],
  ['9-ball', '9-ball'],
];

const SCRATCH: Omit<RuleEntry, 'text'> = {
  ids: ['scratch'],
  title: 'Scratch',
  example: 'You pot your ball, but the cue ball follows it into the pocket. That is a foul.',
};

const NO_RAIL: RuleEntry = {
  ids: ['no-rail'],
  title: 'No rail after contact',
  text: 'After the cue ball touches a ball, something must be pocketed or at least one ball must reach a rail. A ball that starts touching a rail only counts if it leaves that rail and comes back, or reaches another one.',
  example:
    'You roll softly up to a ball and everything stops in the open. No rail, so it is a foul.',
};

const DOUBLE_HIT: RuleEntry = {
  ids: ['double-hit'],
  title: 'Double hit',
  text: 'If the gap between the cue ball and another ball is under 5 mm, playing into that ball fuller than a half-ball hit with the cue below 45° is a foul. You are warned before the shot. If the two balls are touching, you may play into the ball.',
  example:
    'The cue ball is 3 mm from the 2 and you shoot straight at it. In real life the tip would hit the cue ball twice, so it is a foul. Aim to clip its edge or raise the cue.',
};

const STALEMATE: RuleEntry = {
  ids: ['stalemate'],
  title: 'Stalemate and re-rack',
  text: 'If nobody can make progress, all players can agree to rack again. The player who broke this frame breaks again.',
  example:
    'Both sides keep playing safe around a cluster. You all agree, and the frame starts over.',
};

const CONCEDE: RuleEntry = {
  ids: ['concede'],
  title: 'Conceding',
  text: 'A player or team can give up the match. In doubles both partners must agree.',
  example: 'You are 0–3 down in a best of 7 and out of time. You concede and the match ends.',
};

const DOUBLES: RuleEntry = {
  ids: [],
  title: 'Doubles turns',
  text: 'A player keeps shooting while their visit lasts. The next time their team comes to the table, the partner shoots. A team may change its order between frames. This is our own choice: in official doubles, partners alternate every shot.',
  example:
    'The order is Ana, Bo, Cy, Di, with Ana and Cy together. Ana pots two balls and misses. Bo plays, then Cy, then Di, then Ana again.',
};

const REAL_LIFE: RuleEntry = {
  ids: [],
  title: 'Only in real life',
  text: 'Some fouls cannot happen on a screen: both feet off the floor, touching a ball with a hand or sleeve, or playing while balls still move. The game leaves them out.',
  example: 'At a real table, brushing a ball with your sleeve is a foul. Here it cannot happen.',
};

export const RULES: Record<RulesTab, RuleEntry[]> = {
  basics: [
    {
      ids: [],
      title: 'Taking a shot',
      text: 'Move the mouse to aim and hold Shift for fine aim. Scroll up for power, then press Space or click the table. Shots are ignored while balls move.',
      example: 'Aim roughly at the ball, hold Shift to line it up, scroll to 40% and press Space.',
    },
    {
      ids: [],
      title: 'Spin',
      text: 'Drag the dot on the cue ball, or hold Alt and drag anywhere. High makes the cue ball follow, low brings it back, and the sides change how it leaves a cushion.',
      example: 'Put the dot low and hit a straight shot: the cue ball stops and rolls back to you.',
    },
    {
      ids: [],
      title: 'Raising the cue',
      text: 'Hold Alt and scroll. A raised cue can jump over a ball, or curve the path when combined with side spin.',
      example:
        'A ball blocks your way. Raise the cue to 45°, hit hard, and the cue ball hops over it.',
    },
    {
      ids: [],
      title: 'Chalk and miscues',
      text: 'Every shot wears the chalk. Press C between shots to renew it. The dashed ring on the cue ball is the safe area: outside it the tip may slip. A miscue is not a foul by itself.',
      example:
        'With 20% chalk you hit far to the left. The tip slips and the cue ball goes off line.',
    },
    {
      ids: [],
      title: 'Ball in hand',
      text: 'When you have ball in hand, drag the cue ball to where you want it, then aim. Sometimes it must stay behind the head string, the line at the breaking end.',
      example: 'Your opponent scratches. You drag the cue ball next to an easy shot and play.',
      diagram: 'head-string',
    },
    {
      ids: [],
      title: 'Matches',
      text: 'A match is 1 frame or best of 3, 5 or 7. Who breaks first is random, and the break then alternates.',
      example: 'In a best of 5, the first side to win 3 frames wins the match.',
    },
    DOUBLES,
    STALEMATE,
    CONCEDE,
    REAL_LIFE,
  ],
  '8-ball': [
    {
      ids: ['win'],
      title: 'How to win',
      text: 'One side has the solids (1 to 7), the other the stripes (9 to 15). Clear your group, then pocket the 8 in the pocket you call.',
      example:
        'Your last stripe is down. You call the 8 in the top left corner, it drops, and you win.',
    },
    {
      ids: [],
      title: 'Rack',
      text: 'A tight triangle with its tip on the foot spot. The 8 is in the middle of the third row, and the two back corners hold one solid and one stripe. The rest is random.',
      example: 'The back corners show the 3 and the 12. The 8 is surrounded in the middle.',
      diagram: 'rack-8',
    },
    {
      ids: ['break'],
      title: 'Break',
      text: 'Place the cue ball behind the head string. Nothing is called. The break is legal if a ball is pocketed or at least 4 balls reach a rail. Otherwise the opponent chooses: play the table as it is, rack and break, or make you break again.',
      example: 'You hit softly and only 2 balls reach a rail. Your opponent makes you break again.',
    },
    {
      ids: ['eight-on-break'],
      title: 'The 8 on the break',
      text: 'If the 8 drops without a foul, the breaker chooses to spot it and play on, or to break again. If there was also a foul, the opponent chooses to spot it and shoot from behind the head string, or to break.',
      example: 'The 8 and the cue ball both drop. Your opponent has the 8 spotted and shoots.',
    },
    {
      ids: [],
      title: 'Fouls on the break',
      text: 'If a ball leaves the table it stays out, except the 8, which is spotted. The opponent plays the table as it is or takes ball in hand behind the head string. After a scratch only ball in hand is possible.',
      example:
        'The 5 flies off on the break. It stays out and your opponent likes the layout, so plays on.',
    },
    {
      ids: ['groups'],
      title: 'Open table and groups',
      text: 'After the break the table is always open: you may hit any ball first except the 8. The first ball that is legally pocketed as called decides the groups. If one group is already gone, you may claim it and shoot the 8.',
      example: 'You call the 11 and pot it. A solid drops too, but you still have the stripes.',
    },
    {
      ids: ['continue'],
      title: 'Calling shots and keeping the turn',
      text: 'Every shot after the break needs a ball and a pocket. The game suggests the obvious one; click a ball and then a pocket to change it. For the 8 you must always click the pocket. You keep shooting while the called ball drops in the called pocket. Other balls that fall stay down.',
      example:
        'You call the 4 in the side but it falls in the corner. It stays down and your turn ends.',
    },
    {
      ids: ['safety'],
      title: 'Safety',
      text: 'Press S before the shot to call a safety. The turn passes after it, even if you pocket a ball, and pocketed balls stay down. All fouls still apply.',
      example:
        'No good shot is left, so you call safety and hide the cue ball behind your own balls.',
    },
    {
      ...SCRATCH,
      text: 'If the cue ball is pocketed or leaves the table, the opponent has ball in hand anywhere.',
    },
    {
      ids: ['wrong-ball'],
      title: 'Wrong ball first',
      text: 'The first ball you hit must be from your group, or the 8 once your group is gone. Hitting nothing is a foul too. If two balls are hit at the same moment, the legal one counts as first. Penalty: ball in hand anywhere.',
      example: 'You have solids and the cue ball clips the 10 before the 3. Foul.',
    },
    { ...NO_RAIL, text: `${NO_RAIL.text} Penalty: ball in hand anywhere.` },
    {
      ids: ['off-table'],
      title: 'Ball off the table',
      text: 'Sending a ball off the table is a foul. It stays out. Penalty: ball in hand anywhere. If it is the 8, you lose the frame.',
      example:
        'A jump shot sends the 13 to the floor. It stays out and your opponent has ball in hand.',
    },
    { ...DOUBLE_HIT, text: `${DOUBLE_HIT.text} Penalty: ball in hand anywhere.` },
    {
      ids: ['head-string', 'placement'],
      title: 'Playing from behind the head string',
      text: 'With ball in hand behind the head string, the cue ball must start behind that line. It must cross the line before it hits a ball that is also behind it. A ball exactly on the line can be hit directly. If all your legal balls are behind the line, you may have the nearest one spotted. Breaking this gives ball in hand anywhere.',
      example:
        'Your only ball is behind the line. You bounce off the far rail first, or have it spotted.',
      diagram: 'head-string',
    },
    {
      ids: ['lose-eight'],
      title: 'Losing the frame',
      text: 'After the break you lose at once if you pocket the 8 on a foul, before your group is cleared (even on the same shot as your last ball), or in a pocket you did not call, or if the 8 leaves the table.',
      example: 'Your last solid and the 8 drop on the same shot. The 8 was early, so you lose.',
    },
    {
      ids: [],
      title: 'Spotting a ball',
      text: 'The ball goes on the foot spot. If that is taken, it goes as close as possible behind it on the line to the foot rail, and if that is full, in front of it.',
      example: 'The 3 is sitting on the foot spot, so the 8 goes right behind it, touching.',
      diagram: 'spotting',
    },
    {
      ids: [],
      title: 'Fouls in a row',
      text: 'There is no three-foul rule in 8-ball.',
      example: 'You foul four times in a row. Each one gives ball in hand, but the frame goes on.',
    },
    DOUBLES,
    STALEMATE,
    CONCEDE,
  ],
  '9-ball': [
    {
      ids: ['win'],
      title: 'How to win',
      text: 'Pocket the 9 on any legal shot, at any time, except a push-out.',
      example: 'You hit the 2 first, it knocks the 9 into the corner, and you win the frame.',
    },
    {
      ids: [],
      title: 'Rack',
      text: 'A tight diamond with the 1 at the front and the 9 in the middle, on the foot spot. The rest is random.',
      example: 'The 9 sits on the spot with four balls touching around it, and the 1 faces you.',
      diagram: 'rack-9',
    },
    {
      ids: ['break'],
      title: 'Break',
      text: 'Break from behind the head string and hit the 1 first. If nothing drops, at least 4 balls must reach a rail. Otherwise it is a foul: ball in hand anywhere.',
      example:
        'You miss the 1 and hit the ball next to it first. Foul, and your opponent places the cue ball.',
    },
    {
      ids: ['three-ball'],
      title: 'Three-ball rule',
      text: 'On the break, count the pocketed balls and the balls that stop past the head string, on your side. You need at least 3. If not, the opponent may play the table without a push-out, or hand it back to you, and then you may push out. A 9 pocketed on such a break is spotted.',
      example:
        'One ball drops and one passes the line: 2 of 3. Your opponent hands the table back.',
      diagram: 'three-ball',
    },
    {
      ids: ['push-out'],
      title: 'Push-out',
      text: 'On the shot right after a legal break you may declare a push-out. You do not have to hit any ball or rail, but other fouls count. The opponent then chooses who shoots next. A 9 pocketed on a push-out is spotted.',
      example:
        'You cannot see the 1. You push the cue ball to a tricky spot, and your opponent tells you to shoot.',
      diagram: 'push-out',
    },
    {
      ids: ['continue'],
      title: 'Turns',
      text: 'The cue ball must hit the lowest ball on the table first. If any ball drops on a legal shot, you keep the turn. Nothing is called.',
      example: 'The 3 is lowest. You hit it, and the 7 drops by luck. You shoot again.',
    },
    {
      ...SCRATCH,
      text: 'If the cue ball is pocketed or leaves the table, the opponent has ball in hand anywhere.',
    },
    {
      ids: ['wrong-ball'],
      title: 'Wrong ball first',
      text: 'The first ball you hit must be the lowest number on the table. Hitting nothing is a foul too. Penalty: ball in hand anywhere.',
      example: 'The 2 is lowest but you graze the 6 on the way. Foul.',
    },
    { ...NO_RAIL, text: `${NO_RAIL.text} Penalty: ball in hand anywhere.` },
    {
      ids: ['off-table'],
      title: 'Ball off the table',
      text: 'Sending a ball off the table is a foul with ball in hand anywhere. Only the 9 is spotted; other balls stay out.',
      example: 'The 4 jumps off the table. It stays out, and the next lowest ball is now on.',
    },
    { ...DOUBLE_HIT, text: `${DOUBLE_HIT.text} Penalty: ball in hand anywhere.` },
    {
      ids: ['placement', 'head-string'],
      title: 'Bad placement',
      text: 'On the break the cue ball must start behind the head string. The game only lets you put it in legal places.',
      example: 'You drag the cue ball over the head string before the break. It stops at the line.',
      diagram: 'head-string',
    },
    {
      ids: ['three-fouls'],
      title: 'Three fouls in a row',
      text: 'Three fouls in a row by the same player or team in one frame lose the frame. You are warned at two. Any shot without a foul resets the count.',
      example:
        'You have fouled twice in a row. You just touch the lowest ball and a rail to be safe again.',
    },
    {
      ids: [],
      title: 'Spotting the 9',
      text: 'The 9 returns to the foot spot when it drops on a foul or push-out, or leaves the table. If the spot is taken, it goes as close as possible behind it, and if that is full, in front.',
      example: 'You pot the 9 but scratch. The 9 comes back and your opponent has ball in hand.',
      diagram: 'spotting',
    },
    DOUBLES,
    STALEMATE,
    CONCEDE,
  ],
};
