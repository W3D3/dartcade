---
title: Pair your board
description: Install the bridge next to your board, pair it with Dartcade, keep it updated, and fix common problems.
sidebar_position: 3
---

# Pair your board

The **bridge** is a small program that runs on the machine next to your board, often the board PC itself. It reads the
darts from your board and sends them to Dartcade. Once it is paired, darts score themselves.

## What you need

- A board that Dartcade can read:
  - an **Autodarts** board with its **Board Manager** running (the headless service or the Autodarts Desktop app), or
  - cameras plugged into the bridge's machine, scored by [Dartcade Vision](/vision) (early access).
- A machine for the bridge: Linux or macOS (amd64 or arm64), or Windows. It must reach the Board Manager on your network
  (port `3180`) and reach Dartcade over the internet.
- A Dartcade account.

The bridge connects **out** to Dartcade over a secure WebSocket (`wss://`, port 443). Nothing connects in to it, so you
open no ports on your router.

## Install with one command

This is the quick way. The command carries a one-time token, so the bridge pairs itself.

1. In Dartcade, open **Settings → Boards** and select **Set up a board**.
2. Pick the machine's system: **Linux**, **macOS** or **Windows**.
3. Copy the command and run it on the board's machine.
4. Wait. The new board appears in the dialog. Give it a name, and you're done.

The command looks like this (your token and server address are filled in for you):

```bash title="Linux or macOS"
curl -fsSL https://raw.githubusercontent.com/W3D3/dartcade/main/scripts/install-bridge.sh | DARTCADE_INSTALL_TOKEN=<token> sh -s -- --service --backend-url wss://play.dartca.de
```

```powershell title="Windows, in an Administrator PowerShell"
& ([scriptblock]::Create((irm https://raw.githubusercontent.com/W3D3/dartcade/main/scripts/install-bridge.ps1))) -InstallToken <token> -BackendUrl wss://play.dartca.de
```

The token is valid for 15 minutes and for one bridge. A copied command stops working once it was used or it expired: open
the dialog again for a new one.

:::tip[Board Manager on another machine?]

The command expects the Board Manager on the same machine. If it runs elsewhere, add `--board-url http://<board-ip>:3180`
(Linux, macOS) or `-BoardUrl http://<board-ip>:3180` (Windows).

:::

### What the install does

| System  | What it installs                                                                                                      | Logs                                        |
| ------- | --------------------------------------------------------------------------------------------------------------------- | ------------------------------------------- |
| Linux   | `dartcade-bridge` in `/usr/local/bin` and a systemd service that starts at boot and restarts if it stops              | `journalctl -u dartcade-bridge -f`          |
| macOS   | `dartcade-bridge` and a launchd service (it asks for your password)                                                   | `/var/log/dartcade-bridge.out.log`          |
| Windows | A Windows service `dartcade-bridge`; its config, pairing and log `bridge.log` are in `C:\ProgramData\dartcade-bridge` | `C:\ProgramData\dartcade-bridge\bridge.log` |

On every system the install also sets up the [big screen](/features/big-screen) helper for the user signed in to the
desktop.

