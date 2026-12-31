# Last Frame

3D pool and snooker in the browser. It will be played with friends over peer-to-peer; the full plan is in [SPEC.md](SPEC.md).

## Status

Stage 1 of 6 is done: physics, pool and snooker tables, controls and solo practice.
Still to come: referees and the rules panel, online rooms, computer players, sound and final polish.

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
| Menu                   | Esc                                  |

## Run it locally

Needs Node 22 or newer.

```bash
npm ci
npm run dev
```

Checks: `npm run typecheck`, `npm run lint`, `npm run test`, `npm run test:e2e`, `npm run build`.
The end-to-end tests need a browser once: `npx playwright install chromium`.
