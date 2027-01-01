# Last Frame: specification

3D pool and snooker in the browser, played with friends over peer-to-peer, published on GitHub Pages.

This file is the single source of truth for anyone (person or agent) building the game. If something here is unclear or missing, ask the owner before building on a guess.

---

## 1. Product summary

| Topic | Decision |
|---|---|
| Name | Last Frame |
| Games | 8-ball, 9-ball, snooker (15, 10 or 6 reds), cutthroat (exactly 3 players) |
| View | First person: a real room seen from eye height. You walk about in it with the keys, and the camera glides to whatever you use. Your own hands hold the cue |
| Setting | Late-night basement club: brick, dark wood, bottle-green leather, neon, low lamps over several tables, rain on the windows, a few regulars about. Original design |
| Devices | Desktop only, mouse and keyboard. Current Chrome, Edge, Firefox, Safari. Minimum window 1280×720 |
| Language | English only |
| Rooms | At most 4 people per room, players and watchers together |
| Teams | 1v1 or 2v2 in 8-ball, 9-ball and snooker |
| You | Each player puts together a person of their own in the mirror. The regulars are people you play against, never characters to choose |
| Bots | 5 regulars from weak to strong, in all games, offline and filling empty seats online |
| Modes | Online room, vs computer, solo practice |
| Network | Peer-to-peer (WebRTC) using the free public PeerJS broker |
| Rules | Official (WPA for pool, WPBSA for snooker), with an in-game rules panel with examples |
| Turn timer | None |
| Hosting | GitHub Pages, public repo `rocrubio/Pool_Games`, path `/Pool_Games/` |

**Not in this version:** phone or touch controls, voice chat, accounts, leaderboards, matchmaking with strangers, other languages, saved replays.

**Inspiration, not copy:** `playpoolwith.me` is a reference for atmosphere and feel only. The mood may be similar: a room that is the menu, a picker lying on the table, warm lamps. It must not look like a copy: our own room and opening view, bottle green with brass and cream in the interface, our own shot dial. Do not reuse its name, code, art, sounds, music, characters or text, and do not copy its layout or controls.

---

## 2. Public repository rules

The repository is public. Never commit:

- Real names, email addresses, local file paths, machine names, tokens or keys.
- Rulebook PDFs or text copied from them. The WPBSA rulebook is all rights reserved. Write every rule explanation in our own words.
- Third-party art, sounds, music, fonts or models without a licence that allows it.

Commits use the repo-local git identity already configured (`rocrubio` with the GitHub no-reply address). Do not change it. `package.json` `author` is `rocrubio` or absent.

---

## 3. Technology

- TypeScript (strict), Vite, Three.js (WebGL2).
- PeerJS for signaling and data channels.
- UI as HTML/CSS overlay over the canvas. No UI framework unless a clear need appears.
- Web Audio API for all sound and music, synthesized in code.
- Web Worker for physics simulation used by bots and aim prediction.
- Vitest (unit), Playwright (end to end), ESLint, Prettier.
- Node 22 or newer.

### 3.1 Commands (must exist in `package.json`)

| Command | What it does |
|---|---|
| `npm ci` | Install exact dependencies |
| `npm run dev` | Local dev server |
| `npm run build` | Production build into `dist/` |
| `npm run preview` | Serve the built `dist/` |
| `npm run typecheck` | `tsc --noEmit` |
| `npm run lint` | ESLint, zero warnings |
| `npm run test` | Vitest, single run |
| `npm run test:e2e` | Playwright, starts its own servers, including a local PeerJS server so tests do not depend on the public broker |

### 3.2 Layout

