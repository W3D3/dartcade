---
title: Configuration
description: Every environment variable the Dartcade server reads, what it does, and its default.
sidebar_position: 2
---

# Configuration

The server reads its settings from environment variables. Put them in your `.env` (see [Self-hosting](/self-hosting)).
An empty value counts as unset.

## Required

| Variable                        | What it is                                                                                                       |
| ------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| `DATABASE_URL`                  | The Postgres connection string.                                                                                  |
| `BRIDGE_SECRET`                 | The shared secret bridges authenticate with. Any long random string.                                             |
| `BETTER_AUTH_SECRET`            | Signs and encrypts sessions and cookies. Any long random string.                                                 |
| `BETTER_AUTH_URL`               | The server's public address, such as `https://darts.example.com`. Keep it stable: passkeys are tied to its host. |
| `BETTER_AUTH_TRUSTED_ORIGINS`   | Comma-separated origins allowed to sign in. Your public address, plus any other you serve it on.                 |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` | First start only: creates the first admin. Remove them afterwards. See [First start](/self-hosting#first-start). |

## Network

| Variable         | Default | What it does                                                                                                                                                                                                                                                                                                      |
| ---------------- | ------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `PORT`           | `3000`  | The port the server listens on, for HTTP and WebSockets.                                                                                                                                                                                                                                                          |
| `TRUST_PROXY`    | unset   | Behind a reverse proxy: the number of proxies in front of Dartcade (`1` for one reverse proxy, `2` for e.g. a Cloudflare Tunnel plus an ingress), or their addresses. Rate limits then count each client, not the proxy. `true` is refused at startup: it would let any client pick the address it is counted as. |
| `PUBLIC_URL`     | unset   | The public address, so shared links get a preview image.                                                                                                                                                                                                                                                          |
| `RATE_LIMIT_MAX` | `1000`  | Requests per minute per address before the API answers 429.                                                                                                                                                                                                                                                       |

## Mail

Without mail, there is no verification, password reset or account deletion mail, and sign-up skips verification.

| Variable             | Default                                | What it does                                                                                 |
| -------------------- | -------------------------------------- | -------------------------------------------------------------------------------------------- |
| `SMTP_URL`           | unset                                  | Your SMTP server, such as `smtps://user:password@smtp.example.com:465`. Unset means no mail. |
| `MAIL_FROM`          | unset                                  | The sender, such as `Dartcade <noreply@example.com>`. Required with `SMTP_URL`.              |
| `EMAIL_VERIFICATION` | `required` with `SMTP_URL`, else `off` | `required` or `off`. `required` without `SMTP_URL` stops the server.                         |
| `FEEDBACK_EMAIL`     | `LEGAL_CONTACT_EMAIL`                  | Where in-app bug reports go. With neither, or without mail, the app hides **Report a bug**.  |

## Sign-in

| Variable                                     | What it does                                                                                                                                        |
| -------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| `DISCORD_CLIENT_ID`, `DISCORD_CLIENT_SECRET` | Turn on **Sign in with Discord**. Set both or neither. Add `<BETTER_AUTH_URL>/api/auth/callback/discord` as a redirect in your Discord application. |
| `DISPOSABLE_EMAIL_ALLOW`                     | Sign-up refuses disposable email domains. Comma-separated domains to let through anyway.                                                            |

## Legal texts

| Variable                                                      | What it does                                                                                                      |
| ------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| `LEGAL_DIR`                                                   | A folder with your own `terms.md`, `privacy.md` and `imprint.md`. A file it lacks falls back to the bundled text. |
| `LEGAL_OPERATOR_NAME`, `LEGAL_ADDRESS`, `LEGAL_CONTACT_EMAIL` | Fill the operator's name, address and contact email into the legal texts.                                         |
| `LEGAL_UPDATED`                                               | The date the legal texts last changed, such as `2026-10-17`.                                                      |

## Features and limits

