# Last Frame

3D pool and snooker in the browser. Play with friends over peer-to-peer; the full plan is in [SPEC.md](SPEC.md).

## Status

Stages 1 to 4 of 6 are done: physics, controls, practice, referees and rules for 8-ball, 9-ball, cutthroat and snooker, matches on one screen, and online rooms.
Still to come: computer players, sound, statistics and final polish.

## Play with friends

1. Choose "Play with friends online", type your name and create a room.
2. Send the link or the 6-character code. Up to 4 people fit in a room, players and watchers together.
3. Pick the game and the seats, then start. Seats 1 and 3 play against 2 and 4; cutthroat needs exactly 3 players.

The room lives in the host's browser, so the host keeps the page open. After a reload, host and guests come back to the same match.
Browsers connect directly to each other. The public PeerJS server only introduces them, and a public STUN server helps them find each other. Some strict networks block direct links, and there is no relay server.

## Controls

| Action                  | Input                                |
| ----------------------- | ------------------------------------ |
| Aim                     | Move the mouse                       |
| Fine aim                | Hold Shift                           |
| Power                   | Mouse wheel                          |
| Shoot                   | Space or left click                  |
| Spin                    | Drag the dot on the ball, Alt + drag |
| Raise the cue           | Alt + wheel                          |
| Chalk                   | C                                    |
| Reset spin and cue      | R                                    |
| Look around, zoom       | Right-drag, Ctrl + wheel             |
| Aim, top and free view  | V                                    |
| Call a shot (8-ball)    | Click a ball, then a pocket          |
| Call a safety (8-ball)  | S                                    |
| Name a colour (snooker) | Click a ball                         |
| Chat (online)           | Enter opens and sends, Esc closes    |
| Menu                    | Esc                                  |

## Run it locally

Needs Node 22 or newer.

```bash
npm ci
npm run dev
```

Checks: `npm run typecheck`, `npm run lint`, `npm run test`, `npm run test:e2e`, `npm run build`.
The end-to-end tests need a browser once: `npx playwright install chromium`.
