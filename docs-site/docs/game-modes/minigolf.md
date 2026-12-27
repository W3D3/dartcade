---
title: Minigolf
description: Where your dart lands sets the putt. Real physics rolls the ball over the hole and into the cup.
sidebar_position: 4
---

# Minigolf

Play it: [https://play.dartca.de/#/play/minigolf](https://play.dartca.de/#/play/minigolf)

Your dart is the putter. The angle on the board is the direction, and the distance from the bull is the power. Then real
physics rolls the ball over the hole, off the walls and into the cup. Everyone plays the same hole, one stroke per
visit, and the lowest total over the course wins.

![A Minigolf hole in 3D](/img/mode-minigolf.webp)

## Options

| Option               | Choices                                             | Default                   | What it does                                                                                             |
| -------------------- | --------------------------------------------------- | ------------------------- | -------------------------------------------------------------------------------------------------------- |
| Course               | an official course, Mixed course, or another course | the first official course | The holes you play. Pick it in the course card with **Change course**.                                   |
| Darts per stroke     | 3 tries, 1 dart                                     | 3 tries                   | With 3 tries, a new dart replaces your last shot. Pull the darts to keep it.                             |
| Max strokes per hole | a number                                            | 6                         | Not in the cup by then: the hole counts one more.                                                        |
| Ball contact         | Off, On                                             | On                        | Balls can knock each other. A ball knocked into the cup counts.                                          |
| Aim assist           | On, Off                                             | On                        | A putt close to a clear line to the cup is pulled onto it.                                               |
| Shot preview         | Off, On                                             | On                        | While you can still replace a try, shows a straight aim line as far as the putt would roll on flat felt. |

## Courses

**Choose a course** lists the official courses, the ones you played recently and your own. **Browse all** opens every
course you may play, with search and filters for difficulty, length and features.

:::info[Early access: make your own courses]

With the flag `minigolf.userCourses.enabled` (on for admins by default), you can build holes and courses in the editor,
test a hole with a bot, publish a course for your friends or everyone, and copy someone else's to change it.

:::

The 3D view has quality settings (Low, Medium, High, Auto) in the match screen's settings, for slower devices.