```
src/
  physics/    pure TS: ball motion, collisions, cushions, pockets, cue strike. No DOM, no Three.js
  rules/      pure TS: one referee per game, shared turn/match logic
  bots/       shot search and decisions, runs in a worker
  net/        room, host authority, protocol, rejoin
  render/     Three.js scene, procedural models, materials, lights, cameras
  input/      mouse and keyboard
  ui/         menus, lobby, HUD, chat, rules panel, settings, stats
  audio/      sound effects and music
  game/       ties the above together (state machine)
  characters/ the regulars, and the people players put together
tests/        unit and e2e
.github/workflows/  CI and Pages deploy
```

`physics/` and `rules/` must not import from `render/`, `ui/`, `net/` or `audio/`.

---

## 4. Controls

Letters stand for places on the keyboard, so they sit the same on every layout.

### 4.1 Walking about the club

| Action | Input |
|---|---|
| Walk | W and S or ↑ and ↓: forwards and back. A and D or ← and →: step sideways |
| Walk faster | Hold Shift |
| Look around | Drag with the mouse |
| Use what you are near or look at | E, or a click. A small prompt says what it is |
| Go straight to a place | Click it, even from far away, or press its number on the card (1 to 9, 0) |
| Step back | Esc |

- Nobody walks through walls, furniture or tables; you slide along them. People are in the way only softly.
- Keys do nothing while a panel is open or a text field has the focus, and are let go when the window loses focus.
- Steps are heard softly. The head bobs a little, not at all with reduced motion.

### 4.2 At the table

| Action | Input |
|---|---|
| Aim | A and D or ← and →. A tap turns 0.15°, holding turns on and gets faster |
| Power | W and S or ↑ and ↓, or the mouse wheel. The ring of the shot dial shows 0 to 100% and where the last shot was |
| **Fine** | **Hold Shift with any of these: about 8× finer** |
| Shoot | Space, and nothing else. A click never shoots |
| Spin (tip position) | Drag the dot on the ball in the shot dial, or Alt + drag anywhere |
| Raise the cue | Alt + wheel (0° to 85°), for jump and massé |
| Chalk | C |
| Reset spin and elevation | R |
| Look around | Drag, with the left or the right button |
| Zoom | Ctrl + wheel |
| Change view (aim / top / free) | V |
| Ball in hand | Drag the cue ball |
| Call ball and pocket (8-ball) | Click a ball, then click a pocket |
| Safety (8-ball) | F toggle |
| Chat | Enter opens, Enter sends, Esc closes |
| Hide or show the keys | H |
| Menu / settings | Esc |

- Moving the mouse without a button changes nothing.
- The speed of a held key does not depend on the frame rate. Both directions at once cancel out. Any angle can be set to about 0.02°.
- Aim speed and the factor of Shift are adjustable in settings.
- A shot needs power above 0. Shot inputs are ignored while balls move, while chat is focused, and when it is not your turn.
- While waiting, a player can move the camera freely and sees the shooter's cue and aim moving (without aim-help lines).
- The keys that matter now are listed at the bottom of the screen.

### 4.3 The ball on

Whenever the rules leave exactly one ball that may be hit first, it is marked: a softly pulsing gold ring on the cloth and a small marker above it that other balls do not hide. That is always so in 9-ball, and in snooker for a named colour, the last red and the colours at the end. It is shown at every aim-help level, calmer while somebody else plays, without the pulse with reduced motion, and the interface names it ("Ball on: the 3"). If several balls are legal there is no mark.

---

## 5. Aim help (host chooses, same for everyone)

| Level | Shows |
|---|---|
| 1 None | Cue only |
| 2 Line | Cue-ball line up to first contact, with ghost ball |
| 3 Directions | Level 2 plus short stubs for object-ball and cue-ball direction after contact |
| 4 Near path | Predicted paths of cue ball and first object ball, including spin and throw, up to each ball's first cushion bounce |
| 5 Full path | Predicted paths of all moving balls with every bounce, pockets highlighted |

Levels 4 and 5 use the same physics code as the real shot, with the current power, spin and elevation. Miscue randomness is not predicted. In practice and offline modes the player picks the level.

---

