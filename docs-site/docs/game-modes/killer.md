---
title: Killer
description: A party game. Everyone owns a number. Hit yours to become a killer, then take the others' lives.
sidebar_position: 10
---

# Killer

Play it: [https://play.dartca.de/#/play/killer](https://play.dartca.de/#/play/killer)

:::info[Early access]

This mode needs the flag `gamemode.killer.enabled` (off for everyone by default). Until it is on for you, it doesn't show on the Play page.

:::

A party game for two or more. Everyone owns a number from 1 to 20. Hit your own number to become a **killer**. As a
killer, every hit on another player's number takes one of their lives. The last player standing wins, and the others
place in the order they went out.

![Killer in progress](/img/mode-killer.webp)

## Options

| Option                 | Choices                         | Default     | What it does                                                                                                  |
| ---------------------- | ------------------------------- | ----------- | ------------------------------------------------------------------------------------------------------------- |
| Lives                  | 1 to 5                          | 3           | Lives each player starts with.                                                                                |
| Numbers                | Random, Throw for it            | Random      | Dealt at random, or drawn: each player throws one dart with the other hand and keeps the free number it hits. |
| Kill ring              | Doubles, Trebles, Whole segment | Doubles     | Which part of a number counts. On the whole segment, a single is one hit, a double two and a treble three.    |
| Become a killer        | 1 to 3 hits                     | 1           | Hits on your own number it takes to become a killer.                                                          |
| Own number as a killer | Lose a life, Nothing, Heal      | Lose a life | What a killer's hit on their own number does. Heal adds a life, up to the starting lives.                     |
| Bull off               | Off, WDC, PDC                   | Off         | See [Bull off](/features/bull-off).                                                                           |

Each dart counts as it lands. The dart that leaves one player standing ends the game at once.
