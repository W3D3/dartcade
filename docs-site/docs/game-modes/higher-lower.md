---
title: Higher Lower
description: Two bars, high and low. Land above the high bar or under the low bar, or lose a life.
sidebar_position: 6
---

# Higher Lower

Play it: [https://play.dartca.de/#/play/hilo](https://play.dartca.de/#/play/hilo)

A game about controlling your score instead of maximising it. There are two bars, high and low. Each visit must land
above the high bar or below the low bar, and its total moves that bar for the next player. Land between them and you
lose a life. The last player with lives left wins. You need at least two players.

![Higher Lower in progress](/img/mode-hilo.webp)

## Rules

- A visit above the high bar becomes the new high bar. A visit below the low bar becomes the new low bar.
- A visit between the bars, or equal to one, costs a life.
- A dart that misses the board scores 0. If your total isn't already above the high bar, a miss costs a life at once.
- Darts you don't throw count as misses.
- A player without lives is out. The others place by when they went out.

## Options

| Option                      | Choices       | Default | What it does                                                           |
| --------------------------- | ------------- | ------- | ---------------------------------------------------------------------- |
| Start high bar              | 1 to 180      | 41      | The first high bar.                                                    |
| Start low bar               | 0 to 179      | 21      | The first low bar.                                                     |
| Lives                       | 1 to 7        | 3       | Lives each player starts with.                                         |
| Treble 1 counts as 0        | Off, On       | Off     | A treble 1 scores nothing.                                             |
| Match the extremes          | Off, On       | On      | 180 beats a high bar of 180, and 0 beats a low bar of 0.               |
| Keep bars after a life lost | Off, On       | Off     | Off sets the bars back to their start numbers whenever a life is lost. |
| Bull off                    | Off, WDC, PDC | Off     | See [Bull off](/features/bull-off).                                    |