## 6. Physics

Realism is a main goal. The simulation must be deterministic for the same input and seed, and independent of frame rate. Use event-based (analytic) simulation or a fixed step small enough that no ball can tunnel through a ball, cushion or jaw at maximum speed.

### 6.1 Must be modelled

- Ball states: sliding, rolling, spinning in place, airborne, stationary. Full 3D angular velocity.
- Stun, follow, draw, side spin, swerve with a raised cue, massé.
- Cue-tip offset and cue elevation at the strike, cue mass, slight cue-ball deflection with side spin.
- Ball-ball collisions with restitution and friction (throw, spin transfer). Simultaneous contacts in a tight rack must spread properly on the break.
- Cushions with speed- and spin-dependent rebound.
- Pocket geometry with jaws and shelf: balls can rattle, hang on the lip or jump out.
- Jump shots: ball leaves the cloth, lands, bounces; balls can leave the table.
- Frozen balls (ball-ball and ball-cushion) detected exactly.

### 6.2 Table data

| | Pool | Snooker |
|---|---|---|
| Playing surface | 2.540 × 1.270 m | 3.569 × 1.778 m |
| Ball diameter | 57.15 mm | 52.5 mm |
| Ball mass | 170 g | about 142 g |
| Pockets | corner about 120 mm, side about 133 mm mouth | tighter, rounded jaws, per standard templates |
| Markings | head string, head spot, foot spot | baulk line 737 mm from baulk cushion; D radius 292 mm; yellow, green, brown on the baulk line; blue centre; pink midway between blue and top cushion; black 324 mm from top cushion |

Values (all in one config file, tuned against published measurements):

- Cloth: sliding friction 0.20 (pool) and 0.212 (snooker), rolling friction 0.010 and 0.0127. Nap is not modelled.
- Balls: restitution 0.965, falling slightly with speed; friction 0.00995 + 0.108·e^(−1.088·slip speed), so slow cuts throw more than fast ones.
- Cushions: impulse integration with friction on both cushion and cloth (Mathavan 2010).
- Cue: full power sends the cue ball off at 9.6 m/s; half power at about 3.5 m/s.
- Racks have tiny random gaps from the seed, never overlaps, so every break is different.

### 6.3 Chalk and miscue

- Each player's cue tip has a chalk level, 100% after chalking. Every shot wears it (more for harder and more off-centre hits).
- A meter shows the tip level; the tip also looks visibly worn. A new frame starts fully chalked. Watchers and opponents see the chalking animation and sound.
- Chalking is manual (C) and only possible between shots. There is no auto-chalk.
- With good chalk, hits out to about half the ball radius from centre are safe. The safe limit shrinks as chalk drops. Beyond it there is a chance of miscue, decided with the host's random seed.
- Never hit beyond the physical limit (the widget stops there).
- A miscue has a sharp sound and sends the cue ball weakly off line. It is not a foul by itself; the normal rules judge the result.

---

## 7. Rules

The game is the referee: it detects every foul, announces it in plain words with the reason, and applies the penalty. Referee judgement calls are turned into the deterministic rules below. Physical fouls that cannot happen here (feet off the floor, touching a ball with clothing, rack template) are left out of the engine and mentioned in the rules panel only as real-life notes.

Sources to verify against when implementing: WPA Rules of Play effective 2025-09-15 and Playing Regulations effective 2026-10-21 (wpapool.com); WPBSA Official Rules, September 2024 (wpbsa.com/rules). Where this section and the official text disagree, ask the owner.

### 7.1 Shared

