---
title: FAQ and troubleshooting
description: Answers to common questions about playing, boards and running a server.
sidebar_position: 9
---

# FAQ and troubleshooting

## Playing

**Do I need a board?** No. Enter your darts on the keypad or tap them on the drawn board.

**Does it cost anything?** No. Playing on play.dartca.de is free, and nothing is behind a paywall.

**Does Dartcade need an Autodarts subscription?** Dartcade reads your board from the Autodarts Board Manager on your own
network, not from the Autodarts cloud.

**A dart was read wrong.** Tap the dart in the visit on the match screen and pick the right one. You can correct the open
visit until it ends.

**My friend can't join my lobby.** Check that they are signed in. Send them the lobby link with **Copy link**, or
invite them from your friends list.

**A game mode is missing on my Play page.** It's in early access. The person running the server turns it on at **Admin
→ Feature flags**.

## Boards

**My board shows offline.** See [Pair your board: Troubleshooting](/bridge#troubleshooting).

**Do I need to open ports on my router?** No. The bridge connects out to Dartcade over a secure WebSocket.

**Can I use a board on my friend's account?** With board sharing (early access, flag `boards.sharing.enabled`), a
board's owner can let friends pick the board for their games. While you play at a friend's board, its menu on the match
screen has Start, Stop, Reset and Calibrate, as for your own; its settings stay the owner's. In **Settings → Boards**
the shared board shows next to yours, and you can make it your default board.

**Can I score without Autodarts?** With [Dartcade Vision](/vision) (early access), the bridge scores from its own
cameras, on Linux and Windows.

## Running a server

**Do I need my own server?** No. play.dartca.de is the official server. Run your own only if you want your data on your
own machine. See [Self-hosting](/self-hosting).

**Sign-up says to verify my email, but no mail arrives.** The server has no mail set up. Set `SMTP_URL` and `MAIL_FROM`,
or `EMAIL_VERIFICATION=off`. See [Configuration](/self-hosting/configuration#mail).

**Bridges don't connect to my server.** Check that your proxy passes WebSockets on `/bridge`, and that the bridge uses
`--backend-url wss://your-address`. See [Operations](/self-hosting/operations#reverse-proxy-and-tls).

**Where do I report a bug?** Use **Report a bug** in the app, or open an issue on
[GitHub](https://github.com/W3D3/dartcade/issues).
