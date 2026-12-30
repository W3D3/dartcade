---
title: Bomb Defusal
description: Cut the bomb's wires in order by checking out each one's number within a visit, before the clock runs out.
sidebar_position: 12
---

# Bomb Defusal

:::info[Early access]

This mode needs the flag `gamemode.defuse.enabled` (off for everyone by default; an admin turns it on at Admin › Feature flags). Until it is on for you, it doesn't show on the Play page.

:::

A bomb with coloured wires and one countdown. Cut the wires in order, each by checking out its number within a visit,
before the clock hits zero. Play it alone or together: in co-op everyone shares one bomb and one clock, takes turns by
visit, and wins or loses together.

## Cutting a wire

Only the first wire not yet cut is live. Your visit counts down from its number, as X01 does from your score. Reach
exactly 0, with any dart, and the wire is cut. Cutting a wire ends your visit: pull your darts, and the next wire
goes live at its full number for the next visit (yours in solo, the next player's in co-op). Cutting the last wire
defuses the bomb at once.

A wire's colour tells you what its number takes to cut in one visit, named on the bomb and in the lists by what it
needs. A big dart is a double, a treble or a bull. Each tier also has its own shape, so you can tell them apart
without the colours:

| Wire   | Shape   | Tier        | Numbers on a preset | Needs                                  |
| ------ | ------- | ----------- | ------------------- | -------------------------------------- |
| Grey   | circle  | Singles     | 1–60                | singles only (S20 S20 for 40)          |
| Blue   | square  | 1 big dart  | 61–100              | one double or one treble (D20 S20 S14) |
| Yellow | diamond | 2 big darts | 101–120             | a treble and a double (T20 D20 S20)    |

- A visit without a cut puts the wire back to its full number for the next visit.
- **No outshot**: once the darts you have left can no longer cut the wire (say 130 left with two darts), the
  visit ends there and the caller says "No score". The wire goes back to its full number. It costs no time.
- **Wrong wire** (a bust): going below 0. The clock loses the bust penalty (none by default) and your visit ends.
- A miss scores nothing and is never a bust.
- Sounds play only for what happens while you watch, never on a page reload. A cut wire snips and chimes (the hit
  sound switch in the settings drawer). The last 20 seconds beep once a second, faster in the last five, and the bomb
  going off booms (both the bust sound switch). Every sound follows the sound effects volume.

## The clock

The clock starts with the first dart and runs without stopping: through takeouts and between players. The last cut
stops it. At 0:00 the bomb goes off. Corrections never give time back. The screen shows the route to cut the live wire
with the darts you have left: the cheapest one, as its colour promises (S20 S20 for a grey 40, not D20).

The result screen and the game's details page list every wire with how long it took: from the cut before it (or the first dart) to its own cut. The fastest wire is marked green, the slowest red, and on a boom the wire it went off on shows as not cut, with the time spent on it.

## The numbers

Every number gets a difficulty score: what its cheapest cut in one visit demands. A single costs 1, a double or the
outer bull 3, a treble 4, the bull 5, and one more when the last dart can't be a single. So 60 (S20 S20 S20) scores 3,
74 (S14 D20 S20) 5 and 90 (S10 T20 S20) 6.

Each difficulty deals a fixed mix of colours in a random order, never a wire above its maximum score, and only bombs
whose wires add up to its budget, so no bomb is much luckier than another. It is meant for players of about the
3-dart average shown.

| Difficulty | For an average of | Wires                           | Most a wire scores             | Budget | Time |
| ---------- | ----------------- | ------------------------------- | ------------------------------ | ------ | ---- |
| Easy       | 30                | 5 grey                          | 3 (up to 60)                   | 8–10   | 6:15 |
| Normal     | 40                | 3 grey, 3 blue                  | 5 (up to 80, no treble needed) | 18–19  | 9:00 |
| Medium     | 50                | 2 grey, 4 blue                  | 6 (up to 100)                  | 24–26  | 7:30 |
| Hard       | 60                | 2 grey, 4 blue, 1 yellow (last) | 8 (up to 120)                  | 30–32  | 7:45 |
| Extreme    | 70                | 1 grey, 4 blue, 3 yellow (last) | 8 (up to 120)                  | 45–47  | 9:00 |

A Custom bomb has no budget. Each of its wires is a colour (any number of that tier), Random (one of the colours
you allow) or a number you pick. The editor shows the bomb's difficulty on the same scale, next to the presets'
budgets.

## Options

| Option       | Choices                                     | Default | What it does                                                                                                                                                                                                    |
| ------------ | ------------------------------------------- | ------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Difficulty   | Easy, Normal, Medium, Hard, Extreme, Custom | Normal  | See The numbers above. An admin can change each preset's time (the flags `defuse.time.easy`, `.normal`, `.medium`, `.hard` and `.extreme`, in seconds, multiples of 15); a game keeps the time it started with. |
| Custom bomb  | 4–8 wires                                   | –       | Each wire's colour, Random or a number, and the time (1:00 to 10:00).                                                                                                                                           |
| Bust penalty | None, 10 s, 15 s, 30 s                      | None    | What a wrong wire takes off the clock.                                                                                                                                                                          |
| Bull         | 25/50, 50/50                                | 25/50   | How the bull scores, as in X01.                                                                                                                                                                                 |

Bots can play it. A game doesn't count for stats or ratings; your fastest defuse of each preset is kept as your best.