| Variable                 | Default | What it does                                                                                                                                                                                                           |
| ------------------------ | ------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `FLAGS_ON`               | unset   | Comma-separated [feature flags](/self-hosting/feature-flags) turned on for everyone, such as `lights.enabled`.                                                                                                         |
| `FLAG_VALUES`            | unset   | Comma-separated `key=number` pairs for number flags, such as `matchmaking.visitSeconds=45`. An unknown key or a non-number stops the server.                                                                           |
| `VOICE_STORAGE_LIMIT_MB` | `50`    | Caller voice pack storage per player, in MB. `0` turns imports off.                                                                                                                                                    |
| `DART_SAMPLES_MAX_GB`    | `20`    | How much of the database dart detection training images may take, in GB. `0` keeps none.                                                                                                                               |
| `WEBHOOKS_ALLOW_PRIVATE` | unset   | `1` lets [webhooks](/features/webhooks) sent from the server reach private addresses (your own network). Off, the server sends them to public addresses only. Local webhooks, sent by a board's bridge, don't need it. |
| `DISCORD_INVITE_URL`     | unset   | Your community's Discord invite, an `https` URL. Shows a **Join our Discord** link in the nav and on Home.                                                                                                             |

## Support page

The **Support Dartcade** page shows a link per provider you set, each an `https` URL. With none set, the page is hidden.
Nothing in the app is behind a paywall.

| Variable                                                                                                                | What it does                                                                                                              |
| ----------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| `SUPPORT_KOFI_URL`, `SUPPORT_PAYPAL_URL`, `SUPPORT_PATREON_URL`, `SUPPORT_GITHUB_SPONSORS_URL`, `SUPPORT_LIBERAPAY_URL` | Your page on each platform.                                                                                               |
| `KOFI_WEBHOOK_TOKEN`                                                                                                    | The verification token of your Ko-fi webhook. Turns on `POST /api/webhooks/kofi`, which gives donors the Supporter badge. |

## Country at sign-up

Optional. Fills a new account's country once, at sign-up. No address is stored and no network call is made.

| Variable           | What it does                                                                                                                                           |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `COUNTRY_HEADER`   | The country header your proxy sets. Default `cf-ipcountry`. `auto` also tries `x-vercel-ip-country`, `x-country-code` and `cloudfront-viewer-country`. |
| `GEO_TRUST_HEADER` | `1` reads the header without `TRUST_PROXY`.                                                                                                            |
| `GEOIP_DB_PATH`    | A local country `.mmdb` file (GeoLite2 or DB-IP) inside the container, looked up from the client address.                                              |

## Logs and monitoring

| Variable                                                                | Default | What it does                                                                                                                             |
| ----------------------------------------------------------------------- | ------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| `LOG_LEVEL`                                                             | `info`  | `fatal`, `error`, `warn`, `info`, `debug` or `trace`.                                                                                    |
| `LOG_FORMAT`                                                            | `json`  | `json` (one line per entry) or `pretty`.                                                                                                 |
| `DB_SLOW_QUERY_MS`                                                      | `500`   | A query slower than this logs a warning with its statement, never its values. `0` turns it off.                                          |
| `OTEL_EXPORTER_OTLP_ENDPOINT` and the other standard `OTEL_*` variables | unset   | Export traces, metrics and logs over OpenTelemetry. Off unless an endpoint is set. Ids, addresses and emails are scrubbed before export. |
| `RUM_SCRIPT_URL`                                                        | unset   | An `https` URL of a real-user-monitoring script, loaded first on every page. It collects visitors' data: update your privacy text first. |
| `RUM_CONSENT_REQUIRED`                                                  | unset   | `true`: load that script only after a visitor accepts a consent banner.                                                                  |

## Version

`APP_VERSION`, `APP_COMMIT` and `APP_BUILD_TIME` are set by the image. Settings shows the version to everyone, and
**Admin → System** shows the build, runtime, database and live connections.
