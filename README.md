# Last Frame

3D pool and snooker in the browser. Play with friends over peer-to-peer; the full plan is in [SPEC.md](SPEC.md).

## What is in it

- 8-ball, 9-ball, cutthroat and snooker, each with a referee that knows the rules and says why something is a foul.
- A basement club as the menu. Click things in the room, or use the keys 1 to 8.
- Five regulars to play against, from a beginner to a former champion, with no network needed once the page has loaded.
- Practice alone, share one screen, or play online with friends.
- A cue you put together yourself, a jukebox with three records, and a house book that keeps track of whom you have beaten.
- The table, the room, the people, the sounds and the music are all made in code.
- Results, settings and your name stay in your browser. The house book has a button that clears everything.

## Play with friends

1. Choose "Online", type your name and create a room.
2. Send the link or the 6-character code. Up to 4 people fit in a room, players and watchers together.
3. Pick the game and the seats, then start. The host can also give a seat to one of the regulars, now or when someone drops out. Seats 1 and 3 play against 2 and 4; cutthroat needs exactly 3 players.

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
| Hide or show the keys   | H                                    |
| Pause, step back        | Esc                                  |

## Publishing

`.github/workflows/deploy.yml` checks, builds and publishes the site to GitHub Pages on every push to `master`. It needs "GitHub Actions" as the source under Settings, Pages in the repository.

## Other people's work in it

Two fonts under the SIL Open Font License, Abril Fatface and Figtree, and the libraries three.js and PeerJS under the MIT License. The texts are in [public/licences.txt](public/licences.txt) and ship with the site.

## Run it locally

Needs Node 22 or newer.

```bash
npm ci
npm run dev
```

Checks: `npm run typecheck`, `npm run lint`, `npm run test`, `npm run test:e2e`, `npm run build`.
The end-to-end tests need a browser once: `npx playwright install chromium`.
