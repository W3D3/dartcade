# The Clockmaster: an elite with a moving weak spot

Dungeons & Darts (internal, behind `gamemode.dungeon.enabled`). The owner asked for a new elite: basic attacks, weak on one number that moves, immune on the two numbers beside it, stunned by three clock hits in a row, and moved further by a double or a treble, like Around the Clock's multiplier advance.

## Rules

**The clock.** The Clockmaster keeps a clock: a board number from 1 to 20 that starts on 1. It is weak (x2, like every weakness) on that number in every ring, and immune (x0) on the two numbers beside it on the board. On the 1 that is 20 and 18; on the 20 it is 5 and 1; on the 3 it is 17 and 19. Every other number, the bull included, deals plain damage. The Clockmaster resists nothing, so a single is never halved.

**The clock moves.** A dart on the clock number moves it on by the dart's ring: a single by 1, a double by 2, a treble by 3, in number order (1, 2, ..., 20, then 1 again), as Around the Clock's "multiplier advances" variant does. The dart's damage uses the number before it moves, so the dart that hits the weak number is weak. A dart anywhere else leaves the clock where it is. Moving it on every dart was considered and left out: the target would jump while the player is aiming and the immune neighbours would make most darts worthless.

Around the Clock's `advanceTarget` (`backend/src/games/atc.ts`) is not reused: it walks a game's own sequence with a bull checkpoint and an end, while the clock wraps forever, and `shared/` may not import `games/`. The rule is one line in `shared/dungeon/clock.ts`.

**The stun.** The clock counts its streak: darts in a row that hit the clock number as it stands. It is one count across the round, so it carries from one hero's visit to the next hero's. A dart that targets the Clockmaster and misses the clock number (another number, the bull, a miss) sets it back to 0. The third clock hit in a row stuns the Clockmaster and sets the streak back to 0. The enemies' turn sets every streak back to 0, so a streak never outlasts its round.

A stunned enemy skips the action it showed for this round: no hits, no block, no summon. Its block from last turn still drops and Burn still ticks. The stun ends with that enemies' turn, so it lasts one turn exactly. It does not stack: a second streak of three in the same round does nothing more. The stun is a generic status on every enemy (`Enemy.stunned`), honoured by `enemyTurn`, so an artifact can stun later without engine work.

**Attacks.** A rhythm, like the Dungeon Warden's: one round drawn from Tick (10) and Tock (15) by equal weight from the run's seeded generator, then Wind Up (nothing; it telegraphs the chime), then Midnight Chime (25), and again. The chime comes every third round, so a stun timed for it saves the most. Damage scales with party, floor and difficulty like every enemy's (`power`), and its HP (200 at base) is scaled and rounded to 10 at spawn.

**Balance.** HP a fresh solo hero loses to it on floor 7 (Medium, average 60, bots, mean over the classes, 80 fights each): 46.4 at 240 HP, 36.8 at 200, 30.8 at 180. At 200 it is the dearest elite (Armored Knight 32.5, Slime King 29.2, Wraith 34.1) and well below the Dungeon Warden (50.4), so the tier order holds.

**Where it appears.** In elite rooms from floor 1 (with the Armored Knight and the Slime King) and from floor 6 (with the Knight, the Slime King and the Wraith).

## Engine

- `Enemy.stunned: boolean` (generic) and `Enemy.clock?: { at, streak }` (only on an enemy whose entry has `clock: { start }`). `newEnemy` in `state.ts` builds both, for spawns and summons alike.
- `defencesAt(enemy, roster)` takes the enemy, not its id and HP: the entry's or its boss phase's defences, plus the clock's (`withClock`).
- `resolveDart` turns the clock after the dart's damage (`turnClock`) and records it on the trace dart: `clock: { before, after, stun }` (two clocks, number and streak, and whether this dart stunned an enemy that was not stunned yet), null for other enemies. The pop can stage the clock and the highlight dart by dart from them, and `moveClock` moves the clock's spots in a set of defences to a staged clock.
- `enemyTurn` logs a stunned enemy's action with `stunned: true` and no effects, then clears the stun and the streak.
- Everything is pure and folds from the inputs: the only random draw is the Tick or Tock, from the run's generator.

The clock move and the stun are events on the trace (`TraceDart.clock`) and on the enemies' turn log (`actions[].stunned`), so the sound system can cue them.

## View

`DungeonEnemy` gains `clock: { at, streak } | null` and `stunned`; the trace's darts gain `clock`; the turn log's actions gain `stunned`. `weak` and `immune` already come from `defencesAt`, so the board's highlight and legend follow the clock after every dart.

## Admin content

The enemies page's schema accepts `clock: { start }` (1 to 20), so a copy of the Clockmaster keeps its clock and an admin's enemy may have one.

## Tests

`clock.test.ts` (neighbours and marks for every clock number, the ring advance and its wrap, the streak and the stun), `resolve.test.ts` (damage before the move, immune neighbours, plain elsewhere, the streak across visits), `enemyTurn.test.ts` (the rhythm, the stun skipping one action, the streak reset, a summoned clock enemy), `content.test.ts` (every clock number keeps an immune number beside a weak one, no resist), `simulate.test.ts` (the tier order with the Clockmaster in the elite pool, and a seeded fight replays the same).

## UI (follow-up PR)

A clock chip with the number and three streak pips on the enemy plate, a stun marker and a Stunned telegraph, the highlight staged per dart during the pop, a stun effect, the lab's presets, the glossary's terms and the art wishlist's Clockmaster sprite (a brass recolour of the Armored Knight until then).
