---
title: Bomb Defusal
description: Cut the bomb's wires in order by checking out each one under its colour's rule, before the clock runs out.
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
exactly 0 with a last dart the wire's colour allows and the wire is cut. Cutting a wire ends your visit: pull your
darts, and the next wire goes live at its full number for the next visit (yours in solo, the next player's in co-op).
Cutting the last wire defuses the bomb at once.

| Wire   | Rule       | The last dart must be          |
| ------ | ---------- | ------------------------------ |
| Grey   | Single out | anything that scores           |
| Blue   | Master out | a double, a treble or the bull |
| Yellow | Double out | a double or the bull           |

- A visit without a cut puts the wire back to its full number for the next visit.
- **No outshot**: once the darts you have left can no longer cut the wire (say 150 left with two darts on yellow), the
  visit ends there and the caller says "No score". The wire goes back to its full number. It costs no time.
- **Wrong wire** (a bust): going below 0, being left on 1 on a blue or yellow wire, or reaching 0 on the wrong last
  dart. The clock loses the bust penalty and your visit ends.
- A miss scores nothing and is never a bust.
- Sounds play only for what happens while you watch, never on a page reload. A cut wire snips and chimes (the hit
  sound switch in the settings drawer). The last 20 seconds beep once a second, faster in the last five, and the bomb
  going off booms (both the bust sound switch). Every sound follows the sound effects volume.

## The clock

The clock starts with the first dart and runs without stopping: through takeouts and between players. The last cut
stops it. At 0:00 the bomb goes off. Corrections never give time back. The screen shows the route to cut the live wire
with the darts you have left.

The result screen and the game's details page list every wire with how long it took: from the cut before it (or the first dart) to its own cut. The fastest wire is marked green, the slowest red, and on a boom the wire it went off on shows as not cut, with the time spent on it.

## Options

| Option       | Choices                    | Default | What it does                                                                                                                                                                                                                                                                                                                                                                                |
| ------------ | -------------------------- | ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Difficulty   | Easy, Normal, Hard, Custom | Normal  | Easy: 5 grey wires, 5:30. Normal: 3 grey and 3 blue wires in a random order, 6:30. Hard: 3 grey, 2 blue and 2 yellow wires in a random order with the last one yellow, 7:30. The numbers are random; the colours are not. An admin can change each preset's time (the flags `defuse.time.easy`, `.normal` and `.hard`, in seconds, multiples of 15); a game keeps the time it started with. |
| Custom bomb  | 4–8 wires                  | –       | Each wire's colour or Random, the numbers each colour is dealt from, and the time (1:00 to 10:00).                                                                                                                                                                                                                                                                                          |
| Bust penalty | None, 10 s, 15 s, 30 s     | 15 s    | What a wrong wire takes off the clock.                                                                                                                                                                                                                                                                                                                                                      |
| Bull         | 25/50, 50/50               | 25/50   | How the bull scores, as in X01.                                                                                                                                                                                                                                                                                                                                                             |

Bots can play it. A game doesn't count for stats or ratings; your fastest defuse of each preset is kept as your best.