- Match length, host picks: 1 frame, or best of 3, 5 or 7. With three players (cutthroat), the first to 1, 2, 3 or 4 frames.
- First break of a match is random; the break then alternates each frame.
- A shot ends when all balls stop moving and spinning.
- **Double hit:** if the cue ball is under 5 mm from a ball, the shot goes into it fuller than a half-ball hit and the cue is below 45°, it is a foul. Show a warning before the shot.
- **Frozen balls:** a cushion touched from a frozen start does not count as "driven to a rail" unless the ball leaves and returns.
- **Stalemate:** all players can agree to re-rack; the same player breaks again. Bots accept a re-rack if 6 innings pass with no ball pocketed.
- **Concede:** a player or team can concede the match. In snooker a single frame can be conceded only when a side needs penalty points to win.
- In a team game, both partners must accept a concede or re-rack.

### 7.2 Doubles rotation (all games)

Teams are A (A1, A2) and B (B1, B2). A player keeps shooting while their visit continues. When their team loses the turn, the next time their team comes to the table the partner shoots. Order: A1, B1, A2, B2, repeat (with the starting team breaking). This is the owner's choice and differs from the WPA alternate-shot doubles regulation; say so in the rules panel. In snooker, when a foul is followed by "play again", the same player plays again. The order can be changed by a team between frames.

### 7.3 8-ball

**Rack:** triangle, apex on the foot spot, 8 in the middle of the third row, one solid and one stripe in the two back corners, rest random.

**Break:** cue ball in hand behind the head string. No call. Legal if a ball is pocketed or at least 4 object balls reach a rail. The table stays open after the break, whatever drops.

| Break result | Options |
|---|---|
| Illegal break (nothing pocketed, fewer than 4 to rails), no foul | Incoming player: accept the table, or re-rack and break, or re-rack and make the offender break again |
| 8 pocketed, no foul | Breaker: spot the 8 and continue, or re-break |
| 8 pocketed with a foul | Opponent: spot the 8 and shoot from behind the head string, or re-break |
| Object ball off the table (foul) | It stays out (the 8 is spotted). Incoming: accept, or ball in hand behind the head string |
| Scratch or other foul | Incoming: accept, or ball in hand behind the head string |

**Calls:** every shot after the break needs ball and pocket. The game pre-selects the obvious one from the aim; the player can change it. For the 8-ball the player must confirm the pocket. "Safety" passes the turn after the shot; pocketed balls stay down.

**Open table:** any ball may be hit first except the 8. The group is decided by the first legally pocketed called ball. If one group is completely off an open table, a player may claim it and shoot the 8.

**Continue** while legally pocketing the called ball from your group.

**Standard fouls (ball in hand anywhere):** scratch or cue ball off table; wrong ball first; no rail after contact and nothing pocketed; object ball off the table (stays out); double hit; bad placement; shot from behind the head string that neither crosses it nor first hits a ball on or beyond it.

**Loss of frame (after the break):** 8 pocketed with a foul; 8 pocketed before your group is cleared (including on the same shot as your last group ball); 8 in an uncalled pocket; 8 off the table.

No three-foul rule. When in hand behind the head string and every legal ball is also behind it, the player may have the nearest one spotted.

**Spotting:** on the long string at the foot spot, or as close as possible toward the foot rail, otherwise toward the head.

### 7.4 9-ball

**Rack:** diamond, 1 at the apex (toward the head), **9 on the foot spot**, others random.

**Break:** from behind the head string, must hit the 1 first. If nothing drops, at least 4 balls must reach a rail, otherwise foul.

**Three-ball rule (WPA Regulation 16):** pocketed balls plus balls whose centre ends beyond the head string (in the breaking end) must total at least 3. If not, and the break is otherwise legal:
- Incoming player accepts the table (no push-out allowed) or hands it back.
- If handed back, the breaker may push out; the opponent then plays or hands back.
- A 9 pocketed on such a break is spotted.

**Push-out:** on the shot right after a legal break, the shooter may declare it. No wrong-ball or rail requirement. Other fouls still apply. The opponent chooses who shoots next. A 9 pocketed on a push-out is spotted.

**Play:** first contact must be the lowest ball on the table. Any ball pocketed legally keeps your turn. Pocketing the 9 legally on any shot (except a push-out) wins the frame.

