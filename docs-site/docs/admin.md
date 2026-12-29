---
title: Admin guide
description: The admin hub, managing users and features, and moderating games.
sidebar_position: 8
---

# Admin guide

Admins run a Dartcade server. Moderators can look at and invalidate games, and nothing else. On a self-hosted server,
the first admin comes from [First start](/self-hosting#first-start).

Open **Admin** from the side menu. The hub groups its tools under four headings: Insights, Moderation, Operations and Labs.

![The admin hub](/img/admin-hub.webp)

## Insights

- **Activity.** Sign-ups, games per day, who is online, what is running.
- **Users.** Find a player, promote them to moderator or admin, ban them, give XP, set or reset a ranked rating, or **View
  as** them to see the app as they do.
- **Bridges.** Every board's bridge: versions, systems, online or stale.
- **System.** The version, runtime, database and live connections. **Copy debug info** for a bug report.
- **Feature flags.** Turn features on for admins, chosen players or everyone. See [Feature flags](/self-hosting/feature-flags).

## Moderation

Moderators see only this heading.

- **Games.** Every game on the server. Open one, invalidate it with a reason (it leaves stats and ratings, players still
  see it marked), restore it, or delete it for good. A running ranked game can be voided.
- **Chat reports** and **Course reports.** Reported chat messages and Minigolf courses.
- **Ranked queue.** Who is searching for a ranked match. Take someone out of the queue.

## Operations

- **Daily & weekly missions.** Schedule the daily and weekly missions (early access).
- **Minigolf courses.** The official courses and their holes.
- **Cosmetics.** Every reward and how it unlocks.
- **Donations.** Hand the Supporter badge to a donor who couldn't be matched to an account.
- **Maintenance notice.** Warn every user before planned downtime.
- **Seasons.** Schedule the next season with its name, dates and rewards track, change one, or start the next one
  now. A season runs until the next one starts; starting one resets everyone's level and XP (what they unlocked stays
  theirs), so turn `progression.seasons.enabled` on for everyone first.

## Labs

Tools for features in development: Dungeons & Darts, the coach sandbox, the Minigolf bench and **Dart samples** (training
images for dart detection, kept on your server, to look at and download).

Admin actions that change a player's data or a game are kept in an audit log.
