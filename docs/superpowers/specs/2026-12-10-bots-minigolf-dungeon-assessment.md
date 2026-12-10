# Bots for Minigolf and Dungeons & Darts: assessment

Every other mode can seat a bot once its module defines `botTarget` (X01, Cricket, Killer, and with
https://github.com/W3D3/dartcade/pull/836 and https://github.com/W3D3/dartcade/pull/837 Around the
Clock, 121 Checkout, Catch 40, Higher Lower, Shanghai and Missions). Minigolf and Dungeons & Darts
are left. This note says what a bot would have to do in each, what it would cost, and recommends
whether to build it. No code is changed.

## Minigolf

**What a bot has to do.** A dart is a putt: `shotFromDart` (`shared/minigolf/shot.ts`) turns the
dart's landing point into a direction and a strength (the distance from the bull, through
`powerAt`), and the game plays the shot with the 3D physics in the worker pool
(`games/minigolfPool.ts`, wired as the module's `inputWork`). So a bot does not aim at a segment; it
picks the landing point that gives the putt it wants, and its level's spread (`throwAt`) then
scatters both the direction and the strength. Minigolf is `positionalDarts`, so the point is all
that matters, and one dart a visit (or up to three tries, the last kept).

**What exists.**

- The preview seed already plays Minigolf with a direct putt: `puttAt` in `seed/sample.ts` aims
  straight at the cup with the strength for the distance (the inverse of `powerAt`). No physics;
  good on straight holes, poor on doglegs, walls and slopes.
- The editor's hole-testing bot (`shared/minigolf/bot.ts`, `testHole`) plays a hole well: a distance
  field along the felt to the cup, and per stroke 16 directions times several strengths through
  `simulateShot3d`, keeping the one that ends nearest the cup. It runs in a browser worker.

**Options.**

1. Direct putt bot: `botTarget` returns `puttAt`'s point for the ball and cup in the state. Small
   (move `puttAt` next to the module, add `botTarget`, `botSpeed`, tests), about half a day. It
   plays every hole and ends every game (`maxStrokes` caps a hole), but loses badly on any hole
   with a bend, so it is a weak opponent at every level.
2. Search bot: reuse `testHole`'s per-stroke search to pick the putt, then convert the shot back to
   a landing point. The search is tens of 3D simulations per stroke. `botTarget` is synchronous and
   runs on the server's event loop, so this needs the aim computed off-thread first: either a
   `botTarget` that may return a promise, or the scheduler asking the module's `inputWork` pool for
   the aim before it throws. Two to three days with the plumbing and tests, and it adds server load
   per bot stroke.

**Recommendation.** Build option 1 only if bots in Minigolf are wanted soon, and say it is a casual
opponent; build option 2 if a good Minigolf bot matters, since it needs the async aim in the
scheduler. Neither is needed for the game to work, as Minigolf is mostly a party game.

## Dungeons & Darts

**What a bot has to do.** Dungeons & Darts is co-op: a bot would be a hero in the party. It must
pick a class at setup, aim every dart in a fight where it does the most good, vote on the map with a
dart on the left or right half, choose a treasure (or pass), and vote in events.

**What exists.** The balance simulator (`dungeon/simulate.ts`) plays whole runs with bot heroes on
the game's own reducers: per dart the aim that does the most for the hero against the front enemy
(damage, Burn, heal, block), heading for fights or a rest on the map, the rarest affordable
treasure, the first affordable event decision. Its throws are the X01 bots' (`throwAt`).

**What it would take.**

- Fight darts and map votes are the hero's own darts on its turn: `botTarget` can reuse the
  simulator's aim once it is moved out of `simulate.ts` into a shared place both call.
- Class picks, treasure choices and event votes are seat actions that every hero owes at once, not
  only the one up (`dungeon_pick_class`, `dungeon_choose_reward`, `dungeon_vote` in
  `games/dungeon.ts`). The scheduler today drives only the seat `getCurrentPlayer` names, so it
  would need a second path: after each change, ask the module which bot seats owe a choice and
  send it for them (with https://github.com/W3D3/dartcade/pull/837, `botTarget` may already return
  an action, but only for the seat that is up).
- Already right: a run with a bot pays no XP (`dungeon/service.ts`), and Dungeons & Darts counts
  for no stats or achievements.
- Balance: a bot hero adds a full hero's damage and HP to the party; the tuning assumes human
  heroes. The simulator could measure it before turning it on.

Effort: about two days (extract the simulator's aim and choices, the scheduler's "choices owed"
path, tests through the reducer and the engine), plus a balance check.

**Recommendation.** Worth it if the owner wants solo players to fill a party; the simulator already
holds the hard part. Keep it behind `gamemode.dungeon.enabled` like the rest of the mode.

## Decisions (2026-12-10)

- Dungeons & Darts: no bots yet.
- Minigolf: first asked for a proper strategy (the design below), then the simple version was chosen
  and built in https://github.com/W3D3/dartcade/pull/840: a putt along the shortest way the hole's
  geometry allows (straight at the cup when the ball can roll straight in, else to the corner of the
  way around, from `distanceField`), turned back into the dart `shotFromDart` reads, with the level's
  usual scatter. No candidate search and no worker pool. It reads the hole as flat; with tries left,
  a try that fell short is thrown again with its strength corrected from how far it rolled. The
  strategy below stays as the way to a stronger bot if one is wanted later.

## Minigolf bot: the stronger strategy (not built)

**How others do it.** Shot games with continuous aim and noisy execution share one pattern: a
deterministic physics simulator, candidate shots, and each candidate judged over the shooter's own
noise rather than by its perfect outcome. Computer pool agents add Gaussian noise to the shot
parameters and simulate each candidate shot 25 to 100 times, picking the one that holds up best
(CueCard; Smith, PickPocket); some also plan where the cue ball stops for the next shot. Golf
strategy work (Broadie) scores a shot by the expected strokes still needed from where it can come to
rest: a value function over positions, built by dynamic programming. Robotic minigolf (Golfi,
StuffMadeHere) simulates thousands of shots offline because a live search is too slow.

**Our constraints.** One 3D shot (`simulateShot3d`) costs about 17 to 104 ms on the official holes
(measured on this machine under load), so a live search gets tens of simulations per stroke, not
thousands. The bot's noise is not a free parameter: it is its dart's scatter (`throwAt` with the
level's sigma) passed through `shotFromDart`, which turns the landing point into direction and
strength. The editor's bot (16 putts, no noise) mostly plays par but takes 5 to 7 strokes now and
then on Keyhole and Pyramids, because its best noiseless putt is often a fragile one.

**The strategy.**

1. _Value of a position:_ expected strokes to hole out from a point, from the hole's distance field
   along the felt (`distanceField` in `shared/minigolf/bot.ts`, already walks around rails and walls),
   turned into strokes by a small per-level table measured once offline (how far a putt of each
   level reliably gets the ball). A ball out of bounds goes back, so it costs a stroke.
2. _Candidates:_ the putt along the felt path (aim at the farthest point of the shortest path the
   ball can see in a straight line, strength to roll just past it), the direct putt at the cup, and a
   few directions and strengths around each; about 12 shots, each simulated once without noise.
3. _Robust choice:_ for the best 3, throw K (about 8) of the bot's own darts at the shot's landing
   point (seeded from the session's generator), simulate each, and score the shot as 1 + the mean
   value where the balls stop (0 when holed). Take the lowest. A weak bot then prefers safe lag putts
   by itself, a strong one goes for the bank shot, with no per-level rules.
4. _Tries:_ with 3 tries a visit, keep a try whose result beats the expected value of trying again,
   else throw again (the last try is kept anyway).
5. _Cost:_ about 12 + 3 x 8 = 36 simulations, 0.6 to 4 s a stroke, run in the existing minigolf
   worker pool (`games/minigolfPool.ts`), started as the bot's turn begins so it overlaps the
   pacing delay. Physics is deterministic, so results are cached per ball position like `testHole`.

**What has to change.** `botTarget` is synchronous and the scheduler runs on the event loop; the
scheduler's `act` is already async, so `botTarget` may return a promise and the minigolf module
answers it from the pool. Ball contact and aim assist are read from the game's config and passed to
the simulation the same way the real shot gets them.

**Testing.** Through the reducer with the bot game harness (`test/botGames.ts`): every official
hole finishes; per level, strokes per hole over seeded rounds fall as the level rises; Level 20
averages within a stroke of par on the official courses. Plus an engine test with fake timers that
the async aim drives a whole game.

**Effort:** three to four days, most of it the value table, the async aim and tuning K against the
time budget.
