# Dungeons & Darts: balance overhaul

Status: design, 2026-12-06. Internal (behind `gamemode.dungeon.enabled`); the README and the release notes stay silent.

Input: the balance report of 2026-12-06 (about 200,000 bot runs at main `3c4a85f5d`), and what has landed since: PR
801 (class tweaks, best-aim bots in `backend/src/dungeon/simulate.ts`) and PR 802 (no single resist on regular
enemies, immune numbers flank a weak one, the Warden at 300 HP, Jab 13, Slam 20).

The owner's call: rework the heroes and the enemies freely, set `hpPerPlayer` to 1.0, and make the difficulty mean
something. This document is the design. It lands in four PRs, listed at the end.

## Pillars

1. **Every class rewards a different way of aiming** and stays playable from a 40 to an 85 three-dart average. A
   40-average player picks a class whose bonus does not depend on hitting one bed.
2. **Skill matters, but a 50-average group wins Medium** more often than not.
3. **Enemies teach the board.** Each regular enemy shows one idea through its weak, strong and immune marks. Elites
   combine two. The boss uses them all, in phases.
4. **More heroes means synergy, not a discount.** Enemy HP grows with every hero, and the classes make each other
   better in a few simple, visible ways.
5. **Nothing is a lottery.** What a run gives you (an item's number, a shop's price) is chosen by a dart or shown
   before you commit.

## Scaling

An enemy's strength is fixed when it appears and kept on the enemy: its `maxHp` already holds the HP scaling, and
a new `power` holds the damage scaling. Summons copy their summoner's `power`, as their HP already follows the
summoner's. `attackDamage(base, power, chilled)` no longer needs the difficulty, and the enemy turn, the intent's
number on screen and the playground read the one value.

| Factor     | HP                               | Damage                       |
| ---------- | -------------------------------- | ---------------------------- |
| Party      | x players (`hpPerPlayer` 1.0)    | x (1 + 0.15 x (players - 1)) |
| Floor      | x (1 + `perFloor` x (floor - 1)) | same                         |
| Difficulty | `DIFFICULTY_SCALE[d].hp`         | `DIFFICULTY_SCALE[d].damage` |

Measured with a sweep over one strength factor: `perFloor` 0.05, then tuned after each PR to Easy 0.7, Medium 1.25, Hard 1.45, Expert 1.85 (HP
and damage alike). With the old classes four heroes won 22 points more than one at Hard, average 60; the new
classes' synergy pushed that to about 40, so attacks gain 8% per hero after the first (`damagePerExtraHero`).

### Encounter bands

Three bands instead of two, so no floor is a cliff.

| Band       | Fights                         | Elites                                                  |
| ---------- | ------------------------------ | ------------------------------------------------------- |
| Floors 1-2 | one regular                    | none (elites from floor 3)                              |
| Floors 3-5 | one regular, or a weak pair    | the band's elites                                       |
| Floors 6+  | pairs, a regular with a minion | every elite (the Ghost and Slime pair joins the Knight) |

The 5-floor act ends its bands earlier because the boss is on floor 5: the bands read the floor, so a short act
sees floors 1-4 and the boss.

## Heroes

Revised after the owner's feedback (heroes v2): a class has no separate passive and no shared starting artifact.
Each class starts with one **class artifact** of its own (rarity `class`): it holds the class's whole rule, shows in
the loadout and on the hero plate like any artifact, and no treasure or shop ever offers it (`OFFERED_IDS`). The six
older artifacts are ordinary treasure and shop artifacts again. Every passive pays off on hits people make (singles,
trebles of the big numbers, any scoring dart, the bull sometimes); none needs doubles. Only round numbers.

Heroes v3 (the owner: one or two simple passives that reward a playstyle): each class artifact has at most two
effects, each one short sentence with one trigger and one number, and no conditions or chains inside an effect.

| Class    | Playstyle            | Class artifact  | Effects                                                                                  | Slug          |
| -------- | -------------------- | --------------- | ---------------------------------------------------------------------------------------- | ------------- |
| Archer   | the bull             | Hunter's Quiver | darts in the bull deal x3; every dart that scores deals +5                               | quiver        |
| Brawler  | singles, all-rounder | Iron Knuckles   | singles deal x2; every dart that scores deals +5 (the class also has +20% max HP)        | iron-knuckles |
| Mage     | trebles, burst       | Chain Tome      | trebles deal x4; every dart that scores deals +5                                         | spell-book    |
| Guardian | big numbers, block   | Tower Shield    | every dart that scores gives you block, a quarter of the number hit to the nearest 5; +5 | tower-shield  |
| Healer   | its chosen number    | Prayer Beads    | darts on its number heal every hero 5; they deal x2                                      | holy-symbol   |

