# Last Frame

3D pool, snooker, darts and Spanish table football in the browser. Play with friends over peer-to-peer; the full plan is in [SPEC.md](SPEC.md).

## What is in it

- 8-ball, 9-ball, cutthroat and snooker, each with a referee that knows the rules and says why something is a foul.
- Darts on a steel-tip board: 501 and 301, cricket, round the clock and practice, for two to four players or two against two. You aim with the mouse and time the release.
- Foosball (futbolín) on a rustic Spanish table with its own ball physics: one against one, two against two with a swap of halves, and practice with the whole table to yourself.
- A basement club you walk about in. There is no menu: go to a table to play, to the jukebox for another record, to the bar for a drink, to the notice board by the way in for settings and how to play. A name shows when you come near something or point at it.
- Panels built like a 1950s bar machine: chrome, enamel, paper title cards and lit keys.
- A mirror where you put together your own person. Friends in a room see you walk about as that person.
- Five regulars to play against, from a beginner to a former champion, with no network needed once the page has loaded.
- A bar with a bartender. You drink sip by sip, can put the glass down on a counter or a side table and pick it up later, and a drunkmeter shows how you are. Drink blurs your aim for a while; water and coffee help.
- The ball you have to hit is marked whenever there is only one.
- Games you leave are kept, and you can go on with them later.
- Practice alone, play the regulars, or play online with friends.
- A cue you put together yourself, a jukebox with seven records, and a house book that keeps track of whom you have beaten.
- The table, the room, the people, the sounds and the music are all made in code.
- Results, settings and your name stay in your browser. The house book has a button that clears everything.

## Play with friends

1. Walk to the telephone box (or choose "Play online" at a table), type your name and create a room.
2. Send the link or the 6-character code. Up to 4 people fit in a room, players and watchers together.
3. Everyone is in the club together, and sees the glass in your hand and the ones left on the tables. Walk to a table, or open the room panel, to propose a game. Anyone can change the game, the terms and the seats, or give a free seat to one of the regulars.
4. The match starts as soon as everyone seated has pressed "I'm ready". Seats 1 and 3 play against 2 and 4; cutthroat needs exactly 3 players.
5. "Leave the table, keep the game" in the pause menu puts a match aside for everyone. Play something else and go on with it later.

The room lives in the host's browser, so the host keeps the page open. After a reload, host and guests come back to the same match.
Browsers connect directly to each other. The public PeerJS server only introduces them, and a public STUN server helps them find each other. Some strict networks block direct links, and there is no relay server.

## Controls

In the club:

| Action                    | Input                                      |
| ------------------------- | ------------------------------------------ |
| Walk, faster              | W A S D or the arrows, with Shift          |
| Look around               | Drag                                       |
| Use what is near          | E, or click what you see, from anywhere    |
| Settings, how to play     | The notice board by the way in             |
| The rules                 | Any game's panel, the room or a pause menu |
| Sip your drink            | X, hold it to drink up                     |
| Put the glass down, or up | B                                          |
| Step back from a panel    | Esc                                        |

At the table:

| Action                  | Input                                   |
| ----------------------- | --------------------------------------- |
| Aim                     | A and D, or ← and →                     |
| Power                   | W and S, or ↑ and ↓, or the mouse wheel |
| Much finer              | Hold Shift                              |
| Shoot                   | Space                                   |
| Spin                    | Drag the dot on the ball, or Alt + drag |
| Raise the cue           | Alt + wheel                             |
| Chalk                   | C                                       |
| Reset spin and cue      | R                                       |
| Look around, zoom       | Drag, Ctrl + wheel                      |
| Aim, top and free view  | V                                       |
| Ball in hand            | Drag the cue ball                       |
| Call a shot (8-ball)    | Click a ball, then a pocket             |
| Call a safety (8-ball)  | F                                       |
| Name a colour (snooker) | Click a ball                            |
| Chat (online)           | Enter opens and sends, Esc closes       |
| Sip, put the glass down | X, B, between your own shots            |
| Hide or show the keys   | H                                       |
| Pause, step back        | Esc                                     |

At darts:

| Action                 | Input                                 |
| ---------------------- | ------------------------------------- |
| Aim                    | Mouse                                 |
| Draw back and throw    | Hold the left button, let go          |
| Steady the hand        | Shift                                 |
| Skip a regular's visit | Space                                 |
| Look around, closer    | Drag with the right button, the wheel |

At foosball:

| Action                   | Input           |
| ------------------------ | --------------- |
| Keeper: up, shoot, down  | Q W E           |
| Defence                  | U I O           |
| Midfield                 | A S D           |
| Attack                   | J K L           |
| Finer                    | Hold Shift      |
| Tilt the players         | Space and shoot |
| Swap halves (two a side) | T               |
| New ball in practice     | R               |
| Look around, closer      | Drag, the wheel |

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

Checks: `npm run typecheck`, `npm run lint`, `npm run test`, `npm run test:ladder`, `npm run test:e2e`, `npm run build`.
The end-to-end tests need a browser once: `npx playwright install chromium`.
