---
title: Admin guide
description: The admin hub, managing users and features, and moderating games.
sidebar_position: 8
---

# Admin guide

Admins run a Dartcade server. Moderators can look at and invalidate games, and nothing else. On a self-hosted server,
the first admin comes from [First start](/self-hosting#first-start).

Open **Admin** from the side menu. The hub groups its tools under four headings.

![The admin hub](/img/admin-hub.webp)

## People and moderation

- **Users.** Find a player, promote them to moderator or admin, ban them, give XP, set or reset a ranked rating, or **View
  as** them to see the app as they do.
- **Games.** Every game on the server. Open one, invalidate it with a reason (it leaves stats and ratings, players still
  see it marked), restore it, or delete it for good. A running ranked game can be voided.
- **Ranked queue.** Who is searching for a ranked match. Take someone out of the queue.
- **Course reports** and **Chat reports.** Reported Minigolf courses and chat messages, for moderators.
- **Donations.** Hand the Supporter badge to a donor who couldn't be matched to an account.

## Content and cosmetics

- **Minigolf courses.** The official courses and their holes.
- **Daily & weekly missions.** Schedule the daily and weekly missions (early access).
- **Cosmetics.** Every reward and how it unlocks.

## Platform and data

- **Feature flags.** Turn features on for admins, chosen players or everyone. See [Feature flags](/self-hosting/feature-flags).
- **Activity.** Sign-ups, games per day, who is online, what is running.
- **Bridges.** Every board's bridge: versions, systems, online or stale.
- **Dart samples.** Training images for dart detection, kept on your server, to look at and download.
- **System.** The version, runtime, database and live connections. **Copy debug info** for a bug report.

## Labs

Tools for features in development, such as the Minigolf bench and the coach sandbox.

Admin actions that change a player's data or a game are kept in an audit log.