Block lasts one round: what is left when the enemies have acted is lost (`enemyTurn`), as in Slay the Spire. So the
Guardian's block is sized to the attacks: a visit of three 20s gives 15 block, about one regular attack, never
everything. Measured for the Guardian (Hard, average 60, solo / four heroes): the whole number hit for the Guardian 87
/ 43; half the number for every hero 72 / 84; half the score for every hero 79 / 86; the owner's literal reading
(treble the number, double twice it, single half) for every hero 74 / 86; a quarter for the Guardian alone 24 / 36; a
quarter plus +5 a dart 42 / 40: chosen. Block for the whole party made four heroes nearly unbeatable.

The Mage first had trebles only. At a 60 average trebles land too rarely for one multiplier to carry a class, and a
bigger one mostly overkills (x4 56%, x5 54% at Medium 60), so it gets the +5 every scoring dart too (64%).

Dropped from v2 for simplicity: the Mage's chain to the next enemy and its lone-enemy x3, the Guardian's half block
kept between rounds (no class keeps block now, so the engine's carry-over is gone) and its treble bonus, the
Brawler's +5 before x1.5.

No once-per-fight actives: D&D has no button on the board screen. Party synergy: the Guardian's block for everyone,
the Healer's heals; enemies hit 15% harder for every hero after the first (`damagePerExtraHero`, an engine number
the player never sees).

### Numbers the player sees are round

Multipliers x1.5, x2, x3; flat +5, +10, +15; block 2, 5, 10; heal 2, 5, 10; burn 5, 10. The engine scales enemies
by party, floor and difficulty internally, then shows round numbers: an enemy's HP is rounded to the nearest 10 when
it appears (`scaledHp`), an attack to the nearest 5 (`attackDamage`, never below 5, Chill applied first), an enemy's
block to the nearest 5, a summon's HP to the nearest 10, and the gold a fight pays to the nearest 5.

## Enemies

Tiers with one rule each: a regular fight takes at most a third of a fresh hero's HP at Medium, an elite fight
costs more than any regular fight on its floor, and the boss costs more than any elite.

**Regular (4):**

| Enemy                              | Teaches                          | Defences                            | Pattern                          |
| ---------------------------------- | -------------------------------- | ----------------------------------- | -------------------------------- |
| Slime                              | number marks                     | weak 19, strong 5 and 20            | Slime Slam 8                     |
| Skeleton                           | immunity with a flanked weakness | weak doubles and 19, immune 7 and 3 | Bone Slash 10                    |
| Ghost                              | doubles; pierce                  | weak doubles, strong trebles        | Soul Touch 10, pierces           |
| Stone Golem (new; Knight recolour) | block phases; trebles            | weak trebles                        | Pound 14, then Harden (25 block) |

**Elite (3):**

| Enemy                            | Mechanics                              | Pattern                                                                                              |
| -------------------------------- | -------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| Armored Knight                   | strong singles, weak trebles, a shield | Raise Shield (30 block), Heavy Swing 20; 220 HP                                                      |
| Slime King (new; Slime recolour) | splits                                 | Crush 16, then Split (a Slime at 40%, up to 2); 280 HP                                               |
| Wraith (new; Ghost recolour)     | changes its marks at half HP           | weak doubles, then weak trebles and immune doubles; Life Drain 14 (pierces), Chilling Wail 9; 200 HP |

Measured in PR 3 (HP a fresh solo hero loses, Medium, average 60, floor 7): fights 14 to 24, elites 29 to 31,
the Warden 48 on floor 9. The Ghost and Slime pair is no elite any more.

**Minions:** the Skeleton the Warden summons and the Slime the Slime King splits off. A minion is a regular enemy
at a share of its HP.

**Boss:** the Dungeon Warden keeps PR 780's rhythm (two drawn moves, Gather Power, Warden Slam) and PR 802's
phases. Bone Jab goes from 13 to 16, the Slam stays 20; the floor scaling makes the floor-9 Slam about 32 on Medium.
Retuned only if the tier test says the boss is not the deadliest fight.

Every immune number keeps a weak number beside it (`content.test.ts`), and no regular enemy resists singles.

## Pacing and economy

- **Map vote: unchanged** (owner decision). Every living hero throws one vote dart in turn, a visit each, and the
  next room's order is set by the vote darts' distance to the bull (PR 775). A shared one-visit vote was built and
  dropped before it merged.
