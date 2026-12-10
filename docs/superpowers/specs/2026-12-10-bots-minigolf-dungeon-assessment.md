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

## Decision needed

1. Minigolf: none, direct putt (half a day), or search bot with async aim (two to three days)?
2. Dungeons & Darts: build bot heroes (about two days plus a balance check), or not yet?