**Fouls (ball in hand anywhere):** scratch or off table; wrong ball first; no rail; ball off the table (only the 9 is spotted); double hit; bad placement.

**Three consecutive fouls** by one player or team in the same frame lose the frame. Show a warning at two fouls.

### 7.5 Cutthroat (exactly 3 players)

Not an official WPA game. These are common house rules and the rules panel says so.

- 15 balls in a triangle: apex on the foot spot, 1, 6 and 11 in the three corners, rest random.
- Groups follow the turn order at the start of the frame: first player owns 1–5, second 6–10, third 11–15. The starting player rotates each frame.
- Aim: pocket the other players' balls. The last player with a ball on the table wins.
- Break from behind the head string: a ball pocketed or 4 balls to rails. An illegal break is re-racked and broken by the same player.
- The first ball hit must belong to another player who is still in.
- Continue while legally pocketing at least one opponent ball. Own balls pocketed stay down. Pocketing only your own ends the turn (not a foul). No calls.
- **Foul** (scratch, wrong or own ball first, no rail, ball off the table, double hit): each opponent gets one of their pocketed balls spotted back (if they have one), balls pocketed on the foul shot that belong to opponents are spotted, and the next player has ball in hand anywhere.
- A player with no balls left is out and no longer shoots, unless a foul brings a ball of theirs back.
- If one shot removes the last balls of everyone still in, the shooter wins.

### 7.6 Snooker

**Balls:** 15, 10 or 6 reds (value 1) plus yellow 2, green 3, brown 4, blue 5, pink 6, black 7. Reds in a triangle behind the pink, apex as close as possible without touching it (5, 4 or 3 rows).

**Start:** cue ball in hand in the D. From hand it may be played in any direction, but must be placed on or inside the D.

**Order of play:** pot a red, then a nominated colour (re-spotted), alternating. After the last red and its colour, pot the colours in order of value; they stay down. Potting several reds in one shot scores each.

**Nomination:** when a colour is on, the game pre-selects the one aimed at; the player can change it before shooting.

**Penalties** go to the opponent: at least 4, or the value of the ball on or the ball involved, whichever is higher, maximum 7. Only the highest applies per shot. Points already scored in the break stay; nothing is scored from a foul shot.

| Foul | Penalty |
|---|---|
| Cue ball potted or off the table, hits no ball | value of ball on, min 4 |
| Wrong ball first, ball not on potted, ball off the table | higher of ball on and ball involved, min 4 |
| First contact with two balls at once (other than two reds when red is on, or free ball with ball on) | higher of the two, min 4 |
| Double hit or push | higher of ball on and ball involved, min 4 |
| Jump shot (cue ball passes over a ball, as defined by WPBSA) | value of ball on, min 4 |
| Improper play from the D | value of ball on, min 4 |
| Shooting at reds in two successive shots, or a foul after a red before any colour is nominated | 7 |

**After a foul** the opponent may play, or ask the offender to play again. Reds that left the table stay out; colours are spotted.

**Free ball:** if after a foul the incoming player is snookered (cannot hit both extreme edges of any ball on in a straight line), they may nominate any other ball as the ball on, with its value. If potted it is re-spotted. Hitting it second is a foul; snookering with it is a foul (except when only pink and black remain). Lost if the offender is asked to play again. In hand, "snookered" means from every point of the D.

**Foul and a miss:**
- Called when the cue ball fails to hit a ball on first, unless any player needed penalty points before or because of the shot, or hitting a ball on was physically impossible.
- The opponent may: play from where the balls are, make the offender play from there, or have all balls replaced and the offender play again.
- If there was a clear straight path to full-ball contact on a ball on: a second failure from the replaced position is again a miss, with a warning; a third loses the frame. Choosing to play from where the balls are ends the sequence.