- **Rest rooms** and the rest before the boss stay.
- **Shop** (PR 4). A shop is a treasure room whose offers cost gold: each hero in turn may buy one of two artifacts
  from the party's shared purse (common 40, uncommon 60, rare 90, epic 120, legendary 160) or buy nothing; what the
  party cannot pay for stays shut. One screen serves both (`TreasureScreen`). The map weight is 1, never two shops in
  a row. A treasure can be passed too. The shop sells no segment items: those come from the Forge.
- **Segment items are placed by a dart** (PR 4). An event that gives one moves the room to a place scene: the hero
  up throws, the item goes on the number hit (a full number passes it on clockwise, a full bull onto the 20, a miss
  throws again), the takeout moves on. Stone Wall gives 5 block, not 10.
- **Treasure weight** 2 to 3, so a run sees about two artifact picks.
- **Events (4)**, each choice with a cost: the Cracked Shrine (pray: heal 15, or the gem: +30 gold, -10 HP), the
  Abandoned Forge (an item, placed by a dart), the Bone Gambler (-10 HP each for an artifact each), the Wishing Well
  (25 gold for 30 HP, or fish out 20 gold for 5 HP). A decision may cost gold (`Decision.cost`): the party cannot
  choose it without the gold.

The economy made runs easier (more artifacts), so PR 4 raises Medium to 1.1, Hard to 1.3 and Expert to 1.7.

## Artifacts

The six keep their numbers: each one is a class's starter, and every change measured in PR 5 moved its class out of
line with the others (Pin Cushion +12 lifted the Brawler to 47% at Hard 60, Twin Buckler 6 sank the Archer to 29%,
Tinderbox 8 sank the Mage). Six are new, for the treasure and the shop. Art comes from the art library by slug; without
the image the pixel sprite shows (a recolour; the pack images are not in the repo).

| Artifact (new) | Rarity   | Effect                                                        | Art slug      |
| -------------- | -------- | ------------------------------------------------------------- | ------------- |
| Health Potion  | common   | a dart in the bull heals you 10                               | health-potion |
| Rune Coin      | common   | every treble earns the party 3 gold                           | rune-coin     |
| Magic Ring     | uncommon | darts in the bull deal x2                                     | magic-ring    |
| Bomb           | uncommon | every treble also blasts the next enemy for 10                | bomb          |
| Mana Potion    | rare     | the third dart of a visit on three different numbers deals x2 | mana-potion   |
| Crystal Ball   | rare     | the first dart of each of your visits deals +12               | crystal-ball  |

## Simulation tooling

The admin Simulate already plays best-aim, class-aware bots since PR 801 (`bestAim` in `simulate.ts`). It gets
the run's classes as a choice, so an admin can test a party mix. `npm run balance:dungeon` stays the harness; it
gains a target check (`balanceTargets.ts`) that prints each cell of the table below against its band.

## Targets

Synthetic best-aim bots, 9 floors unless noted. Real players aim worse, so these are upper bounds for a player
who reads every mark.

| Cell                                            | Target                                            |
| ----------------------------------------------- | ------------------------------------------------- |
| Easy, solo, average 40, mean over classes       | 80-95%                                            |
| Medium, party of 2-4, average 50-60             | 55-70%                                            |
| Medium, solo, average 40, every class           | at least 10% (a 40 average's home is Easy)        |
| Hard, solo or party, average 60                 | 35-45%                                            |
| Expert, average 70                              | 15-25%                                            |
| Expert, average 85                              | at least 40%                                      |
| Class spread, solo, any cell                    | at most 15 points                                 |
| Party size, Hard average 60, 4 heroes against 1 | at most 25 points apart                           |
| Tiers, HP lost per fight                        | regular < elite < boss on every difficulty        |
| Act length                                      | 5 floors wins more than 9 floors at the same cell |

## Delivery

1. **Scaling** (`power` on enemies, floor and party scaling, difficulty recentred, three bands, the Knight's and
   the elite pool's tier fixes, the target check).
2. **Heroes** (classes, passives, synergies, starters; class pick screen, loadout, glossary).
3. **Enemies** (Stone Golem, Slime King, Wraith; their sprites as recolours, attack animations, lab entries,
   glossary, the enemies editor's limits).
4. **Economy** (the shop, placing items by a dart, Stone Wall, the treasure weight, the events).
5. **The new artifacts** (the shared vote visit was dropped: the vote stays as PR 775 made it).

Each PR targets `main`, is rebased after the one before merges, and reports its measured table.

Pre-1.0: old Dungeon runs may not replay; the engine's rebuild aborts a run that fails, and admin overrides of an
id that no longer exists are dropped when the content is resolved.