On Linux, when the install finds Autodarts' systemd service, it also sets up a small helper so that
[switching the board to Dartcade Vision](/vision#what-the-switch-does-to-autodarts) stops Autodarts and switching back
starts it again. It looks for `autodarts.service` among the system's services first, then among the user services of
each user whose systemd user manager runs (a Raspberry Pi often runs Autodarts as the desktop user with lingering on).
A user service needs that user's manager running: when it isn't, the install asks you to turn lingering on with
`sudo loginctl enable-linger <user>`. Pass `--board-manager-unit <unit>` (and `--board-manager-user <user>` for a user
service) to name it yourself, or `--board-manager-unit none` to leave Autodarts alone.

## Pair by hand with a code

Use this when you start the bridge yourself, for example to try it out.

1. Download the bridge for your system from [GitHub Releases](https://github.com/W3D3/dartcade/releases) (the
   `bridge-v…` releases), or install it without a service:

   ```bash
   curl -fsSL https://raw.githubusercontent.com/W3D3/dartcade/main/scripts/install-bridge.sh | sh
   ```

2. Start it:

   ```bash
   dartcade-bridge --board-url http://<board-ip>:3180 --backend-url wss://play.dartca.de
   ```

   Without `--backend-url`, it connects to play.dartca.de.

3. It prints a pairing code, such as `7KQ4-M2XD`.
4. In Dartcade, open **Settings → Boards**, select **Pair a board**, enter the code and name the board.

The bridge saves its token. From then on it reconnects by itself. Run `dartcade-bridge --help` for every option.

![The pairing dialog, ready for a code](/img/pairing-code.webp)

## Bridge options

Every option is also a setting in the bridge's config file `bridge.toml` and an environment variable. A flag wins over
the variable, and the variable wins over the file.

| Flag              | Variable                 | What it does                                                                |
| ----------------- | ------------------------ | --------------------------------------------------------------------------- |
| `--board-url`     | `DARTCADE_BOARD_URL`     | The Board Manager's address. Default `http://localhost:3180` for a service. |
| `--backend-url`   | `DARTCADE_BACKEND_URL`   | The Dartcade server, as `wss://host`. Default play.dartca.de.               |
| `--token`         | `DARTCADE_TOKEN`         | The bridge's token. Skips pairing.                                          |
| `--install-token` | `DARTCADE_INSTALL_TOKEN` | The one-time token from the install command.                                |
| `--config-dir`    | `DARTCADE_CONFIG_DIR`    | The folder that holds `bridge.toml`.                                        |
| `--log-level`     | `DARTCADE_LOG_LEVEL`     | `debug`, `info`, `warn` or `error`.                                         |
| `--source`        | `DARTCADE_SOURCE`        | `board-manager` (default) or `cameras` for [Dartcade Vision](/vision).      |

The install script takes these options: `--service`, `--board-url`, `--backend-url`, `--token`, `--install-token`,
`--channel early`, `--cameras`, `--board-manager-unit` (Linux), `--uninstall` and `--purge` (the Windows script: `-BoardUrl`, `-BackendUrl`, `-InstallToken`,
`-Channel`, `-Cameras`, `-Uninstall`, `-Purge`). Run it again with new values to change a setting. Give all
options again: the service is replaced, and the pairing is kept.

## Your board in Dartcade

Open **Settings → Boards** to see your boards. Select one to manage it.

![The Boards page with a selected board](/img/boards.webp)

- **Status.** The dot and the line next to the board's name say whether the bridge is online, whether it reaches the
  Board Manager, and what the board is doing.
- **Make default board.** A new lobby seats you at your default board while it is online. Otherwise you sit at the
  board you played on last. Select **Default board** again to clear it. You can still pick another board in the lobby.
- **Start, Stop, Reset, Calibrate.** These run the Board Manager's own commands, through the bridge.
- **Camera view.** The board shows your board's real camera stills under the match screen.
- **Diagnostics.** Open this card to see the bridge's version, system and what it reads from the Board Manager. **Copy
  diagnostics** puts it on your clipboard for a bug report. The card's switch turns the bridge's error reports to the
  server on or off.

:::info[Early access]

With board sharing (flag `boards.sharing.enabled`), a friend's board shared with you shows next to your own, marked
with its owner. Select it to make it your default board or to leave it. Its Start, Stop, Reset and Calibrate work
while you play at it. The controls that stay the owner's are greyed out, and pointing at one says why.

:::

## Update the bridge

A bridge installed as a service updates itself. When the server offers a newer release, the board shows **Update
bridge**. Select it. The bridge downloads the release, checks its signature and its checksums, makes sure the new
version runs, and restarts on it.

![A board with an update available](/img/bridge-update.webp)

A bridge that you started by hand, the Docker image and development builds don't update themselves. Run the install
command again to update them.

### Release channels

:::info[Early access]

Release channels need the flag `bridge.channels.enabled` (on for admins by default). Without it, every board gets the
stable release.

:::

The **Bridge updates** card has a **Release channel** dropdown:

- **Stable**: the releases every board gets.
- **Early access**: new releases first, before they reach every board. They can have bugs.

The install scripts take `--channel early` (Linux, macOS) or `-Channel early` (Windows) to install the newest early access
release.

![The release channel dropdown](/img/bridge-channels.webp)

## Troubleshooting

:::warning[The board shows offline]

The bridge isn't connected to Dartcade.

1. Check that the service runs: `systemctl status dartcade-bridge` (Linux), or the **dartcade-bridge** service in
   Windows' Services.
2. Read its log (see the table above) for the error.
3. Check that the machine reaches the internet on port 443. A firewall or a proxy that blocks WebSockets stops the bridge.
4. Check that the machine's clock is right. The Diagnostics card warns when it is far off.

:::

:::warning[Board Manager not reachable]

The bridge is online but can't reach the Board Manager.

1. Open `http://<board-ip>:3180` in a browser on the bridge's machine. If it doesn't load, start the Board Manager.
2. Check the address the bridge uses. Run the install command again with the right `--board-url`.

:::

:::warning[The update fails with "permission denied"]

The bridge downloads the update into its state folder and runs it once to check it. On Linux, some systems don't allow
running files there. Check the folder:

```bash
findmnt -T /var/lib/dartcade-bridge
```

If the options list `noexec`, or SELinux or AppArmor blocks the file, allow it or update by running the install command
again. Retrying the update is safe: each try starts with a clean folder.

:::

:::warning[Camera view shows no picture]

Dartcade shows the stills that the Board Manager makes. Check that the cameras work in the Board Manager itself first.
For your own cameras, see [Dartcade Vision](/vision#troubleshooting).

:::

## Uninstall

```bash title="Linux or macOS"
curl -fsSL https://raw.githubusercontent.com/W3D3/dartcade/main/scripts/install-bridge.sh | sh -s -- --uninstall
```

```powershell title="Windows, in an Administrator PowerShell"
& ([scriptblock]::Create((irm https://raw.githubusercontent.com/W3D3/dartcade/main/scripts/install-bridge.ps1))) -Uninstall
```

This stops and removes the service and keeps the config and the pairing. On Linux it also removes the helper that stops and
starts Autodarts, and starts Autodarts again when the board was on Dartcade Vision. Add `--purge` (or `-Purge`) to delete those too.
The bridge can also do it itself: `dartcade-bridge uninstall [--purge]`. To remove the board from your account, unpair it
in **Settings → Boards**.

## Docker

A bridge image is published as `ghcr.io/w3d3/dartcade-bridge`. It reads a Board Manager only: it can't use your own
cameras, and it doesn't update itself.
