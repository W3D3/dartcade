<p align="center">
  <img src="backend/frontend/public/favicon.svg" alt="dartcade logo" width="96" height="96">
</p>

<h1 align="center">dartcade</h1>

<p align="center">
  <strong>More games for your Autodarts board. Free and open source.</strong>
</p>

<p align="center">
  <a href="https://github.com/W3D3/dartcade/actions/workflows/ci.yml"><img src="https://github.com/W3D3/dartcade/actions/workflows/ci.yml/badge.svg" alt="CI"></a>
  <a href="LICENSE"><img src="https://img.shields.io/github/license/W3D3/dartcade" alt="License"></a>
  <a href="https://github.com/W3D3/dartcade/releases"><img src="https://img.shields.io/github/v/release/W3D3/dartcade" alt="Latest release"></a>
</p>

---

dartcade turns the board you already run [Autodarts](https://autodarts.io) on into a full arcade
— free and open source, no new hardware. Play the classics, plus modes Autodarts doesn't have:
minigolf with your dart as the putter, team games, your own rules, more on the way. Play side by side at one board, or against
friends at their own boards across town, from a computer, tablet or from your phone.

## Screenshots

<p align="center">
  <img src="docs/tablet/match-duel-board-1180x820.png" alt="A game of 501 in progress" width="420">
  <img src="docs/teams/lobby-host-desktop.png" alt="A lobby set up for 2v2 X01" width="420">
</p>

## Getting started

**[→ Play now at play.dartca.de](https://play.dartca.de)**: the official hosted dartcade, nothing to
deploy. Create an account, then [connect your board](GETTING_STARTED.md) with the bridge.

Prefer to run it yourself? [Self-host dartcade](docs/SELFHOSTING.md) with Docker.

## Minigolf: your dart is the putter

<p align="center">
  <img src="docs/minigolf/hole-3d-desktop.png" alt="A Minigolf hole in 3D, mid-stroke" width="420">
  <img src="docs/minigolf/hole-editor-desktop.png" alt="The Minigolf hole editor" width="420">
</p>

Where your dart lands on the board decides the putt: the spot sets the direction and the power,
and a physics simulation rolls the ball over the hole, off its walls and into the cup. Everyone
plays the same hole, one stroke per visit, and the lowest total over the course wins.

- **3D holes** with a chase camera that follows the ball, or a flat top-down view.
- **Official courses**, or a mixed course of random holes. Set 3 tries or 1 dart per stroke, the
  max strokes per hole, ball contact, aim assist and a shot preview.
- **Make your own courses** in the hole and course editor, with a test bot that plays a hole to
  check it can be finished. Publish a course, browse other players' courses, and report one that
  doesn't belong. Player-made courses are still in preview.

## Features

### Games

Minigolf is above. The other released games:

| Game                 | What you play                                                                                                                                                                    |
| -------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **X01**              | Count down from 301, 501 or 701 to zero, singles or Team A vs Team B, first to a number of legs. Check in and check out straight, on a double or on a master (double or treble). |
| **Around the Clock** | Race around 1–20 and finish on the 20, the 25 or the bull, in order or at random; hitting a multiplier can move you on further.                                                  |
| **Cricket**          | Close 15–20 and the bull with three marks each, then score on the numbers your opponents haven't closed. Standard, or cut-throat where points go to your opponents.              |
| **Higher Lower**     | Two bars, high and low. Land above the high bar or below the low bar to move it; anything else costs a life. The last player with lives left wins.                               |
| **121 Checkout**     | A checkout drill: check out 121 in nine darts, then go higher. Solo or in turns.                                                                                                 |
| **Catch 40**         | John Part's routine, in preview: check out 61 to 100 in order, one try of six darts per target, faster scores more.                                                              |
| **Shanghai**         | In preview. Round n aims at the number n; a single, double and treble of it in one visit wins at once, else the highest total after the last round.                              |
| **Killer**           | In preview. A party game: everyone owns a number, hits its double to become a killer, then takes the others' lives on their doubles. Last one standing wins.                     |
| **Missions**         | In preview. Practice goals built from steps (checkout, hit targets, marks, visits, score, average, fast leg). Build your own, share them, race the clock.                        |

X01, Cricket, Higher Lower, 121 Checkout, Catch 40, Shanghai and Killer can start with a bull off to decide who throws first. Games marked in preview are
switched on by the person running the server (see the flags page in the admin hub) and show up on
the Play page once they are.

### Playing

- **Hands-free on your board**, or enter darts yourself by tap or keypad — with easy dart correction via mouse or touch.
- **Modern match screens**: scores, averages, a chalkboard, checkout suggestions
  and leg dots, on desktop or phone.
- **A caller for X01**, with a built-in voice or your own imported voice pack.
- **Online lobbies**, invite friends and play across boards.
- **Friends**, with requests and live online status, so you always know who's up for a game.

### Boards and history

- **Pair a board with a code**, then run it from dartcade — status, start, stop, reset, calibrate.
- **See the real board**, drawn from a camera on your board instead of a generic one.
- **Every game kept**, with results and stats to look back on.

## Coming next

- **Matchmaking** with ratings and **tournaments** are in preview and not on for everyone yet.
- **More minigames**, such as soccer and challenge modes.

## Learn more

- [`GETTING_STARTED.md`](GETTING_STARTED.md): use the hosted app (or deploy your own) and install the bridge.
- [`DEVELOPMENT.md`](DEVELOPMENT.md): run it yourself, connect a board, run the tests.
- [`ARCHITECTURE.md`](ARCHITECTURE.md): how the bridge, backend and frontend fit together.

## License

dartcade is licensed under [AGPL-3.0](LICENSE).
