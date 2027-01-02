---
title: Webhooks and Home Assistant
description: Send your game's events to your own addresses, from Dartcade's server or from your board's bridge, and make Home Assistant react to a 140.
sidebar_position: 12
---

# Webhooks and Home Assistant

:::info[Early access]

Webhooks need the flag `webhooks.enabled` (on for admins by default). Local webhooks also need a bridge with adbridge
level 6 or newer: update it in **Settings → Boards**.

:::

A webhook sends a request when something happens in your game: a dart, a visit of 140 or more, a 180, a checkout, a won
game. Home Assistant can flash the living room lights on it, a chat can get a message, your own server can log every
dart.

![The webhooks list in Settings](/img/webhooks-list.webp)

## Remote or local

Each webhook is sent one of two ways:

- **Remote**: Dartcade's server sends it. Use it for addresses on the internet (a chat webhook, your own server). It
  only reaches public addresses.
- **Local**: your board's bridge sends it, on your own network. Use it for Home Assistant, WLED and anything else at
  home. It only reaches addresses on your network (such as `192.168.x.x`, `10.x.x.x` or `homeassistant.local`), never the
  internet. Pick the board whose bridge sends it.

## Flash the lights on 140 or more

1. In Home Assistant, make an automation with a **Webhook** trigger. Give it an id, such as `dartcade-140`, and let it
   turn on or flash your lights.
2. In Dartcade, open **Settings → Webhooks** and choose **Home Assistant webhook**.
3. On **Trigger**, keep **A visit is finished**, **Only me** and **score >= 140**.
4. On **Request**, keep **Local**, pick your board, and set the address to
   `http://homeassistant.local:8123/api/webhook/dartcade-140` (or your Home Assistant's address).
5. **Send test**: the lights flash and Dartcade shows the answer, such as `Sent · 200`. **Save**.

To call a Home Assistant service instead, choose **Home Assistant service call**, make a long-lived access token in your
Home Assistant profile and put it after `Bearer ` in the `Authorization` header.

![The editor's Request tab with the preview and a test](/img/webhooks-request.webp)

## What a webhook sends

The body is a template. **Insert variable** puts a variable in, and the preview shows it filled in with a sample event.
In a JSON body, put text variables in quotes (`"{{player}}"`) and numbers without (`{{score}}`): Dartcade escapes them
so the JSON stays valid. `{{payload}}` is the whole event as JSON.

| Variable                                                              | Holds                                                                                        |
| --------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| `{{event}}`                                                           | The event, such as `visit.finished`                                                          |
| `{{player}}`, `{{seat}}`, `{{isYou}}`                                 | The player's name (`Seat N` for others unless names are on), seat (from 1), whether it's you |
| `{{score}}`, `{{darts}}`, `{{bust}}`                                  | The visit's score, its darts (`T20 T20 S20`), a bust                                         |
| `{{segment}}`, `{{number}}`, `{{multiplier}}`, `{{ring}}`, `{{dart}}` | The dart: `T20`, `20`, `3`, `treble`, which dart of the visit                                |
| `{{leg}}`, `{{match}}`, `{{winner}}`                                  | The leg, whether a checkout won the match, the winner                                        |
| `{{hole}}`, `{{strokes}}`, `{{par}}`, `{{toPar}}`, `{{result}}`       | A minigolf hole                                                                              |
| `{{mode}}`, `{{modeName}}`, `{{game}}`                                | The game mode's id and name, the game's id                                                   |
| `{{board}}`, `{{boardId}}`, `{{timestamp}}`                           | The board's name and id, when it happened                                                    |

A webhook only ever sends events of games you play in or that run on your board. Those events include the other
players of that game: their darts, scores and places. Their **names** go only if you turn on **Include other players'
names** on the webhook's Trigger tab (off by default); otherwise they are sent as `Seat 2`, `Seat 3` and so on, and only
your own name is sent. Turn it on only if the people you play with are happy for their names to go to that address. A
webhook never sends anyone's email or anything else from an account.

## Safety

- Header values (tokens) can't be read back once saved: the editor shows **Saved · type to replace**.
- **Sign requests** adds an `X-Dartcade-Signature: t=…,v1=…` header, the HMAC-SHA256 of `t.body` with a secret shown
  once, so your receiver can check the request came from Dartcade.
- The **Log** tab keeps the last 50 sends with their status and the start of the answer. Tokens and the secret parts of
  the address show as `•••`.

## Troubleshooting

- **Update your bridge to send local webhooks**: the board's bridge is older than adbridge level 6. Update it in
  **Settings → Boards**.
- **Bridge offline**: the board's bridge isn't connected. Nothing is kept for later.
- **Refused: … is a private or reserved address**: a remote webhook points at your own network. Make it local, or, on a
  self-hosted server, set `WEBHOOKS_ALLOW_PRIVATE=1`.
- **Refused: … is not on the local network**: a local webhook points at the internet. Make it remote.
- **Paused after 20 failures in a row**: the address kept failing. Fix it, then turn the webhook on again.
- **Rate limited**: more than 60 sends a minute. Add a **Cooldown** to an every-dart webhook.
