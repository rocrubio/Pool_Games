import type { RoomGame } from '../net/side';
import type { RuleId } from '../rules/types';

export type DiagramId =
  | 'rack-8'
  | 'rack-9'
  | 'rack-cutthroat'
  | 'rack-snooker'
  | 'colour-spots'
  | 'snookered'
  | 'free-ball'
  | 'miss'
  | 'spotting'
  | 'three-ball'
  | 'push-out'
  | 'head-string';

export interface RuleEntry {
  /** Rule ids from the referee that this entry explains. */
  ids: RuleId[];
  title: string;
  text: string;
  example: string;
  diagram?: DiagramId;
}

export type RulesTab = 'basics' | RoomGame;

export const TABS: [RulesTab, string][] = [
  ['basics', 'Basics and controls'],
  ['8-ball', '8-ball'],
  ['9-ball', '9-ball'],
  ['cutthroat', 'Cutthroat'],
  ['snooker', 'Snooker'],
  ['darts', 'Darts'],
  ['foosball', 'Foosball'],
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
  text: 'If nobody can make progress, all players can agree to rack again. The player who broke this frame breaks again. Computer players agree once nobody has pocketed a ball for six visits.',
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

const DARTS: RuleEntry[] = [
  {
    ids: [],
    title: 'Throwing',
    text: 'Point with the mouse. Hold the left button to draw back: a ring closes round your aim. Let go when it is smallest. Too early lands low, too late lands high. Shift steadies your hand for a moment, and dragging with the right button looks about.',
    example:
      'You aim at the treble 20 and let go just after the ring has opened again: the dart lands a little above it.',
  },
  {
    ids: [],
    title: 'Board and turns',
    text: 'Two to four play, each for themselves, or two against two. Each visit is three darts. A dart in the thin outer ring counts double, in the inner ring treble. The green middle is 25 and the red bull 50.',
    example: 'Treble 20, single 20 and double 5 make a visit of 90.',
  },
  {
    ids: [],
    title: '501 and 301',
    text: 'Every dart counts down. You have to finish on exactly zero. With double out the last dart must be a double or the bull. Going below zero, or to 1, or to zero without the double, is a bust: the visit counts nothing and ends.',
    example: 'You need 32. Double 16 wins the leg. A single 16 leaves 16, so throw double 8 next.',
  },
  {
    ids: [],
    title: 'Cricket',
    text: 'Only 15 to 20 and the bull count. Three marks close a number for your side; a double is two marks and a treble three. Further hits on a number you have closed score its value until the others close it too. Close everything with at least as many points as anyone to win.',
    example: 'You have closed 20 and your rival has not: another single 20 gives you 20 points.',
  },
  {
    ids: [],
    title: 'Round the clock',
    text: 'Hit 1, 2, 3 and so on up to 20 in order, then the bull. Singles, doubles and trebles each move you on one step. In a team both throw for the same number.',
    example: 'You are on 7. A treble 7 moves you to 8, not further.',
  },
  {
    ids: [],
    title: 'Legs and practice',
    text: 'A match is the best of 1, 3 or 5 legs, and who starts changes every leg. With three or four players on their own, the first to 1, 2 or 3 legs wins. In practice you choose a target and count your hits. While a regular throws, Space shows the rest of their visit at once.',
    example: 'Choose treble 19 in practice and see how many of thirty darts find it.',
  },
];

const FOOSBALL: RuleEntry[] = [
  {
    ids: [],
    title: 'The bars',
    text: 'Keeper, defence, midfield and attack. Keeper: Q up, W shoot, E down. Defence: U, I, O. Midfield: A, S, D. Attack: J, K, L. Up is away from you. All bars work at once. A tap moves a little step, holding slides fast, and Shift makes it finer.',
    example: 'Hold A to slide your midfield away from you while K winds up your attack.',
  },
  {
    ids: [],
    title: 'Shooting and passing',
    text: 'Hold a shoot key to swing the players back, longer for harder, and let go to shoot. A short tap is a soft touch for a pass. No bar can spin.',
    example: 'Tap S to nudge the ball on to your attack, then hold K for half a second and let go.',
  },
  {
    ids: [],
    title: 'Tilting',
    text: 'Hold Space and then a shoot key to tip those players slowly forward. That holds a ball still under a foot, drags it or lets it roll, and brings a ball from behind the heels to the front. Letting go brings them back without a shot.',
    example:
      'The ball stops behind your attack: tilt with Space and K, then slide to drag it forward.',
  },
  {
    ids: [],
    title: 'Goals and kick-off',
    text: 'The first to 3, 5 or 7 goals wins the game; a match is one game or the best of three. Each game starts with the ball rolling in from the side. After a goal the side that conceded kicks off from its midfield by pressing S, and nobody may touch the ball before one of its players has.',
    example: 'You concede. Press S and the ball rolls in front of your middle midfielder.',
  },
  {
    ids: [],
    title: 'Dead balls and pauses',
    text: 'A ball that lies where nobody can reach it, leaves the table or stays on one bar for 15 seconds is replaced through the side. Esc stops play for everyone, and any player goes on with a countdown of three.',
    example: 'The ball stops out of reach near a corner: after a few seconds a new one rolls in.',
  },
  {
    ids: [],
    title: 'Two a side',
    text: 'One partner takes keeper and defence, the other midfield and attack. Either presses T to ask to swap and the other presses T to agree; you change at the next stop. Computer partners always agree.',
    example: 'Your partner keeps conceding: press T, and after the goal you take the defence.',
  },
  {
    ids: [],
    title: 'Practice',
    text: 'You play alone: the other side has its players lifted out of the way, so the whole table is yours. The ball comes in through the side hole, and R brings it back.',
    example: 'Practise passing from midfield to attack, and press R when the ball is lost.',
  },
];

export const RULES: Record<RulesTab, RuleEntry[]> = {
  darts: DARTS,
  foosball: FOOSBALL,
  basics: [
    {
      ids: [],
      title: 'Taking a shot',
      text: 'Turn the cue with A and D, and set the power with W and S or the mouse wheel. Hold Shift for fine steps. Only Space shoots. Shots are ignored while balls move.',
      example:
        'Aim roughly at the ball, hold Shift to line it up, press W until 40% and then Space.',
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
      text: 'A match is 1 frame or best of 3, 5 or 7. In cutthroat it is the first player to 1, 2, 3 or 4 frames. Who breaks first is random, and the break then alternates.',
      example: 'In a best of 5, the first side to win 3 frames wins the match.',
    },
    {
      ids: [],
      title: 'Playing online',
      text: "One person creates a room and shares the code or link. Up to 4 people fit, players and watchers together. The room lives in the host's browser: if the host reloads the page, everyone reconnects. If a player drops out, the match waits for them. Press Enter to chat.",
      example:
        'Ana creates a room and sends the link. Bo opens it, sits down, and Ana starts a frame of snooker.',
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
  cutthroat: [
    {
      ids: ['win'],
      title: 'How to win',
      text: 'Cutthroat is for exactly 3 players. Everyone owns five balls. Pocket the balls of the other two: the last player with a ball on the table wins. If one shot removes the last balls of everyone still in, the shooter wins. This is not an official game; these are common house rules.',
      example:
        'Only your 12 and the 4 of another player are left. You pot the 4 and win the frame.',
    },
    {
      ids: [],
      title: 'Rack',
      text: 'A tight triangle with its tip on the foot spot. The 1, the 6 and the 11 are in the three corners. The rest is random.',
      example: 'The 6 is at the tip, and the 1 and the 11 are in the back corners.',
      diagram: 'rack-cutthroat',
    },
    {
      ids: ['groups'],
      title: 'Who owns which balls',
      text: 'Whoever breaks owns 1 to 5, the next player 6 to 10 and the third 11 to 15. The break moves to the next player every frame, so the groups move too.',
      example: 'Bo breaks this frame and owns 1 to 5. Cy has 6 to 10 and Ana 11 to 15.',
    },
    {
      ids: ['break'],
      title: 'Break',
      text: 'Break from behind the head string. You may hit any ball first. A ball must be pocketed or at least 4 balls must reach a rail. Otherwise the balls are racked again and the same player breaks again. A foul on the break counts like any other foul.',
      example:
        'You hit softly and only 3 balls reach a rail. The rack is set again and you break again.',
    },
    {
      ids: ['continue'],
      title: 'Turns',
      text: 'You keep shooting while each legal shot pockets at least one ball of another player. Nothing is called.',
      example:
        'You own 6 to 10. You pot the 2, so you shoot again. Then you miss and the next player shoots.',
    },
    {
      ids: ['own-ball'],
      title: 'Pocketing your own ball',
      text: 'Your own balls that drop stay down. If only your own drop, your turn ends, but it is not a foul.',
      example: 'You hit the 3 and it knocks your own 8 in. The 8 is gone and the turn passes.',
    },
    {
      ids: ['wrong-ball'],
      title: 'Wrong ball first',
      text: 'After the break the first ball you hit must belong to another player. Hitting your own first, or nothing at all, is a foul.',
      example: 'You own 11 to 15 and the cue ball clips the 14 before the 5. Foul.',
    },
    {
      ...SCRATCH,
      text: 'If the cue ball is pocketed or leaves the table, it is a foul. The next player has ball in hand anywhere.',
    },
    NO_RAIL,
    {
      ids: ['off-table'],
      title: 'Ball off the table',
      text: 'Sending a ball off the table is a foul. A ball of another player comes back to the table; your own stays out.',
      example:
        'You send the 9 of another player to the floor. The 9 is spotted and the turn passes.',
    },
    DOUBLE_HIT,
    {
      ids: ['spot-back'],
      title: 'What a foul costs',
      text: 'Balls of other players that dropped on the foul shot come back. On top of that, each opponent gets one more of their pocketed balls back, if they have one. The next player has ball in hand anywhere.',
      example:
        'You pot the 7 and scratch. The 7 comes back, and each opponent also recovers one ball lost earlier.',
      diagram: 'spotting',
    },
    {
      ids: ['out'],
      title: 'Out of the frame',
      text: 'A player with no balls left is out and skipped. If a foul brings a ball of theirs back, they are in again.',
      example: 'Bo has no balls left. Cy scratches, Bo gets the 8 back and plays again.',
    },
    {
      ids: ['placement', 'head-string'],
      title: 'Placing the cue ball',
      text: 'On the break the cue ball must start behind the head string. After a foul it goes anywhere. The game only lets you put it in legal places.',
      example: 'You drag the cue ball over the head string before the break. It stops at the line.',
      diagram: 'head-string',
    },
    STALEMATE,
    {
      ids: ['concede'],
      title: 'Conceding',
      text: 'A player can give up the match. Their balls leave the table and the other two play on. If only one player remains, that player wins the match.',
      example: 'Cy has to go and concedes. Ana and Bo finish the match without the balls of Cy.',
    },
  ],
  snooker: [
    {
      ids: ['win'],
      title: 'How to win',
      text: 'Score more points than the other side before the table is cleared. Red is worth 1, yellow 2, green 3, brown 4, blue 5, pink 6 and black 7. Fouls give points to the opponent.',
      example: 'You lead 52 to 40 when the black drops. The frame is yours.',
    },
    {
      ids: [],
      title: 'Table and rack',
      text: 'The reds form a triangle right behind the pink without touching it. Yellow, brown and green stand on the baulk line, blue in the middle, pink and black towards the top. You can play with 15, 10 or 6 reds: 5, 4 or 3 rows. With 10 reds nothing else changes.',
      example: 'With 6 reds the triangle has only 3 rows, so frames are much shorter.',
      diagram: 'rack-snooker',
    },
    {
      ids: ['from-d'],
      title: 'Playing from the D',
      text: 'The first shot, and any shot after the cue ball was potted or left the table, is played from the D. The cue ball may stand on its lines or inside and can be played in any direction. Playing from outside is a foul worth the ball on, at least 4.',
      example:
        'Your opponent pots the cue ball. You place it inside the D and may even play backwards.',
    },
    {
      ids: ['red-then-colour'],
      title: 'Red, then colour',
      text: 'Pot a red, then a colour, then a red again, and so on. A potted red stays down and a colour comes back. Several reds in one shot count 1 each. When you pot nothing, the turn passes.',
      example: 'Red, black, red, blue, and then a miss: 1 + 7 + 1 + 5 is a break of 14.',
    },
    {
      ids: [],
      title: 'Naming the colour',
      text: 'After a red you must play one certain colour. The game picks the one you aim at and shows a ring around it. Click another colour to change it before you shoot.',
      example:
        'Pink and black are close together. You click the black, so hitting the pink first is a foul.',
    },
    {
      ids: ['clearance'],
      title: 'Clearing the colours',
      text: 'After the last red and the colour that follows it, pot the colours from the lowest to the highest value. Now they stay down.',
      example:
        'The last red and a black are down, and the black came back. Yellow is next, then green.',
    },
    {
      ids: [],
      title: 'Colours go back to their spots',
      text: 'A colour returns to its own spot. If that is taken, it goes to the free spot with the highest value. If every spot is taken, it goes as close as possible to its own spot, towards the top cushion, without touching a ball.',
      example:
        'The pink rolled onto the black spot. You pot the black, and it goes to the pink spot.',
      diagram: 'colour-spots',
    },
    {
      ids: ['cue-ball'],
      title: 'Cue ball potted, off the table or hitting nothing',
      text: 'These are fouls worth the value of the ball on, at least 4. After a potted cue ball the next shot is played from the D.',
      example: 'You pot the blue as named, but the cue ball follows it in. Your opponent gets 5.',
    },
    {
      ids: ['not-on'],
      title: 'Ball that is not on',
      text: 'Hitting a wrong ball first, or potting one that is not on, is a foul. It costs the higher value of the ball on and the ball involved, at least 4 and at most 7. Only the most expensive foul of a shot counts, and nothing is scored from that shot. Points from before stay.',
      example: 'Red is on, but you hit the pink first. Your opponent gets 6.',
    },
    {
      ids: ['off-table'],
      title: 'Ball off the table',
      text: 'Sending a ball off the table costs the higher value of that ball and the ball on, at least 4. A red stays out, a colour goes back to its spot.',
      example:
        'The black flies off while you play a red. Your opponent gets 7 and the black is spotted.',
    },
    {
      ids: ['two-balls'],
      title: 'Two balls at once',
      text: 'Hitting two balls at the same moment is a foul, unless both are reds when red is on, or a free ball together with a ball on. It costs the higher value of the two, at least 4.',
      example:
        'Blue is on and the cue ball touches the blue and the black at the same moment. That is 7 away.',
    },
    {
      ...DOUBLE_HIT,
      text: `${DOUBLE_HIT.text.replace(' If the two balls are touching, you may play into the ball.', '')} It costs the higher value of the ball on and the ball involved, at least 4.`,
      example:
        'The cue ball is 3 mm from the green and you shoot straight at it. The tip would hit twice, so it is a foul.',
    },
    {
      ids: ['touching', 'push'],
      title: 'Touching ball',
      text: 'The game tells you when the cue ball touches another ball. You must play away without moving it. Moving it is a push, a foul worth the higher value of the ball on and that ball, at least 4. If the touching ball is on, you do not have to hit anything else.',
      example:
        'The cue ball rests against a red and red is on. You roll it gently away, and that is a legal shot.',
    },
    {
      ids: ['jump'],
      title: 'Jump shot',
      text: 'The cue ball may not go over a ball. It costs the value of the ball on, at least 4. It is not a jump if the cue ball first hits a ball and then hops over it by accident.',
      example:
        'You raise the cue and clear the brown to reach a red. In snooker that is a foul worth 4.',
    },
    {
      ids: ['seven'],
      title: 'Fouls worth 7',
      text: 'Playing at reds in two shots in a row costs 7. So does a foul after a red before any colour was named.',
      example: 'You pot a red and then shoot at another red. Your opponent gets 7.',
    },
    {
      ids: ['after-foul'],
      title: 'After a foul',
      text: 'The opponent gets the points and chooses: play from where the balls are, or make the same player shoot again.',
      example: 'You foul, but the table is a mess. Your opponent tells you to shoot again.',
    },
    {
      ids: ['free-ball'],
      title: 'Snookered and free ball',
      text: 'You are snookered when you cannot reach both edges of any ball on in a straight line. If that happens right after a foul, you have a free ball: name any other ball and it counts as the ball on, with its value. If it drops, it goes back to its spot. You must hit it first, or together with a ball on. You may not leave the opponent snookered behind it, except when only pink and black remain. If you make the opponent shoot again, there is no free ball.',
      example:
        'After a foul the green hides every red. You name the green, pot it for 1 point, and then play a colour.',
      diagram: 'free-ball',
    },
    {
      ids: [],
      title: 'What counts as snookered',
      text: 'Both edges of a ball on must be free. If only one edge can be hit, you are snookered. With the cue ball in hand, it must be true from every point of the D.',
      example:
        'You can clip the left side of the red, but the brown covers the right side. Snookered.',
      diagram: 'snookered',
    },
    {
      ids: ['miss'],
      title: 'Foul and a miss',
      text: 'If you fail to hit a ball on first, the referee calls a miss. The opponent gets one more option: all balls go back and you shoot again. There is no miss if a side needed penalty points to win before or after the shot, or if the ball could not be reached at all.',
      example:
        'You try to escape off two cushions and hit nothing. Your opponent has the balls put back, and you try again.',
      diagram: 'miss',
    },
    {
      ids: ['miss-frame'],
      title: 'Three misses with a clear path',
      text: 'If you could hit a ball on full in a straight line and you miss twice in a row from that position, you are warned. A third miss loses the frame. The count ends when someone plays from where the balls are.',
      example:
        'You try a very thin safety twice and miss both. Now hit the red fuller, or you lose the frame.',
    },
    {
      ids: ['black-end'],
      title: 'End of the frame',
      text: 'When only the black is left, the first pot or foul ends the frame. If the scores are then level, the black goes back to its spot, chance decides who plays from the D, and the next pot or foul decides.',
      example: 'You pot the black and it is 60 to 60. The black returns, and whoever pots it wins.',
    },
    {
      ids: ['claim'],
      title: 'Claiming the frame',
      text: 'If only the black is left and you lead by more than 7, you may claim the frame when it is your turn.',
      example: 'You lead by 12 with only the black left. Press "Claim the frame" and it is over.',
    },
    {
      ids: ['six-reds'],
      title: 'Special rules with 6 reds',
      text: 'After 4 misses in a row from the same position you are warned. After a fifth, the balls are not put back again: the opponent plays, makes you play, or takes the cue ball anywhere on the table. That last option is not given if penalty points are needed. Also, after a red you may not leave the opponent snookered behind the colour you named.',
      example:
        'You pot a red, name the brown and roll up behind it so no red can be seen. That is a foul.',
    },
    DOUBLES,
    {
      ids: [],
      title: 'Doubles after a foul',
      text: 'When a side is told to shoot again, the same player shoots, not the partner.',
      example: 'Ana fouls and the opponents say "shoot again". Ana plays, not Cy.',
    },
    STALEMATE,
    {
      ids: ['concede'],
      title: 'Conceding',
      text: 'You can give up the match at any time. You can give up a single frame only when you need penalty points to win it. In doubles both partners must agree.',
      example: 'You are 40 behind with 27 points left on the table. You may concede the frame.',
    },
  ],
};
