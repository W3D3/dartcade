---
title: Dartcade Vision
description: Score darts from cameras on the bridge's own machine, without Board Manager. Early access, on Linux and Windows.
sidebar_position: 4
---

# Dartcade Vision

Dartcade Vision scores your darts from cameras plugged into the bridge's machine. It doesn't need the Autodarts Board
Manager. The bridge runs the scoring itself with `dartcade-vision`, which ships next to the bridge.

:::info[Early access]

Dartcade Vision needs the flag `boards.vision.enabled` (on for admins by default). Without it, the Boards page shows no
Dart source, Calibration or Camera settings.

:::

:::warning[Linux and Windows, for now]

The app offers Dartcade Vision on Linux and Windows. It isn't offered on macOS yet.

:::

## What you need

- A Linux machine (amd64 or arm64) or a Windows PC next to the board. A Raspberry Pi works with a lower frame rate (see [Camera settings](#camera-settings)).
- One or more USB cameras pointed at the board, plugged into that machine.
- `ffmpeg`, to read the cameras. The Dartcade Vision install command installs it for you (on Linux with your system's
  package manager: apt, dnf, apk or pacman).

The bridge's Docker image has no camera support. Run the bridge on the machine itself.

## Install

1. Open **Settings → Boards** and select **Set up a board**.
2. Pick **Dartcade Vision** and your system, **Linux** or **Windows**.
3. Run the command on the machine. On Windows, run it in an Administrator PowerShell.
4. Name the new board when it appears.

What the command sets up:

| System  | How the bridge runs                                                                                                                                           | Calibration and log                                            |
| ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------- |
| Linux   | A systemd service with `--cameras`, which also installs `ffmpeg`. It reaches the cameras through the `video` group.                                           | `/var/lib/dartcade-bridge`; `journalctl -u dartcade-bridge -f` |
| Windows | In your login session, where Windows lets it open the cameras (`-Cameras`, which also installs `ffmpeg`). It starts when you log in and restarts if it stops. | `%APPDATA%\dartcade`, log `bridge.log` there                   |

### Switch an existing board

A bridge you already run on Board Manager can switch to its cameras:

1. Select the board in **Settings → Boards**.
2. Under **Dart source**, choose **Bridge cameras**.

The bridge checks that the cameras, `ffmpeg` and `dartcade-vision` are there. Then it restarts on the cameras and
reconnects within seconds. Switch back the same way.

If you installed the bridge before Vision existed, run the install command again once before you switch. On Windows, run
the Dartcade Vision install command first: a Windows service can't open cameras, so the bridge must run in your login
session.

![A board on its cameras, not calibrated yet](/img/vision-source.webp)

### What the switch does to Autodarts

Autodarts and Dartcade Vision both need the cameras, so only one of them can run at a time.

- **Linux, installed as a service.** Switching to Dartcade Vision stops Autodarts on the board's machine and keeps it
  from starting again, also after a reboot or an Autodarts update. Switching back starts Autodarts again. When the new
  source doesn't run, the bridge puts Autodarts back as it was and says why. The bridge never stops anything but the
  Autodarts service its install found.
- **Windows, macOS, or Linux without the service.** Quit Autodarts yourself before you switch to Dartcade Vision
  (`sudo systemctl stop autodarts` on Linux), and start it again yourself when you switch back. The confirmation says so.

If you installed the bridge before this existed, run the install command with `--service` again once.

## Calibrate

The cameras score nothing until you calibrate them.

1. On the board, select **Calibrate**. The Calibrate page opens over the whole window.
2. For each camera, tap the **single 20** in its picture. Hold to see a magnified view. The small board next to it shows
   which spot is the single 20.
3. A good fit moves on to the next camera by itself. A poor fit asks you to tap again.
4. On the check step, select **Fit board**, then **Done**.

Scoring pauses while you calibrate and starts again when you select **Done**. Calibrate again whenever a camera moved.

![Tapping the single 20 in a camera's picture](/img/vision-calibrate.webp)

![The check step after every camera is fitted](/img/vision-check.webp)

## Camera settings

The **Camera settings** card, under the Cameras card, sets:

- **Which cameras score, and their order.** Leave a webcam on the same machine out.
- **Frame rate.** 30 frames a second by default. On a Raspberry Pi, start with 15. Darts then score a little later, not
  worse.
- **Frame size.** `640x360`, `960x540`, `1280x720` or `1920x1080`. A camera scores only at the size it was calibrated at,
  so a new size means calibrating again.
- **Lock exposure and white balance.** Three seconds after a camera opens, the bridge locks what its automatics chose,
  so a change in the picture is a dart and not the camera adjusting. Linux only.

The bridge checks the new settings and restarts on them. If the cameras then don't open, it goes back to the settings
from before and the card says why.

![The camera settings card](/img/vision-camera-settings.webp)

## Camera health

The Cameras card shows a line per camera: how old its newest frame is, how far it lags, and how many of the last 20
darts it missed. When the board rests, at most every 10 minutes, the bridge also checks how far the board moved in each
camera's picture. When a camera moved more than 1.5 mm, the card asks you to calibrate again. The check never changes
your calibration by itself.

## Limits

- Corrections, moved darts and cleared visits aren't detected from the cameras. Correct a dart on the match screen.
- The camera stills are gray, as the cameras' frames are.

## Troubleshooting

:::warning[The bridge refuses to switch to cameras]

The bridge says what is missing: a camera, `ffmpeg` or `dartcade-vision`. Install `ffmpeg` by running the install
command with `--cameras` (`-Cameras` on Windows) again. On Linux, check the cameras are plugged in with `ls /dev/video*`.

:::

:::warning[Autodarts doesn't stop or start]

The switch names the cause. The helper's log has the details: `journalctl -u dartcade-bridge-bm`. When the install found
no Autodarts service, or more than one, run it again with `--board-manager-unit autodarts.service`, plus
`--board-manager-user <user>` when Autodarts is a user service (`systemctl --user list-unit-files 'autodarts*'` as that
user shows it). A user service needs its user's manager running: `sudo loginctl enable-linger <user>`. While the board
is on Dartcade Vision, starting Autodarts by hand does nothing: switch back in the app instead.

:::

:::warning[Settings won't save]

When the bridge's command line or a `DARTCADE_CAMERA…` variable sets a camera setting, it wins over the app, and the card
refuses changes. Remove the flag or the variable from the service and run the install command again.

:::

:::warning[Darts score late or not at all on a Raspberry Pi]

Lower the frame rate to 15 and use fewer cameras. Watch `top` for `ffmpeg` and `dartcade-vision` while you throw.

:::
