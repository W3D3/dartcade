---
title: Dart Soccer
description: Win the ball with a bull, then score goals on the doubles. The first side to the target wins.
sidebar_position: 13
---

# Dart Soccer

:::info[Early access]

This mode needs the flag `gamemode.soccer.enabled` (on for admins by default). Until it is on for you, it doesn't show on the Play page.

:::

A game for two players or two teams. Win the ball with a bull, then score goals on the doubles before the other side
takes it back.

![Dart Soccer in progress](/img/mode-soccer.webp)

## Rules

- Nobody has the ball at the start. A bull, the outer bull or the bullseye, wins it.
- With the ball, every double and the bullseye is a goal. Without it, a double counts for nothing.
- Each dart counts as it lands: a bull and then a double in the same visit wins the ball and scores.
- Your side keeps the ball through its goals until the other side hits a bull.
- The first side to the goal target wins, on the dart that scores it.
- With **Require unique doubles** (on by default) a side scores each double, and the bullseye, once. Hitting one again
  with the ball is no goal: the screen says "Already scored", and the board lights only the doubles you can still
  score.

In teams, the players take turns across the teams, and a team shares the ball and the goals.

## Options

| Option                 | Choices        | Default | What it does                                                               |
| ---------------------- | -------------- | ------- | -------------------------------------------------------------------------- |
| First to               | 3, 5, 10, 20   | 10      | The goals a side needs to win.                                             |
| Require unique doubles | On, Off        | On      | On: each double scores once per side. Off: every double scores every time. |
| Format                 | Singles, Teams | Singles | Two players, or two [teams](/features/teams).                              |
| Bull off               | Off, WDC, PDC  | WDC     | See [Bull off](/features/bull-off).                                        |
