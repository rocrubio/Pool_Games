# Last Frame

3D pool and snooker in the browser. It will be played with friends over peer-to-peer; the full plan is in [SPEC.md](SPEC.md).

## Status

Stages 1 and 2 of 6 are done: physics, pool and snooker tables, controls, solo practice, the 8-ball and 9-ball referees, their rules panel, and matches for 2 or 4 players on one screen.
Still to come: cutthroat and snooker referees, online rooms, computer players, sound and final polish.

## Controls

| Action                 | Input                                |
| ---------------------- | ------------------------------------ |
| Aim                    | Move the mouse                       |
| Fine aim               | Hold Shift                           |
| Power                  | Mouse wheel                          |
| Shoot                  | Space or left click                  |
| Spin                   | Drag the dot on the ball, Alt + drag |
| Raise the cue          | Alt + wheel                          |
| Chalk                  | C                                    |
| Reset spin and cue     | R                                    |
| Look around, zoom      | Right-drag, Ctrl + wheel             |
| Aim, top and free view | V                                    |
| Call a shot (8-ball)   | Click a ball, then a pocket          |
| Call a safety (8-ball) | S                                    |
| Menu                   | Esc                                  |

## Run it locally

Needs Node 22 or newer.

```bash
npm ci
npm run dev
```

Checks: `npm run typecheck`, `npm run lint`, `npm run test`, `npm run test:e2e`, `npm run build`.
The end-to-end tests need a browser once: `npx playwright install chromium`.
