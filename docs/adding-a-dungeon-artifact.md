# Adding Dungeons & Darts content

The game's content is data in `backend/src/shared/dungeon/content/`. The engine reads it through hooks
and never names a piece of content, so new content is an entry in one of these files. The rules are in
the [game spec](superpowers/specs/2026-11-27-dungeon-design.md) and the numbers in the
[content catalogue](superpowers/specs/2026-11-27-dungeon-content.md).

Each registry is a `const` object checked with `satisfies`, and its id type is its keys. A typo in an id
that another entry names (a class's starting artifact, an encounter's enemy, an event's item) fails the
typecheck. `backend/src/shared/dungeon/content.test.ts` checks what the compiler can't: every entry has a
description and a hook or a modifier, and no id is used by two kinds of content.

## Content edited at runtime

The code's content is the default and the source of truth. To prototype and balance without a deploy,
an admin can override some of it on the Dungeons & Darts admin page (`#/admin/dungeon`, one tab per tool): the Segment items
(`#/admin/dungeon/segments`), Enemies (`#/admin/dungeon/enemies`) and Artifacts (`#/admin/dungeon/artifacts`) tabs. Each tab edits a form that holds only what differs from the code, tests
it (Simulate plays bot runs on the server on the unsaved form, Play it starts a run on the admin's board
with the saved set) and saves it (the Overview tab lists what is overridden and resets it all; the Simulate tab runs bots on the saved content). The schemas in `content/overrides.ts` decide what may be saved; the
saved documents live in the `dungeon_content` table (`backend/src/db/dungeonContent.ts`, API
`backend/src/api/adminDungeon.ts`). Once a balance works, put it into the code and reset the page.

A save replaces the live content (`backend/src/games/dungeonContent.ts`) that every run reads when it
starts (`init` in `backend/src/games/dungeon.ts`, into `RunState.content`). Nothing keeps a game's content
with it: a stored run replays with what is saved now, and one that no longer replays after a restart is
aborted by the engine's rebuild. That is fine for a prototyping tool and is why final numbers belong in
the code. Only what the pages can edit is read this way: the classes, which keep code, still come from
their registry. Artifacts are rules (`content/artifactRules.ts`), read from `RunState.content.artifacts`;
the view's `artifacts` carries the live name, rarity, text, trigger, art and sprite of every artifact it names,
and the SPA reads them through `artifactInfo` (`lib/dungeon/artifactInfo.svelte.ts`), so tooltips, the
glossary and every screen show an edit. A class artifact can be retuned but stays its class's. The engine reads enemies from the run's content (`RunState.content.enemies`)
through a `roster` argument (`defencesAt`, `planIntents`, `enemyTurn`, `intentView`), which defaults to the
code's `ENEMIES` for the playground and tests. An admin's enemy borrows a built-in `sprite`, may pick another
intent's animation (`Intent.fx`) and `appears` alone in extra encounters (`encounterPool` in `content/rooms.ts`);
the view carries each enemy's `name`, `sprite` and its intent's `fx`, so the SPA never looks a kind up.

## Add an artifact

1. Add an entry to `ARTIFACTS` in `content/artifacts.ts`, keyed by its id in camel case. An artifact is data:
   its rules (`content/artifactRules.ts`), each a hook, the conditions that must all hold and its effects. The
   same shape is what the Artifacts tab edits and saves, so an admin can retune it without a deploy:

   ```ts
   shotgunShell: {
   	name: 'Shotgun Shell',
   	sprite: 'shotgunShell',
   	rarity: 'common',
   	trigger: 'On each dart',
   	text: 'Each dart on a different segment than your previous dart deals +8 damage.',
   	rules: [{ hook: 'onDart', when: [{ kind: 'scoring' }], effects: [{ effect: 'base_add', value: 8 }] }],
   },
   ```

   The conditions are `scoring`, `rings` (a list of rings; `bull` and `bullseye` are the bull), `sameAsPrevious`,
   `allThreeSame`, `allDifferent`, `dart` (its place in the visit, 1 to 3), `targetChilled`, `anotherEnemy` and
   `healerNumber`; an after-visit rule may only use the visit-wide two. A value is a number or one read from the
   game: `heroBlock`, `dealtSum` (the visit's damage so far, after a dart) or `numberHit`, times a share and
   rounded (`{ from: 'numberHit', times: 0.25, roundTo: 5 }` is Tower Shield's block). A read value of 0 or
   less drops its effect; a fixed negative one (a curse) applies. `text` keeps a hand-written line; without
   it the text is rendered from the rules (`describeArtifact`). A condition the engine lacks is a code change:
   a new `Cond` in `artifactRules.ts` (`holds`, `condText`), its schema in `artifactSchema.ts` and its row in
   the tab's `RuleEditor.svelte`.

2. Add its sprite to `SPRITES` in `backend/frontend/src/lib/dungeon/sprites.ts`: a palette and one string per
   pixel row, each character an index into the palette and `.` transparent. Draw no outline: the screens draw
   the rarity outline around the silhouette. The typecheck fails until the sprite is there.
3. Add a case to `resolve.test.ts` that throws a fixed visit and checks the damage and the trace steps.

A hook returns effects and never changes state. Each dart resolves as soon as it lands: `resolveDart`
(`resolve.ts`) applies its hooks and writes one trace step for each, which is what the screen pops for
that dart. A hook never sees a later dart of the visit. Pick the hook by when the artifact fires:

| Hook         | Fires                                                                                                  | Sees                                                                                                                                                                       |
| ------------ | ------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `onDart`     | as each dart lands, before its damage                                                                  | the dart, the visit's darts so far (this one last), the previous dart, `dealt` (the earlier darts' damage), `target` (the enemy it hits: kind, chilled, burn), the thrower |
| `afterDart`  | as each dart lands, after its damage is dealt                                                          | the same, plus `damage`                                                                                                                                                    |
| `afterVisit` | once, when the visit is over: its last dart, the last enemy down, or the takeout (`resolveAfterVisit`) | the visit and the thrower                                                                                                                                                  |

Prefer `onDart`/`afterDart` when the condition is known at a dart: a "three darts" artifact fires on the
third (Piercing Sword doubles the third dart and repeats the first two's damage in its `afterDart`). Use
`afterVisit` only for what needs the visit to be over, such as Spiked Buckler's "last dart", since a visit
can end after one or two darts; the screen shows it as one visit bonus after the darts.

An effect is one of `base_add`, `mult_add`, `mult_mul` (the dart's damage is Base x Mult, rounded down),
`block` and `heal` (the thrower, or every living hero with `party: true`), `burn` and `chill` (the dart's
target), `gold`, or `damage` (the front enemy, or with `second: true` the next living enemy after the
target). An effect the engine doesn't have yet is a new `EffectKind` in `content/types.ts`, a case in
`applySide` in `resolve.ts`, and the value in `DungeonTraceStep.effect` in `schema/game-ws-v1.json`
(then `npm run gen:api`).

A lasting change that no single dart causes is a modifier (`Modifiers` in `content/types.ts`), read where
it applies: `maxHp` when the run starts (`beginRun` in `run.ts`), `blockCarry` at the end of a round
(`enemyTurn.ts`).

Treasure rooms and shops offer every artifact of the run's content but the class ones (`offeredIds` in `artifacts.ts`), so a new one, in code or saved on the Artifacts tab, shows up in offers at once.

## Add a segment item

A segment item is data, so an admin can also add or change one at runtime (above). To add one in code, add
an entry to `SEGMENT_ITEMS` in `content/segmentItems.ts`: a name, a rarity, the `rings` it fires on (empty:
any ring) and its `effects`. Its text is rendered from those (`describeItem`), and `itemEntry` turns it into
the `onDart` hook `resolve.ts` fires, for any hero whose dart lands on the number it sits on, before the
thrower's artifacts. Items reach the board through event outcomes (`{ kind: 'item', item: '<id>' }` in
`content/events.ts`), which place them on a random free number, and through the saved start board
(`DungeonContent.board`, placed by `beginRun`). `DUNGEON_RULES.slotsPerNumber` in `rules.ts` caps the items
per number. An item that needs an effect the engine doesn't have is a code change (see the effects above).

## Add a class

Add an entry to `CLASSES` in `content/classes.ts` with a `startingArtifact`. Its hooks fire after the
thrower's artifacts. No two heroes in a run may share a class. Give it a sprite (facing right) in `SPRITES` and a colour in `CLASS_COLOR`
(`backend/frontend/src/lib/dungeon/view.ts`): its HP bar and its bars on the run summary.

## Add an enemy

Add an entry to `ENEMIES` in `content/enemies.ts` and a sprite (facing right; the battle screen turns it) in
`SPRITES`, then name it in an encounter in `content/rooms.ts`:

- `hp`: base HP for one player on floor 1. `enemyScale` in `rules.ts` scales it, and the attacks, by party size, floor and
  difficulty; the enemy keeps its scale (`maxHp`, `power`) from the moment it appears.
- `pattern`: the intents it cycles through, one per round. An `attack` hits every living hero. `pierce`
  ignores block.
- `defences`: the spots it is `weak` to (x2), `resist`s (x0.5) and is `immune` to (x0). A spot is a number
  (`{ number: 19 }`) or a ring of any number (`{ ring: 'double' }`; `bull` covers both bulls).
- `phases` (optional): defences that replace the base ones once its HP falls to `below` of its max HP.
- If you make a number immune, make a number beside it weak, best the one it flanks (immune 7 and 3: weak
  19, which sits between them), so aiming next to the immune numbers is a risk worth taking. A regular
  fight enemy never resists singles; leave that to elites and bosses. `content.test.ts` checks both.

`ENCOUNTERS` lists each battle room's encounters by floor. An encounter is the enemies front first; the
front one is the target.

## Add an event

Add an entry to `EVENTS` in `content/events.ts`: a title, a text and two to four decisions, each a label
and a list of outcomes (`gold`, `hp`, `artifact`, `item`). An `hp` outcome never downs a hero. The map
generator draws events with the weight `DUNGEON_RULES.map.weights.event` in `rules.ts`.

## Try it in the admin playground

The Playground tab (`#/admin/dungeon/playground`; Admin hub, Labs, Dungeons & Darts) runs the same `resolveVisit` (the visit's darts folded with `resolveDart`, then `resolveAfterVisit`) and `enemyTurn` in the
browser with no game, board or database. Its pickers read the registries in `content/` when the page
renders, so a new artifact, segment item, class or enemy is in the lists as soon as the entry exists: there
is nothing to register in the playground.

1. Pick a scenario or build one: heroes (class, HP, block, artifacts), enemies (HP, burn, chill), items on
   board numbers, the round, the difficulty and the seed.
2. Throw: click the board, or type a script such as `t20 t20 s5` or `D16, 25, miss` (`s`, `d`, `t` and a number,
   `20x3`, `25`, `bull`, `miss`), then End visit.
3. Read the Result panel: each dart's steps name the segment item, artifact, class or weakness that fired,
   with the running Base x Mult, and the diff lists what the visit changed. Run enemy turn plays the round.
4. Determinism check replays the log twice and compares the whole state, which catches a hook that reads a
   clock or `Math.random`. Copy as a test case writes the setup and the log as a Vitest test for
   `resolve.test.ts`, with today's result as the expectation.

The page is admin only and is not behind `gamemode.dungeon.enabled` (like the minigolf bench). It never
stores a game; presets live in the browser's local storage or as exported JSON files.

## Try it in the animation lab

The Animations tab, `#/admin/dungeon/animations`, plays every animation without a game. It mounts the
game's own `BattleStage`, `FxLayer`, `DartPop`, `VisitRows`, `BossIntro` and room screens on a sample party, so what plays is what
the game plays. The list is `ANIMATIONS` in `lib/dungeon/animations.ts`, and **a new animation is one entry there**
(`id`, `label`, `category`, `description`, typed `params` with defaults, and `play(ctx, params)` returning
`{ stop, done }`), which then shows up in the lab with a parameters panel built from its schema.

- A new pixel effect kind (a key in `FX` in `lib/dungeon/fx/effects.ts`) needs no entry: the lab makes `fx.<kind>` for
  every key, from its line in `KINDS` (a note and a category; the typecheck asks for it).
- An enemy intent needs no entry either: the lab makes `attack.<intent id>` from `ATTACK_FX` and plays it as a one-action
  enemy turn on the real stage (the attacker's move, the effect, the hits, the shake).
- Anything else (a screen, a CSS motion) is one `Animation` that calls `ctx.scene` (`fx`, `status`, `playVisit`, `attack`, `screen`)
  and schedules with `timeline(ctx.clock, ...)`. Time it on `ctx.clock`, never `setTimeout`, so the transport's speed (0.1× to 2×), Pause and Step (one 1/60 s frame) work on it. Pixel effects read the clock through
  `FxLayer`'s `clock` prop, which only the lab passes; the game keeps its own frame loop.
- The lab also has a sequence builder (drag to reorder), the playground's scenarios (the engine runs the preset and the lab
  plays the visit and the enemy turn it produced), integer zoom, three backgrounds, a seed per effect and a Reduced motion
  switch. Reduced motion forces the script paths (`reducedMotion()`: effects, the darts jump to their result); motion written in CSS
  `@media` follows the system setting. Its address (`&s=…`) holds the whole state, and Copy as JSON gives the same text.

## Change a game property

Every number a run plays by is in `DUNGEON_RULES` in `rules.ts`: party size, starting HP, items per
number, offer size, Chill, the map's room weights and the gold per fight. The lobby picks the fields of
`DungeonConfig` (difficulty and floors). To let the lobby pick another property, add it to `DungeonConfig`
and `DEFAULT_CONFIG`, give it a `configMeta` entry with options in `backend/src/games/dungeon.ts`, read it in
`rulesOf`, and add its key to `OPTION_FIELDS.dungeon` in `backend/frontend/src/lib/components/GameSettings.svelte`.
Darts per visit is fixed by the engine (`DARTS_PER_VISIT` in `backend/src/shared/darts.ts`).

A rule change that would replay a stored game differently needs a new `version` in
`backend/src/games/dungeon.ts`.

## Adding an enemy attack

An enemy's `pattern` (`content/enemies.ts`) lists its intents, each with a stable `id`. The enemies' turn
logs every action by that id, and the battle screen plays it from `ATTACK_FX` in
`backend/frontend/src/lib/dungeon/attackFx.ts`: the pixel effect (a kind in `fx/effects.ts`), where it plays
(on each hero it hits, on the enemy itself, across the party's floor), how the enemy moves and how hard the
screen shakes. A new id fails the typecheck until it has an entry there; `'default'` plays the generic
lunge and hit.

## Tooltips

An artifact, segment item or class shows its own `name`, `rarity`, `trigger` and `description` as its tooltip,
so a new entry needs no extra text: write the description from what the hooks do. A new kind of effect, intent,
room or ring has to be named in `backend/frontend/src/lib/dungeon/glossary.ts` (`EFFECT_TERM`, `INTENT_TERM`,
`ROOM_TERM`, `RING_TERM`, plus a `TERMS` entry): the typecheck fails until it is. Build a term's text from
`DUNGEON_RULES` and the other engine constants, never a copied number, so a balance change keeps it true.

## Adding an admin tool

Every Dungeons & Darts admin tool is a tab of the one page at `#/admin/dungeon/<tab>`. A new tool is one entry in
`DUNGEON_TABS` (`lib/admin/dungeon/tabs.ts`: id, title, icon, loader) and one component, in `lib/components/dungeon/admin/` as
`<Name>Tab.svelte`: no route, no hub card, no breadcrumb. `tabs.test.ts` fails when a tab component is not in the table or the table
names a missing one. An editor registers `guardUnsaved(() => ed.dirty)` in `onMount` so the page asks before leaving it with a draft.
