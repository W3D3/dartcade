---
title: Bob's 27
description: Bob Anderson's doubles routine. Start on 27, add each double you hit, lose it when you miss them all.
sidebar_position: 9
---

# Bob's 27

Play it: [https://play.dartca.de/#/play/bobs27](https://play.dartca.de/#/play/bobs27)

:::info[Early access]

This mode needs the flag `gamemode.bobs27.enabled` (on for admins by default). Until it is on for you, it doesn't show on the Play page.

:::

Bob Anderson's doubles routine. You start on 27 points. Each round is three darts at one double, from D1 to D20, then
the bull.

![Bob's 27 in progress](/img/mode-bobs27.webp)

## Rules

- Each hit on the round's double adds its value. D1 is 2, D20 is 40, the bull round's inner bull is 50.
- A round without a hit takes the double's value off, once.
- Below zero, you're out (unless the option says to keep going). Players who are out are skipped.
- The highest score after the last round wins. Players who went out place by how far they got.

The match screen warns you when a round without a hit would put you out.

## Options

| Option     | Choices         | Default | What it does                                                         |
| ---------- | --------------- | ------- | -------------------------------------------------------------------- |
| Bull round | On, Off         | On      | After D20, one more round on the bull. Off, the game ends after D20. |
| Below zero | Out, Keep going | Out     | Out is the classic rule. Keep going plays on with a negative score.  |
| Bull off   | Off, WDC, PDC   | Off     | See [Bull off](/features/bull-off).                                  |
