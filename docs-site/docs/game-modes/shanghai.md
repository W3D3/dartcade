---
title: Shanghai
description: Round n aims at the number n. A single, double and treble of it in one visit wins at once.
sidebar_position: 8
---

# Shanghai

Play it: [https://play.dartca.de/#/play/shanghai](https://play.dartca.de/#/play/shanghai)

:::info[Early access]

This mode needs the flag `gamemode.shanghai.enabled` (on for admins by default). Until it is on for you, it doesn't show on the Play page.

:::

Round 1 aims at the 1, round 2 at the 2, and so on. Only the round's number scores: a single scores n, a double 2n
and a treble 3n. Hit a single, a double and a treble of it in one visit, in any order, and that is a **Shanghai**: it
wins the game at once. Otherwise the highest total after the last round wins.

![Shanghai in progress](/img/mode-shanghai.webp)

## Options

| Option                  | Choices                    | Default     | What it does                                                                                |
| ----------------------- | -------------------------- | ----------- | ------------------------------------------------------------------------------------------- |
| First round, last round | 1–7, 1–9, 1–20 or your own | 1 to 7      | The numbers the rounds aim at.                                                              |
| Bull round at the end   | Off, On                    | Off         | One more round on the bull: 25 for the outer bull, 50 for the bull. No Shanghai there.      |
| Shanghai wins instantly | On, Off                    | On          | Off, a Shanghai only scores.                                                                |
| Tie break               | Bull rounds, Shared place  | Bull rounds | Players level after the last round throw bull-only rounds (up to five), or share the place. |
| Bull off                | Off, WDC, PDC              | Off         | See [Bull off](/features/bull-off).                                                         |