**Touching ball:** the game announces it. The shooter must play away without moving it, otherwise push foul. If it is (or is declared) on, no contact with another ball is required.

**Spotting colours:** own spot; if occupied, the highest-value free spot; if all occupied, as near its own spot as possible toward the top cushion, never touching a ball.

**End of frame:** when only the black remains, the first pot or foul ends it unless scores are level. If level: re-spot the black, random choice of who plays from the D, first pot or foul decides. A player or side can claim the frame when only the black remains and they lead by more than 7.

**Ball settling or hanging:** a ball that stops on the lip stays; no five-second rule is needed.

**6 reds:** as above, plus: at most five consecutive foul-and-a-miss replays from the original position, with a warning after the fourth; if a fifth follows the warning the opponent may play from where the balls are, ask the offender to, or take the cue ball anywhere (not if penalty points are needed; no free ball then). After potting a red, do not leave the opponent snookered behind the nominated colour (foul). **10 reds:** standard rules with 10 reds.

### 7.7 Rules panel

- Reachable from the main menu, the lobby and during a match (opens on the current game's tab).
- Tabs: Basics and controls, 8-ball, 9-ball, Cutthroat, Snooker.
- Covers **every** rule in this section: rack, break, turns, calls, every foul and its penalty, all options offered, how a frame ends, doubles rotation.
- Every rule has at least one **example** in plain words; rack, spotting, free ball, snookered, push-out, foul-and-a-miss and three-ball rule also have a small diagram (SVG drawn in code).
- When a foul is announced in game, a "Why?" link opens the panel at that rule.

---

## 8. Computer players

- They are the people you play against, and partners in 2v2. The picker asks "Who do you want to play against?", shows you on one side and them on the other, and gives each a difficulty in a word and five small steps: Beginner, Easy, Medium, Hard, Expert.
- Five regulars, from weakest to strongest: Tilly (easy), Gus (fair), Noor (medium), Baptiste (strong), Vesper (hard). Each has a face, a figure in the room and a style of play. Available in every game, as opponents or partners.
- Candidate shots (direct, bank, combination, safety) are generated geometrically and checked with the real physics in a worker. Levels differ in search depth, aim error, power error, use of spin and position play.
- Bots follow the same rules and limits: they call shots, nominate colours, choose options (free ball, miss replay, push-out, break choices) and chalk. They never read anything a human could not see.
- A bot decides in under 3 seconds on a mid-range laptop, then visibly aims before shooting.
- Targets: Hard pots a simple straight shot at least 95% of the time, Easy about 50%. Hard beats Easy in at least 8 of 10 simulated 8-ball frames.

---

## 9. Online play

### 9.1 Rooms

- Create a room: get a short code and a share link (`…/Pool_Games/#room=CODE`). Join by link or code.
- Each person brings a name and their own person (both stored locally). At most **4 humans per room**, players and watchers together. A fifth is told the room is full.
- Without a match everyone walks about the club and sees the others walk, with a name above the head and a glass in the hand. The room panel opens once on arrival, then at a table, at the phone or with the small button that shows the code.
- **Deciding together.** Anyone may propose: the game (going to a table proposes its game), snooker reds, match length, aim-help level, cloth, their own seat, and computer players on free seats. The panel says who proposed what. Any change clears all ticks. The match starts when everyone seated has pressed "I'm ready" and the seats fit the game. Computer players are always ready. Cutthroat needs exactly 3 seats filled; other games 2 or 4.
- Someone who joins gets a free seat only if the game can then still start; otherwise they look on and can sit down themselves.
- Others who walk about get a short line about a proposal and can answer from there.
- Watchers can look around freely, chat and react, but never shoot. During a match they can walk about, see the players at their table, and come back to it there or with the "Watch" button. Between matches "Join in" takes them to the seats.
- **Keeping games.** Any player can leave the table without leaving the room: the match is put aside for everyone, exactly as it stands. Up to 6 games are kept per room and can be proposed again with "Go on with it"; a player who has gone can be replaced. Finished matches are not kept. One match runs at a time.
- After a match: rematch, another game, or back to the club, keeping the room.

### 9.2 Authority and sync

- Star topology: everyone connects to the host. The host is authoritative for rules, turns, random seed and ball positions.
- The shooter sends the shot (aim, power, tip offset, elevation, call, placement). The host validates it, simulates, and broadcasts the shot input, seed, final state and referee result. Every client animates the same simulation and ends on the host's final state.
- The host checks every message: right sender, right turn, values in range. Malformed messages are dropped.
- The shooter's aim is streamed (about 15 per second) so others see the cue move, in the hands of the shooter's person bent over the table.
- People who walk send where they are about 10 times a second, only when it changed. It is checked, limited and passed on, never saved.
- Protocol has a version number; a mismatch asks to reload.

### 9.3 Disconnects

- A dropped player keeps their seat (rejoin token in local storage). The match pauses. On return they get the full state and continue.
- While paused, the host can hand the seat to a bot; the player can reclaim it between frames.
- If the **host** drops, everyone sees "waiting for host". The host's browser saves the match after every shot, and the kept games with it; reloading restores the room with the same code and guests reconnect automatically. Handle the broker still holding the old id by retrying.
- Connection failures show a clear message. Some strict networks cannot connect peer-to-peer without a relay; no relay server is included, and the help text says so.

### 9.4 Chat and reactions

Text chat (max 200 characters, simple rate limit) and a set of quick emoji reactions. All names and messages are rendered as plain text, never as HTML.

---

## 10. Other modes

- **Vs computer:** any game, any seats, offline, no network needed after the page loads.
- **Same screen:** people take turns at one computer.
- **Kept games:** a game on this computer that is left before its end is kept, one per kind of game, and the picker offers to go on with it.
- **Practice:** any table, place or remove any ball, move the cue ball, undo and redo shots, reset rack, any aim-help level, fouls announced but not enforced.

### 10.1 The bar

- A bartender serves beer, wine, whisky and four cocktails of the house, and ginger beer, water and coffee. The glass goes from the counter into your hand, and others see it there.
- Each drink with alcohol raises a level that builds up within seconds and wears off over a few minutes; one beer is slight, three cocktails are strong. Water and coffee clear the head faster. A short line says how you feel.
- While you line up a shot, the picture is blurred to match, with a slow pulse (steady with reduced motion). It always stays playable, and it never changes the shot itself.

### 10.2 The mirror

- At the mirror you put your person together: skin, face, eyes, glasses, beard, hair, height, build, clothes and their colours, and your name. Every choice shows at once on the figure. "Done" keeps it, Esc or "Cancel" leaves everything as it was.
- Your portrait stands for you in the picker, at the table and in online rooms.

---

## 11. Graphics, sound, performance

- Realistic look in high definition: physically based materials, cloth texture, polished wood rails, leather or net pockets, glossy numbered balls with reflections, soft shadows, lamp light pools, a cue that draws back and strikes, chalk cube, scoreboard, lounge scenery.
- **All models and textures are generated in code** (procedural geometry and canvas textures). No downloaded assets, except open-licence (OFL) fonts bundled with the build.
- Three cameras: aim (behind the cue), top (flat view of the whole table), free orbit; smooth transitions. During a shot the camera follows sensibly and can be moved.
- HUD: whose turn, teams and score, group or ball on, balls left, break and points remaining (snooker), foul count (9-ball), chalk, power, spin, elevation, last referee message, chat.
- Cue styles and cloth colours are selectable. The cloth is set by the host; the cue is personal.
- Sound: cue strike, ball clicks (volume by impact speed), cushions, pocket drop, rolling, chalk, miscue, footsteps, UI, applause at frame end. Original ambient lounge music generated in code, with separate volume and mute for music and effects. Audio starts after the first click.
- Performance: 60 fps at 1920×1080 on a laptop with integrated graphics on Medium quality; settings Low / Medium / High. Frame rate never affects physics.
- **Fast loading:** first screen under 3 s and ready to play under 5 s on a 50 Mbit connection; total download under 1.5 MB gzipped. Generate heavy textures after the menu appears.
- Accessibility: balls distinguishable by number or label (optional snooker ball labels for colour vision), readable text, reduced camera motion option.

## 12. Saved data

Browser local storage only: name, own person and its portrait, settings, cue and cloth choice, rejoin token, saved host match, kept games, stats (frames and matches won and lost per game and per opponent name, highest snooker break) and match history. A button clears it. Corrupt or old data must not crash the game. No analytics, no tracking.

---

## 13. Delivery

- CI on every push and pull request: typecheck, lint, test, build.
- Deploy workflow publishes `dist/` to GitHub Pages from `master`. **Nothing is pushed, merged into `master` or deployed without the owner asking.**
- README: what it is, how to play with friends, controls, how to run it locally. No personal data.

Suggested build order (each stage playable and tested):

1. Physics, pool table, controls (with fine aim), practice.
2. 8-ball and 9-ball referees, rules panel for them.
3. Snooker and cutthroat, rules panel complete.
4. Online rooms, chat, doubles, rejoin.
5. Bots.
6. Visual polish, sound, music, stats, performance, deploy workflow.

---

## 14. Acceptance criteria

**Build and quality**
1. `npm ci`, `typecheck`, `lint`, `test`, `test:e2e` and `build` all pass on a clean checkout.
2. The built site works when served under `/Pool_Games/`, with no console errors.
3. Total download and load times meet section 11; 60 fps target met on Medium.
4. No personal data, keys, rulebook text or unlicensed assets in the repository.

**Controls**

5. Every row of section 4 works.
6. With Shift held, the same key press turns the aim about 8× less than without it; pressing or releasing Shift does not move the aim. Nothing but Space shoots.
6a. Walking never ends stuck or inside something; every place can be reached on foot, by click and by number.
6b. The ball on is marked exactly when one ball is legal (section 4.3).

**Physics**

7. Unit tests show: stun stops the cue ball on a straight hit; follow rolls forward; draw comes back; side spin changes the cushion angle; raised cue with side spin curves; a hard enough elevated shot jumps a ball.
8. Same input and seed give identical results. No ball passes through a ball or cushion at maximum speed (test with many random breaks), and every simulation ends.
9. Low chalk with an off-centre hit can miscue; full chalk inside the safe limit never does.

**Rules**

10. Every rule, foul, option and end condition in section 7 has a unit test.
11. Fouls are announced with the reason and lead to the matching rules-panel entry.
12. The rules panel covers all of section 7 with an example for every rule and the diagrams listed in 7.7.
13. Doubles rotation follows 7.2.

**Aim help**

14. All 5 levels behave as in section 5, identical for everyone in a room; level 4 and 5 paths match the real shot (without miscue) within one ball diameter.

**Online**

15. Two browsers create and join a room by link and by code and finish a frame of each game with identical positions and scores.
16. Four people play 2v2; three play cutthroat; watchers cannot shoot; a fifth person is refused.
17. A guest who reloads rejoins the same seat; a host who reloads restores the match and guests reconnect.
17a. Friends see each other walk, agree on a game, leave it, play another and go on with the first exactly where it was, also after the host reloads.
18. Invalid or out-of-turn messages are ignored; chat HTML is shown as text.

**Bots and modes**

19. Bots play complete legal frames of every game at all levels, meet the targets in section 8 and decide in under 3 s.
20. Practice mode features in section 10 work; vs computer works with the network off after loading.

**Presentation**

21. Procedural table, balls, cue, chalk and lounge; three camera views; all sounds and music with mute; cue and cloth choice; stats persist and can be cleared.
