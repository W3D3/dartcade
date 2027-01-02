# Development setup

## Prerequisites

- **Docker** — runs the full dev stack
- **Node 22 LTS** (`nvm install 22`) — for running backend tests locally
- **Go 1.24+** — for working on the bridge outside Docker

[mise](https://mise.jdx.dev) pins the tool versions (Node 22, Go 1.23) and has the common tasks:

```bash
mise run dev          # full dev stack with hot reload (same as scripts/dev.sh)
mise run test         # backend, frontend and bridge tests
mise run gen:api      # regenerate HTTP/WS types and clients from schema/
mise run gen:types    # regenerate the adbridge/v1 TS types
```

Run npm through mise's pinned Node 22 (`mise exec -- npm …`), not a newer system Node — npm 11 rewrites `package-lock.json` in a way `npm ci` on npm 10/Node 22 (and CI) rejects.

## Repository layout

```
backend/              Node/TS Fastify server + Svelte SPA
  src/                server source
  frontend/           Svelte 5 frontend (Vite dev server or built dist/)
  Dockerfile          multi-stage production image
  docker-compose.yaml production compose (backend + postgres)
bridge/               Go binary that talks to Board Manager
  Dockerfile          bridge image (used by dev compose)
schema/               HTTP (api-v1.yaml) and game WebSocket (game-ws-v1.json) contracts,
                      adbridge/v1 JSON Schema, shared defs + generated TS/Go types
docker-compose.dev.yaml  dev compose (postgres + backend + frontend + bridge)
.env.example          env var template
```

## Running the full dev stack

```bash
cp .env.example .env
# Edit .env — set DARTCADE_BOARD_URL to your board's local IP
scripts/dev.sh
```

`scripts/dev.sh` wraps `docker compose -f docker-compose.dev.yaml up --build` (extra args are passed through). It also:

- creates `backend/node_modules` and `backend/frontend/node_modules` up front — otherwise Docker creates these volume mount points as root and host-side `npm install` fails with `EACCES`
- stamps the bridge with the current commit, so the Boards page shows e.g. `dev+b503493-dirty` instead of a bare `dev`

Tagged releases report the tag (e.g. `v0.4.2`) instead.

| Service  | URL                   | Notes                         |
| -------- | --------------------- | ----------------------------- |
| frontend | http://localhost:5173 | Vite hot-reload               |
| backend  | http://localhost:3000 | tsx watch hot-reload          |
| postgres | localhost:5432        | user/pass: dartgames/dev      |
| bridge   | —                     | connects to your board on LAN |

Once the bridge connects, open http://localhost:5173, pick your board in the dropdown, add players, and start a game.

**No board?** Start a game without one and enter the darts by tapping the board or using the keypad.

**Dev logins.** In development the backend seeds an `Admin` account (with a `Dev Board` and
better-auth's `admin` role, which admin pages and admin-only flags check) and four
players: Luke, Phil, Michael and Gerwyn (`<name>@dartcade.local`). The sign-in page has a button
for each, and the account menu (the avatar on phones, the side nav on desktop) switches between them
in one tap. To try a game with two people on one machine, sign in as one of them in a private
window. Invite `@Luke` to your lobby, switch to the other window and accept the invite, then
start the game — Luke throws his own turns from the other window. The buttons sign in through
`POST /api/dev/sign-in`, which exists only where `NODE_ENV=development` (404 elsewhere), so no
password ships in the SPA. The passwords (for the plain form) are in `backend/src/auth/devAccounts.ts`.
Every startup puts the dev accounts back as seeded (password, verified email, no ban, the admin an
admin).

**PR previews.** Every PR is deployed by Sprout (`backend/.sprout.yaml`) to
`https://dartcade-<pr>.wedenig.dev`, a production build with `NODE_ENV=development` and
`PREVIEW_PR`/`PREVIEW_PR_URL` set, its own database and the dev accounts. These URLs are public. A
preview (`onPreview()` in `backend/src/preview.ts`, `GET /api/preview` and the SPA's `preview` store)
therefore:

- shows Preview of PR #N with Continue as Admin and the players above the sign-in form
  (`lib/components/PreviewSignIn.svelte`); `?as=<name>` (`#/login?as=admin`, or `/?as=luke#/stats`)
  signs in at once and goes on to the page asked for;
- refuses with 403 `Not available on preview deployments` whatever could lock the dev accounts
  (`previewGate` and `lockedOnPreview` in `backend/src/auth/devAccounts.ts`): their password, email,
  role and ban, deleting any account, and password reset; Settings hides Delete account;
- never sends mail, even with `SMTP_URL` set (`resolveMailConfig` in `backend/src/mail/config.ts`).

A preview whose dev admin was locked out anyway heals on its next restart or deploy.

**Minigolf's official courses** are seeded into the DB at startup (`seedOfficialCourses`,
`backend/src/db/minigolfCourses.ts`) from the code course in `backend/src/shared/minigolf/courses/`;
the course editor (`#/admin/minigolf/courses`) edits and publishes them from there. Tests and the
bench (`#/admin/minigolf`) still play the code course directly, unseeded.

## Environment variables

`.env` (copied from `.env.example`):

| Variable                 | Required | Description                                                                                                                                  |
| ------------------------ | -------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| `DARTCADE_BOARD_URL`     | Yes      | Board Manager URL, e.g. `http://192.168.1.x:3180`                                                                                            |
| `BRIDGE_SECRET`          | No       | Shared secret for bridge auth (default: `devsecret`)                                                                                         |
| `VOICE_STORAGE_LIMIT_MB` | No       | Caller voice packs each user may store, in MB (default `50`; `0` turns imports off)                                                          |
| `DART_SAMPLES_MAX_GB`    | No       | How much the dart detection training stills may take in the database, in GB (default `20`; `0` turns collection off); `#/admin/dart-samples` |

Voice clips are stored once per file and shared between users' packs. Deleting a pack removes
the files no pack uses any more; deleting a user (there's no such path in the app yet) cascades
away their packs but leaves their unshared files until `sweepOrphanClips` (`backend/src/db/voices.ts`)
runs without a hash list.

Backend-only (set automatically by the dev compose, documented here for manual runs):

| Variable                                                                                                                | Description                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| ----------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `DATABASE_URL`                                                                                                          | Postgres connection string                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `PORT`                                                                                                                  | HTTP/WS listen port (default `3000`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `TEST_DATABASE_URL`                                                                                                     | Override DB URL for `npm test`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD`                                                                                         | A fresh deployment's first admin: while no user has `role = 'admin'`, startup creates this account and logs that it did, without the password (`backend/src/auth/bootstrap.ts`). An existing account with that email is promoted only if `ADMIN_PASSWORD` signs into it. Once any admin exists they do nothing; see `docs/SELFHOSTING.md`'s "First start" (remove them after the first sign-in)                                                                                                                                                                                                                                                                                                                                                             |
| `RATE_LIMIT_MAX`                                                                                                        | Requests per minute per IP before the API answers 429 (default `1000`); the dev and e2e stacks raise it, since every browser reaches them through one address                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `LOG_LEVEL`                                                                                                             | `fatal`, `error`, `warn`, `info` (default), `debug` or `trace`; `debug` adds health checks, the SPA's files and socket closes. Silent in tests. See [Logging](#logging)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `LOG_FORMAT`                                                                                                            | `json` (one line per entry, the default) or `pretty` (the default when `NODE_ENV=development`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `DB_SLOW_QUERY_MS`                                                                                                      | A query slower than this many ms logs a `slow query` warning with its statement, never its values (default `500`, `0` off)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `TRUST_PROXY`                                                                                                           | Behind a reverse proxy: `true`, the number of proxies, or their addresses, so rate limits count each client's address (from `X-Forwarded-For`) instead of the proxy's. Unset when the backend is reached directly                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `PUBLIC_URL`                                                                                                            | The address the app is reached at (e.g. `https://darts.example.com`), so link previews on Twitter, Telegram and the like get an absolute image URL. Unset: the URL stays relative and most previews show no image                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `RUM_SCRIPT_URL`                                                                                                        | A real-user-monitoring script (e.g. Dynatrace's `…_complete.js`), an `https` URL; anything else is ignored with a warning. Set: every HTML page gets `<script src="…" crossorigin="anonymous">` first in `<head>`. Unset: nothing is added. It collects visitors' session data, so update your privacy policy                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `RUM_CONSENT_REQUIRED`                                                                                                  | `true` or `1`: with `RUM_SCRIPT_URL`, no script tag; the page gets `<meta name="dartcade-rum" content="…">` instead and the SPA (`lib/consent.ts`, `ConsentBanner.svelte`) loads the script only after the visitor accepts in the banner (choice in localStorage `dartcade.consent`, bump `CONSENT_VERSION` to ask again; signed in, it is also the account preference `rumConsent` `{choice, at, version}`, reconciled by `syncAccountConsent`, newest `at` wins, and the banner waits up to 2 s for it). Cookie settings (`ConsentLink.svelte`) reopens it; withdrawing calls `dtrum.disable()`, removes the `dt*`/`rx*` cookies and storage and reloads. The big screen never asks and follows the stored choice. Unset: the script loads without asking |
| `FLAGS_ON`                                                                                                              | Comma-separated feature flags turned on for everyone (e.g. `lights.enabled`); otherwise each flag's own rule decides (`backend/src/flags/definitions.ts`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `FLAG_VALUES`                                                                                                           | Comma-separated `key=number` pairs for number flags, e.g. `matchmaking.visitSeconds=45,matchmaking.reserveSeconds=120` (the ranked time limit; defaults 60 and 180). An unknown key or a value that isn't a number stops the backend from starting                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `APP_VERSION`, `APP_COMMIT`, `APP_BUILD_TIME`                                                                           | The build stamp: the release tag, git commit and build time. The image build sets them from its `VERSION`, `COMMIT` and `BUILD_TIME` args (`.github/workflows/release.yml`, `image.yml`); unset (`dev`) in development. Shown in Settings and on `#/admin/system`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `SMTP_URL`                                                                                                              | e.g. `smtps://resend:<key>@smtp.resend.com:465`. Unset means no mail                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `MAIL_FROM`                                                                                                             | e.g. `Dartcade <noreply@example.org>`. Required with `SMTP_URL`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `FEEDBACK_EMAIL`                                                                                                        | Where in-app bug reports and feedback are mailed (with the user's account, page, browser and an optional screenshot). Unset: `LEGAL_CONTACT_EMAIL`; with neither, or without `SMTP_URL`, the app hides reporting                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `KOFI_WEBHOOK_TOKEN`                                                                                                    | The verification token from Ko-fi's webhook settings. Turns on `POST /api/webhooks/kofi`, which gives donors the Supporter badge; unset, it answers 404. See [Ko-fi webhook setup](#ko-fi-webhook-setup)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `COUNTRY_HEADER`, `GEO_TRUST_HEADER`, `GEOIP_DB_PATH`                                                                   | Pre-fill a new account's country once, at sign-up (`backend/src/geo/`). `COUNTRY_HEADER`: the country header a trusted proxy sets (default `cf-ipcountry`; `auto` tries `cf-ipcountry`, `x-vercel-ip-country`, `x-country-code`, `cloudfront-viewer-country`), read only when `TRUST_PROXY` is set or `GEO_TRUST_HEADER=1`. `GEOIP_DB_PATH`: a local GeoLite2/DB-IP country `.mmdb`, looked up from the client address when no header gave one. No network calls, no address stored; all unset: no country is set. Existing accounts are not backfilled                                                                                                                                                                                                     |
| `DISCORD_INVITE_URL`                                                                                                    | The community's Discord invite, an `https` URL (anything else is ignored). Set: a Join our Discord link in the nav and a tile on Home. Unset: neither. Not the Discord sign-in's `DISCORD_CLIENT_ID`/`DISCORD_CLIENT_SECRET`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `SUPPORT_KOFI_URL`, `SUPPORT_PAYPAL_URL`, `SUPPORT_PATREON_URL`, `SUPPORT_GITHUB_SPONSORS_URL`, `SUPPORT_LIBERAPAY_URL` | The Support Dartcade page (`#/support`): a few optional ways to chip in for hosting; nothing is behind a paywall and nothing changes in the app. Each is an `https` link to your page there; a provider shows when its variable is set (anything else is ignored) and with none set the page and its nav and account-menu links are hidden. The list is `SUPPORT_PROVIDERS` in `backend/src/support/providers.ts`: adding a provider is one line there. Changing them needs a restart, not a release. If you override the legal texts (`LEGAL_DIR`), mirror the donation-provider sentences of the bundled Privacy Policy and Terms                                                                                                                         |
| `EMAIL_VERIFICATION`                                                                                                    | `required` or `off`. Defaults to `required` when `SMTP_URL` is set and `off` otherwise. `required` without `SMTP_URL` stops startup with an error                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `DISCORD_CLIENT_ID`, `DISCORD_CLIENT_SECRET`                                                                            | Turn on Sign in with Discord: your Discord application's OAuth2 client ID and secret (see "Sign in with Discord" below). Unset: no Discord button. Only one of the two set stops startup with an error                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `LEGAL_DIR`                                                                                                             | A folder with `terms.md`, `privacy.md` and `imprint.md` overriding the bundled defaults; each file it lacks falls back to the bundled default                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `LEGAL_OPERATOR_NAME`, `LEGAL_ADDRESS`, `LEGAL_CONTACT_EMAIL`                                                           | Fill `{{operator.name}}`, `{{address}}`, `{{contact.email}}` in the legal texts                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `LEGAL_UPDATED`                                                                                                         | The date the legal texts last changed, e.g. `2026-10-17`; fills `{{updated}}` and is returned as each text's `updated`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |

Dev mail lands in Mailpit at http://localhost:8025.

Files under `/assets/` (the public build) are served with `Access-Control-Allow-Origin: *`, so tools on another origin, such as a session-replay player, can load them. No other path gets it.

### Mail in production

Any SMTP relay works; [Resend](https://resend.com) is a simple example:

```
SMTP_URL=smtps://resend:<api-key>@smtp.resend.com:465
MAIL_FROM=Dartcade <noreply@your-domain.org>
```

Resend requires `MAIL_FROM`'s domain to be verified (SPF/DKIM records) before it will relay for
it. Its free tier caps outgoing mail per day and per month — enough for verification and
password-reset mail on a small instance, not for high-volume sending.

`BETTER_AUTH_URL` must be the public https URL once mail is on: verification, reset and delete
links are built from it, and a `localhost` or `http://` link mailed to a user is useless outside
your machine.

Passkeys (`auth.passkeys.enabled`, on for everyone by default) tie to the host of
`BETTER_AUTH_URL` (the WebAuthn relying party id) and accept ceremonies from its origin plus
`BETTER_AUTH_TRUSTED_ORIGINS`, so no further setting is needed: `http://localhost:3000` with the Vite
origin `http://localhost:5173` works in dev, `https://{hostname}` on a PR preview. WebAuthn needs https
or `localhost`. Moving a deployment to another host makes its passkeys unusable (players sign in with
their password and add new ones).

Turning `SMTP_URL` on later turns email verification on by default too (see `EMAIL_VERIFICATION`
above). Accounts created while it was off aren't retroactively verified: each has to verify at
their next sign-in, which mails them a fresh link, unless you set `EMAIL_VERIFICATION=off` to
keep verification off regardless of `SMTP_URL`.

An operator in Austria must fill the `LEGAL_*` values (`LEGAL_OPERATOR_NAME`, `LEGAL_ADDRESS`,
`LEGAL_CONTACT_EMAIL`), or the Imprint page shows its `{{…}}` placeholders publicly instead of
real text.

### Sign in with Discord

With `DISCORD_CLIENT_ID` and `DISCORD_CLIENT_SECRET` set, the sign-in and register pages show
**Continue with Discord** (`GET /api/auth-info` reports `discord: true`). Without them nothing
changes. To set it up:

1. In the [Discord Developer Portal](https://discord.com/developers/applications), click **New
   Application** and name it (players see this name on Discord's consent screen).
2. Under **OAuth2**, copy the **Client ID** into `DISCORD_CLIENT_ID`, and **Reset Secret** to get
   the value for `DISCORD_CLIENT_SECRET`. Keep the secret in your secret store, never in git.
3. Under **OAuth2 → Redirects**, add `<BETTER_AUTH_URL>/api/auth/callback/discord` for every
   address the app runs at. Discord wants each one exactly, with no wildcards:
   - production: `https://dartcade.example.com/api/auth/callback/discord`
   - local dev (the dev compose's `BETTER_AUTH_URL`): `http://localhost:3000/api/auth/callback/discord`
   - a PR preview: `https://dartcade-<pr>.wedenig.dev/api/auth/callback/discord`, one per PR.
     `backend/.sprout.yaml` sets no Discord credentials, so previews have no Discord button unless
     you add both and that PR's redirect.
4. Nothing else in the portal: the app asks for the `identify` and `email` scopes itself, and
   needs no bot.

For local dev, put the two values in `.env` (`.env.example` lists them); `docker-compose.dev.yaml`
passes them through.

How accounts work with it:

- **New accounts** accept the Terms and Privacy Policy by continuing (the line under the button
  says so); `terms_accepted_at` is recorded when the account is made. The name comes from the
  Discord display name (else the username), cut to the name rules and numbered when taken
  (`Annie Darts` becomes `Annie.Darts`, then `Annie.Darts2`). Players can rename in Settings.
- **No email on Discord** (phone-only accounts): the account gets the stand-in address
  `<discord-id>@discord.invalid`. The mailer never sends to a `.invalid` address, so these
  accounts get no mail and can only sign in through Discord; nobody can sign up with such an
  address.
- **An existing account with the same email** is linked to the Discord sign-in only when Discord
  says the email is verified and the existing account's email is verified too. Otherwise the
  sign-in fails with "This email already has a Dartcade account", so an unverified Discord email
  never gets into someone's password account. A Discord account whose email is real can still use
  Forgot password to add a password.
- **Deleting an account without a password** can't confirm with a password or a mailed link.
  Settings sends the player through Discord again; within five minutes of that sign-in the
  account deletes at once through `DELETE /api/me` (`backend/src/auth/deleteGate.ts`), with the
  same cleanup as any other deletion. Accounts with a password delete as before.

### Ko-fi webhook setup

Donations on Ko-fi give the donor the Supporter badge (behind `support.badge.enabled`). Ko-fi tells the
server about each payment through a webhook:

1. On ko-fi.com open the webhook settings (`https://ko-fi.com/manage/webhooks`) and set the webhook URL
   to `https://<your server>/api/webhooks/kofi`.
2. Copy the **Verification Token** shown there into the server's `KOFI_WEBHOOK_TOKEN` and restart it.
   Without the variable the route answers 404.
3. Send Ko-fi's test donation from that page. Unless its email is a verified account's, it shows on
   `#/admin/donations` (masked); leave it, it is deleted after a year.

Every Ko-fi type counts (Donation, Subscription, Shop Order, Commission), once per
`kofi_transaction_id`. A payment whose email is a verified account's gives that account the badge at
once. Any other waits a year on `#/admin/donations`: its donor claims it from Settings → Profile (a
one-time link is mailed to the address, so mail must be set up), or an admin gives it to an account.
Ko-fi sends nothing for a refund: take the badge back on `#/admin/users`. Code in `backend/src/supporters/`
(one `DonationProvider` per platform), `backend/src/db/supporters.ts` and `backend/src/api/supporters.ts`.

To try it locally (form-encoded, as Ko-fi sends it):

```bash
curl -i http://localhost:3000/api/webhooks/kofi \
  --data-urlencode 'data={"verification_token":"'"$KOFI_WEBHOOK_TOKEN"'","message_id":"m-1","kofi_transaction_id":"t-1","type":"Donation","email":"you@example.com","amount":"3.00","currency":"EUR"}'
```

`204` is a recorded (or already recorded) payment, `401` a wrong token, `400` a body that isn't Ko-fi's shape.

## Logging

The backend logs with pino: one logger (`backend/src/log.ts`), shared by Fastify, the services and the
gateways. Production writes one JSON line per entry to stdout; `NODE_ENV=development` prints them
readable. `LOG_LEVEL` and `LOG_FORMAT` override both (see the variables above).

```text
{"level":"info","time":"2026-12-03T00:12:09.101Z","reqId":"6f1c…","userId":"01J…","method":"GET","route":"/api/games/:id","status":200,"ms":12,"bytes":1834,"ip":"10.0.0.7","msg":"GET /api/games/:id 200 12ms"}
```

- **Requests.** One line when a request is answered (`telemetry/fastify.ts`): method, route template
  (never the path with its ids, nor the query; an unmatched path is logged with e-mails removed), status,
  `ms`, `bytes`, the client `ip`, and `userId` once the request is signed in (`auth/middleware.ts` makes
  the request's logger a child carrying it, so every later line of that request has it too). The level
  follows the answer: 5xx `error`; 400, 403, 413, 415 and 429 `warn`; other 4xx and 2xx `info`;
  health checks, `/api/version`, the SPA's files and anything outside `/api`, `/ws` and `/bridge` `debug`.
  Each request has its own id (`reqId`), sent back as the `x-request-id` header; a client's own id is not trusted.
- **Events.** Startup (`backend starting` with version and what is configured, each `migration applied`),
  `bridge connected` (versions, Board Manager up) and `bridge disconnected` (close code, `connectedMs`),
  `bridge refused`, `game started` / `game finished` / `game aborted` (`sessionId`, `mode`, `players`, `forfeit`),
  `visit committed` (`visit`, `seat`, `darts`, `source`), `board event dropped` (a dart or takeout the game
  did not take, with its `reason` and `bridgeEventId`; `: no game on the board` when no game holds the board),
  `ranked match found` / `declined` / `expired` / `started`, `signed in` / `signed up` (with `via`, the
  auth path) / `account deleted`, `impersonation started`, admin and moderator actions, `flag override`,
  `mail sent` (subject only, never the address), `slow query`, `idle lobbies closed`, and crashes
  (`uncaught exception` at `fatal`, then the process exits).
- **Fields.** Flat and named the same everywhere: `userId`, `boardId`, `sessionId` (a game), `lobbyId`,
  `matchId`, `mode`, `ms`; an error is `err` and is logged with its stack. Services take a `Warn`
  (`warn(message, fields)`) for failures they recover from; each one also counts in `dartcade.errors`.
  Nothing per dart or per bridge message is logged at `info`.
- **Redaction.** Fields named `password`, `token`, `email`, `authorization` or `cookie` are `[redacted]`
  at the top level, one level down and in `headers`. Don't put names, e-mail addresses or tokens in a
  message: log the id.
- **With telemetry on**, each line inside a request or span also carries `trace_id` and `span_id`, and
  the lines are exported as OTel log records (see below).

## Telemetry (OpenTelemetry)

The backend can export traces, metrics and logs over OTLP/HTTP to any OpenTelemetry backend,
for example [bluebox.ai](https://bluebox.ai). It is operator infrastructure telemetry, not user
analytics: spans and metrics carry no user, account, board, lobby or game ids, and nothing leaves the process
with e-mails, names, IP addresses, tokens, bodies or query strings (see Privacy below). Log records keep the
opaque ids their lines name (`userId`, `boardId`, `sessionId`, …), so a problem can be followed in the backend. Off by default: with no OTLP endpoint
set, `instrument.ts` imports nothing else, so there is no SDK, no timer and no network.

### Turning it on

Set an endpoint; everything else is optional. These are the standard variables, so any OTLP backend works.

| Variable                                                        | Meaning                                                                                                        |
| --------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| `OTEL_EXPORTER_OTLP_ENDPOINT`                                   | Base URL of the collector (the exporters add `/v1/traces`, `/v1/metrics`, `/v1/logs`). Unset: telemetry is off |
| `OTEL_EXPORTER_OTLP_TRACES_ENDPOINT`, `…_METRICS_…`, `…_LOGS_…` | Per-signal URLs, used as given; any one of them turns telemetry on                                             |
| `OTEL_EXPORTER_OTLP_HEADERS`                                    | `key=value,key2=value2`, e.g. the ingest token. Never logged                                                   |
| `OTEL_EXPORTER_OTLP_PROTOCOL`, `OTEL_EXPORTER_OTLP_TIMEOUT`     | `http/protobuf` (default) or `http/json`; gRPC is not bundled. Timeout in ms                                   |
| `OTEL_SERVICE_NAME`                                             | Default `dartcade-backend`                                                                                     |
| `OTEL_RESOURCE_ATTRIBUTES`                                      | Extra resource attributes; they win over the defaults below                                                    |
| `OTEL_TRACES_SAMPLER`, `OTEL_TRACES_SAMPLER_ARG`                | Default `parentbased_traceidratio` with `DARTCADE_OTEL_SAMPLE_RATIO`                                           |
| `DARTCADE_OTEL_SAMPLE_RATIO`                                    | Share of traces kept, default `0.1`; `1.0` keeps all                                                           |
| `DEPLOYMENT_ENV`                                                | `deployment.environment`, default `NODE_ENV`                                                                   |
| `OTEL_SDK_DISABLED=true`                                        | Forces it off even with an endpoint                                                                            |
| `OTEL_LOG_LEVEL`                                                | SDK diagnostics (`debug` shows every export); silent by default                                                |
| `OTEL_METRIC_EXPORT_INTERVAL`, `OTEL_BSP_*`, `OTEL_BLRP_*`      | Export intervals and batching, as the SDK reads them                                                           |

Resource attributes: `service.name`, `service.namespace=dartcade`, `service.version` (`APP_VERSION`),
`deployment.environment`, `vcs.repository.ref.revision` (`APP_COMMIT`), plus the host and process the SDK detects.
The startup log says `telemetry: on, exporting to <host>` (host only) or nothing at all when it is off.
The sampler only decides traces: metrics and logs are always exported, and a log inside a sampled-out request keeps its trace id.

**bluebox.ai.** Its public docs (docs.bluebox.ai, read 2026-12-01) say the Setup page (Settings > Setup >
Instrument your services) shows the endpoint and an ingest token, that `bluebox otlp-endpoint` prints the
endpoint, that it is set as `OTEL_EXPORTER_OTLP_ENDPOINT`, and that the token is one line,
`OTEL_EXPORTER_OTLP_HEADERS="Authorization=…"` with a scheme, needing the logs, metrics and traces ingest scopes.
They do not state the URL shape, whether it takes OTLP/HTTP protobuf, JSON or gRPC, the scheme, required
resource attributes or limits. Not verified against a live bluebox.ai account: copy both lines from its Setup
page into `.env`, and if it wants JSON set `OTEL_EXPORTER_OTLP_PROTOCOL=http/json`.

### How it is loaded

`backend/src/telemetry/instrument.ts` runs before the app: `npm start` and the image use
`node --import ./dist/telemetry/instrument.js dist/index.js`, `npm run dev` uses `tsx watch --import ./src/telemetry/instrument.ts`.
It registers the ESM hook, starts the SDK (`sdk.ts`) and, on SIGTERM or SIGINT, flushes before the process ends.
Domain code only uses `@opentelemetry/api` (`telemetry/trace.ts`, `metrics.ts`), which does nothing without the SDK.
Run the backend some other way and telemetry stays off.
`@opentelemetry/*` packages are pinned and move together (Renovate): the SDK packages share one release line
(`sdk-node` 0.301, `sdk-trace`/`sdk-logs`/`sdk-metrics` 3.1, `api` 1.10), keep them in step when bumping.
An unreachable collector never fails a request: batches are dropped after the exporter's timeout and one warning is logged per outage.

### What is exported

Spans (http requests, Fastify route templates only): `GET /api/games/:id`; `ws /ws/me` (one per socket, lifetime);
`bridge.event` (each event a bridge sends that is stored, attribute `message.kind`; pings and telemetry frames have none);
`mail.send`; `game.finish` (`game.mode`, `game.players`, `game.outcome`,
around the end-of-game consumers); `lobby.start`; `matchmaking.pair`; `xp.award_game`; `achievements.count_game`; `coach.build_legs`;
`job <name>` for every periodic job (online sample, sweeps, idle lobby sweep, ranked settle); and pg queries (statement with `$1` placeholders, never values).
Not traced: `/health`, `/api/version`, `/api/docs`, the SPA's static files, DB queries outside a request or job.
An exception is recorded on its span and a 5xx sets the error status.

Metrics (`telemetry/metrics.ts`, low cardinality: only game modes, socket kinds, outcomes and sources):
`dartcade.users.online`, `dartcade.games.active{game.mode}`, `dartcade.games.started{game.mode}`,
`dartcade.games.finished{game.mode,outcome}`, `dartcade.ws.connections{socket.kind}`, `dartcade.bridge.connections`,
`dartcade.matchmaking.queue`, `dartcade.xp.granted{source}`, `dartcade.errors{kind}` (`http_5xx`, `warning`),
`dartcade.bridge.events{outcome}` (`stored`, `duplicate`, `telemetry`), `dartcade.bridge.event.lag` (seconds from the
Board Manager seeing an event to it being stored), `dartcade.bridge.bm_request.duration{bm.op,outcome}` (Board Manager
calls relayed through a bridge: `ok`, `error`, `timeout`, `offline`), `dartcade.matchmaking.wait{game.mode}` (seconds a
side searched); the http server duration (`http.server.request.duration` with `http.route`, the template) and active requests, the pg pool (`db.client.connection.*`) and Node runtime metrics (event loop, heap, GC) come from the instrumentations.

Logs: every pino line at or above `LOG_LEVEL` (level mapped to severity, `err` as the exception) with `trace_id` and `span_id` when written inside a span.
Dynatrace and other backends that want delta temporality: set `OTEL_EXPORTER_OTLP_METRICS_TEMPORALITY_PREFERENCE=delta`.

### Bridges

Bridges run on players' machines, so they get no collector endpoint or credentials. Once a minute, while connected, a
bridge sends `bridge.telemetry` (`schema/adbridge-v1.json`, `bridge/internal/telemetry`) over its existing socket. It
holds what the bridge counted since its last delivered batch and its warnings and errors, scrubbed on the bridge of
addresses, URLs, tokens, MACs and user folders, at most 50 per batch, 300 characters each. The backend
(`bridge-gw/telemetry.ts`) re-emits each batch as its own:

- metrics `dartcade.bridge.bm.links{bm.link}`, `dartcade.bridge.frames{bm.path}`, `dartcade.bridge.darts`,
  `dartcade.bridge.frames.refused`, `dartcade.bridge.takeout.duration`, `dartcade.bridge.backlog`,
  `dartcade.bridge.ack.lag`, `dartcade.bridge.logs{log.level}`, and from `bridge.diagnostics`
  `dartcade.bridge.clock.skew`, all with `bridge.version`, `bm.flavour` and `os` (no board id);
- pino lines `bridge: <message>` at the bridge's level, with `source: 'bridge'`, `boardId`, the versions,
  flavour and OS. At most 20 per batch, the rest counted as `dropped`.

So they reach stdout and, when an endpoint is set, the OTLP export, like the server's own. The bridge keeps
at most 100 warnings and its counters in memory while the backend is unreachable, and never sends on the
throw path. The backend drops batches over 64 KB or closer than 20 s apart. It keeps nothing while the
board's owner turned "Send troubleshooting data" off (`boards.telemetry_enabled`, migration `083`).
`DARTCADE_BRIDGE_TELEMETRY=off` (or `bridge_telemetry = "off"` in `bridge.toml`) stops a bridge from sending.
Bridge traces are not forwarded. The bridge's one pipeline (Board Manager frame, event, ack) is already
measured end to end by `dartcade.bridge.event.lag` and the backend's `bridge.event` spans.

### Privacy

Everything passes through `telemetry/exporters.ts` and `scrub.ts` just before export: span names are method and route template,
URL, query, client address, user agent and header attributes are dropped, e-mails and bearer credentials are replaced inside any string,
and log fields named like a secret (authorization, cookie, token, password, email, ip, url, session, invite code) are redacted at any depth.
`log.ts` also redacts credentials on stdout. `telemetry/telemetry.test.ts` starts the real app through `--import`, sends a request
carrying an e-mail, a token, a cookie and an id, and checks the bytes the collector received. A new attribute that could name a person
belongs in `scrub.ts`, not in a span. If your deployment text (`legal/defaults/privacy.md`) says there is no tracking, add that
operational telemetry is sent to your observability provider and name that provider; the default text (section 5) says what is sent
(pseudonymous user, board, game and lobby ids in log records only, no names, e-mails, IPs or images) but names no vendor.

### Looking at it locally

No collector runs by default. To see what is sent, start one yourself (it is not part of the dev stack):

```sh
docker run --rm -p 4318:4318 ymtdzzz/otel-tui
OTEL_EXPORTER_OTLP_ENDPOINT=http://localhost:4318 DARTCADE_OTEL_SAMPLE_RATIO=1 npm run dev   # in backend/, or add them to .env
```

### Overhead

Off: one environment check at startup. On: the SDK and instrumentations load at startup (about 0.5 s more on a development machine)
and add memory for the batch queues; the default 10 % trace sampling keeps volume low, `1.0` suits a short debugging session.
Metrics export every 60 s.

## Running backend tests

The DB tests require a live Postgres:

```bash
docker run -d --name dartcade-test-pg \
  -e POSTGRES_USER=postgres -e POSTGRES_PASSWORD=postgres \
  -e POSTGRES_DB=dartcade_test \
  -p 5432:5432 postgres:16-alpine

cd backend && npm install && npm test
```

### Writing backend tests

Shared helpers live in `backend/src/test/`. Use them instead of writing the mock or the insert again:

- `import '../test/authByHeader.js'` first in an API test: the `x-user` header names the signed-in user, no header is a 401. `import '../test/authAs.js'` for a fixed user (`'user-1'`, or `signInAs('ann')` after the imports). Both register the `auth/middleware.js` mock themselves.
- `import { useDbSingleton } from '../test/db.js'` when the code under test reads the `db` singleton (`requireAdmin`) instead of a plugin option; call `useDbSingleton(db)` once `openTestSchema` has returned.
- `test/fixtures.ts` on top of `openTestSchema`: `insertUser`/`insertUsers` (a bare string is an id; name, email, `emailVerified: false` follow from it), `insertBoard`, `insertLobby`. Pass only the fields the test is about.

Benchmarks (`*.perf.test.ts`, e.g. the 3D minigolf shot timing: a full-power shot under 150 ms, fastest of 10) stay out of `npm test`; run them alone with `npm run test:perf`.

Migrations in `backend/src/db/migrations/` are never edited once they're on `main`: add a new,
higher-numbered file instead. CI checks both that a PR only adds migrations and that upgrading a
database from `main` gives the same schema as a fresh one (`scripts/check-migrations.sh`,
`backend/src/db/checkMigrations.ts`).

Override the connection string if needed:

```bash
TEST_DATABASE_URL=postgres://... npm test
```

## Docs screenshots

The PNGs under `docs/` come from a Playwright script, separate from the e2e suite:

```bash
cd e2e && npm ci && npm run screenshots
```

It starts its own stack (`docker-compose.e2e.yaml` plus `e2e/docker-compose.screenshots.yaml`: project
`dartcade-shots` on ports 3021/5181, so it runs beside the dev and e2e stacks) with the dev accounts, the
preview seed (`backend/src/seed`) and every flagged feature on, writes the shots straight into `docs/`, and
tears the stack down. Another session running it at once sets `COMPOSE_PROJECT_NAME`, `SHOTS_BACKEND_PORT` and `SHOTS_FRONTEND_PORT` for its own containers and ports. `SCREENSHOTS_REUSE=1` keeps the stack between runs; add a spec name (`npm run
screenshots -- 04`) to retake one file's shots. Scenes live in `e2e/screenshots/`. The camera stills
(`docs/camera`) and the score animations (`docs/score-fx`) need a real board and are taken by hand.

## Visual regression

Every game mode's match screen is checked against images committed in `e2e/visual/__screenshots__`.
The `test-visual` CI job fails a PR when a screen changed and its image wasn't updated.
It runs only when the PR touches something the screens draw. That's the SPA, the server, the
schemas, or the visual check itself, minus tests and Markdown. A PR that only changes docs, the
bridge or tests skips it (`scripts/ui-changed.sh` decides; run it with a base commit to see why).

The scenes are in `e2e/visual/match-screens.spec.ts`:

- every mode with 2 players on a desktop (board and keypad), a phone and an upright screen
- every mode with 3 players on a desktop
- X01, Around the Clock and 121 solo
- X01 teams, and X01 with 2 players below the duel width

Each scene is a fresh local game with fixed player names. To check the screens:

```bash
cd e2e && npm ci && npm run visual
```

When a change is meant to alter a screen, rewrite the images and commit them with the change. The PR diff
then shows each image before and after:

```bash
cd e2e && npm run visual:update
```

Both commands call `scripts/visual.sh`. Add Playwright arguments to run some of the scenes, for example
`scripts/visual.sh -g hilo` or `scripts/visual.sh --update -g x01-teams`.

The script starts the e2e stack (`docker-compose.e2e.yaml`, :5174; set `E2E_FRONTEND_PORT` and `E2E_BACKEND_PORT` when 5174 or 3001 is taken, as on a machine running AO, whose daemon uses 3001) if it isn't running and leaves it
running. Stop it with `docker compose -f docker-compose.e2e.yaml down`. The script signs in an admin made
for the check (`visual@test.local`), because the flagged game modes are on only for admins. It then runs
Playwright inside the pinned image `mcr.microsoft.com/playwright:v1.63.0-noble`.

**Why the container:** text rendering differs between machines and browser builds. CI runs the same
image, so images made on any machine compare cleanly in CI. It also works on NixOS, where Playwright's
own Chromium doesn't run.

Keep the image tag and `@playwright/test` in `e2e/package.json` on the same version. Renovate moves
them together in one PR, which fails the visual check until `npm run visual:update` has run on it. Commit
the new images to that PR.

A failing run leaves expected, actual and a diff of each screen in `e2e/visual-report` (CI uploads it as
the `visual-report` artifact). A few pixels of anti-aliasing flicker are tolerated (`maxDiffPixels` in
`e2e/visual.config.ts`); a changed word is about 200 pixels.

## Dungeon art

The artifact images of Dungeons & Darts live in the database (table `dungeon_art`), not in git: the pixel pack they
come from may be used in the game but its files must not be redistributed, and this repository is public. Never commit
the pack, copies, frames or screenshots that show it at a readable size; tests generate tiny images in code
(`backend/src/dungeon/art.test.ts`). Credit: `backend/frontend/src/lib/dungeon/art/NOTICE.md`.

- Admins manage the library at `#/admin/dungeon/art` (upload a PNG, a GIF or both, rename, delete). An upload is checked
  by its bytes (PNG or GIF only, at most 128 KB and 256 pixels each way, at most 500 images); the picker for editors is
  `lib/components/dungeon/ArtPicker.svelte`.
- An artifact shows the library image named by its `art` slug in `shared/dungeon/content/artifacts.ts` (the still, in
  whole pixels; no slug, or a slug the library lacks, shows its pixel sprite). `ArtifactArt.svelte` plays the GIF once when
  the artifact triggers (the battle's chip beat, `lib/dungeon/art/trigger.ts`), each play from a fresh object URL because
  a GIF restarts reliably only as a new resource, then rests on the still. With reduced motion, or for a PNG-only image,
  a ring flashes instead.
- Once per deployment, import a folder of `NAME.png` + `NAME.gif` pairs with an admin's session cookie (copy the `Cookie`
  header of a signed-in tab from the browser's dev tools):

  ```bash
  DARTCADE_URL=https://your.host DARTCADE_COOKIE='better-auth.session_token=…' \
    node scripts/import-dungeon-art.mjs /path/to/extracted/pack
  ```

  A file name becomes the slug (`magic ring.png` gives `magic-ring`); images already in the library are skipped.

## Bridge (Go)

```bash
cd bridge
go test ./...
go run ./cmd/bridge --help
```

## Big screen on the bridge machine

The bridge service has no desktop session, so `bridge install` also registers a helper for the
desktop user that runs it (the user behind `sudo`, or the current user on Windows). At login the
helper runs `dartcade-bridge big-screen-helper` and opens the kiosk browser when the service asks.

- Linux: `~/.config/autostart/dartcade-big-screen.desktop`
- macOS: `~/Library/LaunchAgents/com.dartcade.big-screen.plist`
- Windows: value `DartcadeBigScreen` in `HKCU\Software\Microsoft\Windows\CurrentVersion\Run`
  (pointing at the installed exe, not the service's copy in `%ProgramData%\dartcade-bridge`: that
  folder is closed to the desktop user. After a self-update the helper can be a build behind the
  service; it copes with that in a degraded mode until the install is run again)

On Windows the value goes into the HKCU of the account that ran the (elevated) install, and
`uninstall` only removes entries it finds there, so run it as the same user. On Linux and macOS
a root install writes the file by re-running the bridge as the desktop user, never as root.

`bridge uninstall` removes it. A failed registration only prints a warning; as root without
`SUDO_USER` nothing is registered. Against the dev stack, run it by hand in your desktop session:
`cd bridge && go run ./cmd/bridge big-screen-helper` (`--helper-addr` if the bridge listens
elsewhere than `127.0.0.1:47817`).

The camera source on macOS and Windows can't run as a service, so the bridge runs in the desktop
session there and no install registers a helper: that bridge runs the helper itself, in its own
process (`ownsHelper` in `cmd/bridge/main.go`). Nowhere else, as a registered helper and this one
would keep replacing each other on the bridge's helper socket.

A browser keeps one instance per profile, so the helper finds a kiosk that is already open for its
profile (Chromium's `SingletonLock` in the profile, checked against the process's command line; not
on Windows or for Firefox) and adopts it: the board shows as running, Stop closes it, and Start
replaces it rather than opening a second window. A helper that finds one at startup does not ask
the backend to open the screen again.

The kiosk token is part of the browser's command line and goes over the unauthenticated loopback
channel, so other local users on that machine can read it. The browser opens private (`--incognito`,
`--private-window`) to keep it out of the history. The token only lets a socket watch that one
board and is revoked by Stop, setting the board to off, or deleting it. In `manual` mode a bridge
self-update closes the screen (the helper re-execs) until Start is pressed again.

To try the page without a bridge, turn on `bigscreen.enabled` for yourself (`#/admin/flags`, or
`FLAGS_ON`) and open `#/big-screen/<board id>` in a signed-in browser (the board id is in the Boards
page's URL and API). Settings > Boards has the per-board off/automatic/manual setting; the board
controls on the match screen have the Start/Stop big screen button and an "Open big screen here" link.

Machines that installed a bridge before this existed need the install command from the Boards
page run once more: registration happens only at install.

## Minigolf 3D performance

The 3D hole (`lib/components/minigolf/Hole3D.svelte`) draws in one of three quality tiers
(`lib/minigolf/quality.ts`). The game and its physics are the same in every tier; only the look changes.

| Tier   | Edges smoothed (MSAA) | Shadows                     | Canvas at most                 |
| ------ | --------------------- | --------------------------- | ------------------------------ |
| High   | yes                   | yes                         | 2× the CSS pixels              |
| Medium | no                    | yes                         | 1920×1080, 1.5× the CSS pixels |
| Low    | no                    | a dark disc under each ball | 1440×810, 1× the CSS pixels    |

Auto (the default) starts from the GPU's name: Low for software GL and the Raspberry Pi's VideoCore
(`V3D`), Medium for integrated and phone GPUs, High otherwise. While playing it lowers the canvas's
resolution in two steps, to 64%, when a second's frames run under 45 fps, then the tier, and goes
back up only after a run of fast seconds. A tier picked by hand stays as picked. Every tier draws a
frame only when something moved, so an idle hole costs nothing.

The setting is per device: the match screen's settings drawer (3D quality), or `?quality=low` (or
`medium`, `high`, `auto`) in the URL of the match screen or the big screen. The bridge's kiosk
browser opens private, so it forgets a stored setting and runs Auto unless its URL carries one.

To measure it, on any device:

1. Open `#/admin/minigolf?perf=1` (or add `perf=1` to a match screen's or big screen's URL): a
   frame-time overlay sits in the 3D view's corner, for this browser until `perf=0`. It shows the
   last 2 s: fps, the 1% low, frame and main-thread ms (GPU ms where the browser can time it), draw
   calls, triangles, the canvas size, the tier and the GPU.
2. For numbers to compare, open `#/admin/minigolf?bench=1` (the bench's Benchmark 3D button, plus
   `&quality=low` to pin a tier) in a full-screen window. It runs four holes for about 50 s,
   then shows the result as JSON with a Copy button.

On a Raspberry Pi 5, sign in as an admin in Chromium on the screen the board uses, press F11, open
`#/admin/minigolf?bench=1`, run it once each with `&quality=auto`, `&quality=low` and `&quality=high`,
and send the three JSON results.

`e2e/perf/minigolf-bench.mjs` runs the same benchmark in Chromium at several window sizes, pixel
ratios and CPU slowdowns against a running stack, and prints a table (not part of CI):

```sh
cd e2e
node perf/minigolf-bench.mjs --sizes 1920x1080,3840x2160 --dpr 1,2 --throttle 1,6 \
  --query 'quality=low;quality=high' --out /tmp/bench.json
```

It signs in as `BENCH_EMAIL`/`BENCH_PASSWORD` (default: the visual check's admin). Without `--gpu`
Chromium draws with SwiftShader, its software GL: a worst-case stand-in for a weak GPU, not a measure
of any real one. `--gpu --chrome /path/to/chrome` uses the machine's GPU. `--throttle` slows only the
page's main thread, not Chrome's GPU process. Headless Chromium also has its own ceiling on large
windows (about 40 fps for an empty 4K canvas on an Intel UHD 630), so compare tiers with each other,
not with a real screen.

## Tailwind checks

Two checks keep the utility classes on the theme tokens in `src/app.css`.

- `npm run lint:tw` in `backend/frontend/` runs eslint-plugin-better-tailwindcss
  (`eslint.tailwind.config.js`): arbitrary values that equal a token (`rounded-[9px]` → `rounded-key`),
  deprecated classes, `w-4 h-4` → `size-4`, conflicting and duplicate classes. All are errors. Most are
  fixable with `npm run lint:tw -- --fix`. It takes about 35 s on 10 cores because it reads the theme for every class.
- `npm run lint` also runs `scripts/tw-ratchet.mjs`, which counts what the plugin cannot judge (`text-[Npx]`,
  and the dead utilities `m-0`, `list-none`, `font-[inherit]`) and fails when a count is above
  `scripts/tw-ratchet.baseline.json`. `node scripts/tw-ratchet.mjs --list` shows every match. After a PR removes
  some, run `node scripts/tw-ratchet.mjs --update` and commit the lower baseline; `--update` never raises it.

## Regenerate types and clients from the schema

`schema/` holds the hand-written contracts: the adbridge/v1 JSON Schema (bridge↔Board Manager),
the HTTP API (`api-v1.yaml`, OpenAPI 3.0.3) and the game WebSocket (`game-ws-v1.json`), plus
shared defs in `common-v1.json`. Generated files are committed and never hand-edited.

```bash
npm ci             # repo root — installs the codegen tools
npm run gen:api     # regenerates HTTP/WS types and zod schemas (backend + frontend) and the bridge's Go client
npm run lint:api    # validates schema/api-v1.yaml
cd backend && npm run gen:types   # regenerates adbridge/v1 TS types (backend/src/schema/types.ts)
```

`gen:api` also writes the zod schemas (`backend/src/schema/zod.ts` and the frontend copy) used to parse
incoming data; `oneOf` is generated as a union and unknown fields are stripped.

`mise run gen:api` / `mise run gen:types` run the same from either directory. Once the backend is
running, `/api/docs` serves a Swagger UI for both our API and better-auth's.

## Connecting a board

In production the bridge runs on a machine on the same network as the board (often the board PC
itself) and connects out to your dartcade backend.

1. Download the bridge for your platform from [GitHub Releases](https://github.com/W3D3/dartcade/releases)
   (Linux, macOS and Windows builds are published for every `bridge-v*` tag), or use the
   `ghcr.io/w3d3/dartcade-bridge` image.
2. Start it:
   ```bash
   dartcade-bridge --board-url http://<board-ip>:3180 --backend-url wss://<your-dartcade-host>
   ```
   Without `--backend-url` the bridge connects to the hosted dartcade at `play.dartca.de`.
3. With no token configured, the bridge prints a pairing code such as `7KQ4-M2XD`.
4. In dartcade, open **Boards → Pair a board**, enter the code and give the board a name.

The bridge saves its token and pairs automatically from then on. Run `dartcade-bridge --help` for
all options.

## Scoring from the bridge's own cameras

By default the bridge scores darts from Board Manager. It can instead score from cameras plugged
into its own machine, with [dartcade-vision](https://github.com/W3D3/dartcade-vision). The release
ships the `dartcade-vision` binary next to the bridge. `ffmpeg` must be installed to read the
cameras: the install script's `--cameras` installs it with the system's package manager. The shipped release is pinned in `bridge/dartcade-vision.version`, and its binaries'
checksums in `bridge/dartcade-vision.sha256`, which CI and the release check every download
against. `scripts/pin-dartcade-vision.sh vX.Y.Z` writes both from that release's `SHA256SUMS`.

Turn it on from the board's settings (Settings → Boards, behind `boards.vision.enabled`):

1. Under **Dart source**, choose **Bridge cameras**. The bridge checks that the cameras, `ffmpeg`
   and `dartcade-vision` are there, writes `source = "cameras"` into `bridge.toml`, stops Board
   Manager's source and starts again on the cameras (it reconnects within seconds).
2. Calibrate: one click on the single 20 in each camera's picture, then **Fit board**. The bridge
   fits each camera with dartcade-vision-station's own handlers and keeps the result in
   `vision.json` beside `bridge.toml`; recalibrating replaces it. Scoring pauses from the first
   click until the page says done (or 10 minutes pass), then a new tracker starts on the new
   calibration. Without a calibration the cameras stay open and score nothing.

On the machine, `dartcade-bridge --source cameras` (or `source = "cameras"`, `DARTCADE_SOURCE=cameras`)
does the same as step 1, and `dartcade-vision-station` (run as the bridge's user, with the bridge
stopped, as it holds the cameras) can still calibrate. A source set by `--source` or
`DARTCADE_SOURCE` wins over `bridge.toml`, so the app refuses to switch it.

### Stopping and starting Board Manager for a switch (Linux)

Board Manager and the camera source want the same cameras. On a Linux service install the bridge
stops Autodarts' systemd unit for a switch to the cameras and starts it for a switch back
(`docs/superpowers/specs/2026-12-30-bm-vision-switch-design.md`). The service itself stays
unprivileged (`DynamicUser`, `NoNewPrivileges`); the privilege is a root helper the install sets up:

- `dartcade-bridge install` finds the unit (`list-unit-files 'autodarts*.service'` without the
  updater: the system's first, then each running user manager's, as that user through `runuser`;
  or `--board-manager-unit <unit>` with `--board-manager-user <user>` for a user unit; `none` turns
  it off; a user unit whose manager isn't running fails with the `loginctl enable-linger` hint) and writes
  `dartcade-bridge-bm.path`, `dartcade-bridge-bm.service` (root, `board-manager-apply --unit <unit>
  [--user <user>]`) and a drop-in `<unit>.d/50-dartcade-bridge.conf`
  (`ConditionPathExists=!/var/lib/dartcade-bridge-bm/vision`): in `/etc/systemd/system`, or for a
  user unit in `~<user>/.config/systemd/user`, written as that user. A user unit's `systemctl` runs as
  `runuser -u <user> -- env XDG_RUNTIME_DIR=… DBUS_SESSION_BUS_ADDRESS=… systemctl --user` (not `-M`,
  which bullseye's systemd 247 lacks). The helper's unit is the record of unit and user (uninstall
  reads it back); the bridge gets the unit on its command line, never from `bridge.toml`, which it
  can write.
- The bridge writes `<id> cameras` or `<id> board-manager` to `board-manager` in its state dir, at
  each start of its run and for each switch. The path unit runs the helper, which reads only those
  two words (no symlinks, at most 128 bytes) and creates the flag and stops the unit, or removes it
  and starts the unit, then answers `<request id> ok|failed <why>` in
  `/var/lib/dartcade-bridge-bm/result`. The bridge polls that file for its own request id and never
  talks to systemd: its dynamic user doesn't resolve without `libnss-systemd` (Raspberry Pi OS), and
  dbus-daemon drops such a client. It rolls back when the new source then doesn't run (`bridge/cmd/bridge/boardmanager.go`,
  `source.go`).
- `bridge.hello.board_manager` says `managed` or `manual`, shown as `Board.boardManagerControl`;
  the Dart source card's confirmation says what happens to Autodarts from it (`lib/sourceSwitch.ts`).
- `dartcade-bridge uninstall` removes the helper and starts the unit again when the flag was set.

On the machine: `journalctl -u dartcade-bridge-bm` is the helper's log, and `systemctl start autodarts`
does nothing while the flag is there. Tests run on a fake `systemctl` (`boardmanager_test.go`); the
install script's flags are checked by `sh scripts/install-bridge.test.sh`.

The app talks to the bridge through `bridge.source` and `vision.request` (adbridge level 3,
`schema/adbridge-v1.json`), relayed by the owner-only routes in `backend/src/api/boardVision.ts`;
design in `docs/superpowers/specs/2026-12-12-board-source-and-calibration-design.md`.

The bridge opens every camera by default. `--cameras` (`cameras`) takes a comma-separated list as
`dartcade-vision-station --list` prints them, in scoring order, to leave a webcam on the same
machine out. The bridge finds `dartcade-vision` next to itself,
else on the `PATH`. `--vision-bin` (`vision_bin`) names another. The bridge refuses to start when
the binary or a camera is missing. `--cameras synthetic` makes up three cameras that throw S20, S6
and S3 over and over, to try it without a board; with a config dir they keep their calibration in
`vision-synthetic.json` and start uncalibrated, so the app's calibration can be tried on them. With
`DARTCADE_VISION_BIN` set, `go test ./cmd/bridge` runs the same end to end.

The cameras send `visit.opened`, `dart.detected` (bounce-outs too), `takeout.started`,
`takeout.finished` and `motion.state`, and camera stills of each camera's newest frame after a
dart, a takeout and a connect, with the combined still. The stills are gray, as the cameras'
frames are. There are no corrections, moved darts or cleared visits, no `motion` events, and
`motion.state` never says whether a takeout is partial or full. The Linux service reaches the cameras through the `video` group, with `vision.json` in
its state dir (`/var/lib/dartcade-bridge`). A Windows or macOS service account can't open
cameras: that service logs why once and waits. There the camera install runs the bridge in the
desktop user's login session instead (`dartcade-bridge install --source cameras`, which the
scripts' `-Cameras`/`--cameras` pass; `--mode service|session` picks one by hand). On Windows it is
a logon task (`schtasks`, task `dartcade-bridge`, as the user, not elevated, in a headless `conhost`, so no window); on
macOS a LaunchAgent (`~/Library/LaunchAgents/dartcade-bridge.plist`, loaded into `gui/<uid>`). Both
run a copy of the bridge and `dartcade-vision` in the user's config dir (`%APPDATA%\dartcade`,
`~/Library/Application Support/dartcade`, the dir a bridge started by hand uses, so its pairing
carries over), started with `--background`: it logs to `bridge.log` there, updates itself and opens
Big screen itself. Installing one mode removes the other and carries `bridge.toml` over;
`uninstall` removes both. Code in `bridge/cmd/bridge/session*.go`; `test-bridge-desktop` in CI
registers both for real.
On an install that predates the camera source, run the install script or `dartcade-bridge install`
again once before you set `source = "cameras"`. Its first update runs the old updater, which leaves
`dartcade-vision` out, and the Linux unit gets the `video` group only at install.
The bridge's Docker image has no camera source: it carries neither `dartcade-vision` nor `ffmpeg`,
and the cameras are the host's devices. Run the bridge binary on the host for cameras.

The bridge says which source it runs in `bridge.hello`'s `source` (`board-manager` or `cameras`),
which `GET /api/boards` shows as each online board's `detectionSource`. A cameras bridge sends no
`bm_version` or `bm_url`, and the backend keeps no training samples from it.

Each camera takes 30 shots a second. On a small machine such as a Raspberry Pi, start with
`--camera-fps 15` (`camera_fps = 15`, between 5 and 60) and fewer cameras (`--cameras`). The
tracker's timings are in seconds, not shots, so a lower rate scores the same darts a little later.
The load on a Pi is not measured yet (#850): watch `top` for `ffmpeg` and `dartcade-vision` while
you throw.

The cameras open at the calibration's frame size unless `camera_size` names one of `640x360`,
`960x540`, `1280x720` or `1920x1080`; a camera scores only at the size it was calibrated at, so a
new size means calibrating again. Three
seconds after they open, the bridge locks each camera's exposure and white balance at what its
automatics chose, so a change in the picture is a dart and not the camera adjusting, and gives the
automatics back when it closes them (`camera_lock = false` leaves them on; Linux only, other systems
keep the automatics).

With `boards.vision.enabled`, the board's owner sets all of this on the Boards page's Camera
settings card (`GET`/`PUT /api/boards/{id}/cameras`). The backend sends `cameras.configure`; the
bridge checks the cameras are there, writes the settings to `bridge.toml` (`cameras`, `camera_fps`,
`camera_size`, `camera_lock`) and runs again on them, as after a source switch, then reports them
with `cameras.status`, which it sends on every connect. A camera it doesn't have or one named twice is
refused, and so is everything while a flag or `DARTCADE_CAMERA*` variable sets a camera key, since
those win over `bridge.toml`; the report says why and nothing changes. When the cameras then don't
open (each must send a picture within 15 s, so a frame size a camera lacks fails here), the bridge
writes the settings from before back and runs again on them, and the report says why.

A release ships `dartcade-vision` only for the platforms `bridge/dartcade-vision.sha256` pins. The
signed `SHA256SUMS` decides what a bridge update installs: with a `dartcade-vision` line for the
bridge's platform it downloads, checks and swaps both binaries together; without one only the
bridge updates, and a `dartcade-vision` already next to it stays as it is.

The camera source also reports its cameras' health as `camera.health` (on each connect, every 30 s,
and after each calibration check): the frame rate, each camera's frame age and delay, how many of
the last 20 darts it missed, the detector's failures, and when `vision.json` was saved. When the
board comes to rest with no visit open, at most every 10 minutes, it fits each camera's calibration
to the board's edges in its newest frame and reports how far the board moved, in millimetres. It
never changes the calibration in use. The backend keeps the latest report in memory and judges each
camera (`backend/src/shared/cameraHealth.ts`: stopped, moved over 1.5 mm, behind, ok); the Boards
page shows it under the camera tiles behind `boards.vision.enabled`.

## Updating a bridge from the Boards page

A bridge installed as a service (`install-bridge.sh --service`, `install-bridge.ps1`, or
`dartcade-bridge install`) can update itself: the Boards page shows **Update bridge** when the
server offers a newer release. Which one depends on the adbridge level the bridge says in its
hello (`x-adbridge-level` in `schema/adbridge-v1.json`; design in
`docs/superpowers/specs/2026-12-04-bridge-releases-design.md`):

- A level 2 bridge gets the newest signed `bridge-vX.Y.Z` release whose `bridge-compat.json`
  asks for no higher server level than this server's (`ADBRIDGE_LEVEL` in
  `backend/src/boards/bridgeRelease.ts`), or a newer signed `vX.Y.Z` release that still carried
  the bridge.
- A level 1 bridge (no `level` in its hello, up to v0.19.1) can only download from a `vX.Y.Z` tag,
  so it gets the newest signed app release that carried the bridge; that one is level 2.

A `dev` server offers nothing. It sends the bridge the version and, to a level 2 bridge, the
release tag (`bridge.update`); the bridge builds the download URL from them, refuses a tag that is
neither the version nor `bridge-<version>` and anything that isn't newer than its own version, checks the release's `SHA256SUMS`
against its `SHA256SUMS.sig` and the public key built into it (`bridge/internal/update/release.pub`),
checks the binary against the sums, and runs it once to see that it reports that version. Then:

- **Linux (systemd).** The hardened unit can't write its own binary. The bridge stages the update
  in its state dir and exits; the unit's `ExecStopPost=+… apply-update`, which runs as root,
  verifies the staged binary again, moves it over `/usr/local/bin/dartcade-bridge`, and systemd
  starts the new one.
- **macOS (launchd).** The daemon runs as root and replaces its binary itself. The camera install's
  LaunchAgent runs the user's own copy in `~/Library/Application Support/dartcade`, replaces it
  itself and exits; `KeepAlive` starts the new one.
- **Windows.** The service runs a copy of the bridge kept in `%ProgramData%\dartcade-bridge`, which
  its account may write; it replaces that copy itself. The copy in Program Files is only run by
  the install script. The camera install's logon task runs the user's copy in `%APPDATA%\dartcade`
  the same way; Task Scheduler restarts nothing, so before it exits the bridge runs the task again
  (`schtasks /Run`, queued behind the running one by the task's `Queue` policy).

Bridges installed before this run the old service definition: running the install command once
more moves them to the new one. A bridge started by hand, the Docker image and dev builds don't
update themselves; the Boards page tells their owner to re-run the install command.

**Release signing.** The Release bridge workflow signs `SHA256SUMS` with the `BRIDGE_SIGNING_KEY` repo
secret, an ed25519 private key in PEM; without it the signing job fails and bridges can't update to
that release. To make a new key pair (and replace `release.pub` in the same PR, a release before the
first one signed with the new key):

```bash
openssl genpkey -algorithm ed25519 -out bridge-signing-key.pem
openssl pkey -in bridge-signing-key.pem -pubout -out bridge/internal/update/release.pub
gh secret set BRIDGE_SIGNING_KEY < bridge-signing-key.pem
```

## Releasing

The app (server image) and the bridge are released separately, each from its own tag. Design:
`docs/superpowers/specs/2026-12-04-bridge-releases-design.md`.

|                  | App                                                   | Bridge                                                                                                               |
| ---------------- | ----------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| Tag              | `vX.Y.Z`                                              | `bridge-vX.Y.Z`                                                                                                      |
| Workflow         | `.github/workflows/release.yml`                       | `.github/workflows/release-bridge.yml`                                                                               |
| Ships            | `ghcr.io/w3d3/dartcade`                               | the bridge and `dartcade-vision` binaries, `bridge-compat.json`, signed `SHA256SUMS`, `ghcr.io/w3d3/dartcade-bridge` |
| Notes            | every merged PR except those touching only the bridge | merged PRs touching `bridge/`, `schema/adbridge-v1.json` or `scripts/install-bridge.*`                               |
| Latest on GitHub | yes                                                   | never                                                                                                                |

Both workflows only ever create a **draft**: they write the first notes from the merged PR titles
(`cliff.toml`), attach what they build, build the image, and stop. Drafts are invisible to the
public API, so the server's bridge offer and the Discord post see nothing until you publish.

```bash
# The app
git tag vX.Y.Z origin/main && git push origin vX.Y.Z
gh run watch --exit-status
gh release edit vX.Y.Z --notes-file notes.md              # rewrite the notes (AGENTS.md, Commits and merging)
gh release edit vX.Y.Z --draft=false --latest

# The bridge: see Cutting a bridge release below
```

### Dev image and the dev server

Every commit on `main` that passes CI is built by `.github/workflows/dev-image.yml` as
`ghcr.io/w3d3/dartcade:main` and `:main-<sha7>`, amd64 only, stamped `APP_VERSION=main-<sha7>` with
the full commit as `APP_COMMIT`. A commit that changes nothing under `backend/` (the image's
context) since the commit the dev server reports on `/api/version` builds nothing. A newer commit cancels an older one's run. Release images are untouched:
`release.yml` and `image.yml` still build `vX.Y.Z` and `latest` from tags only.

The dev server (hades, `https://play-dev.dartca.de`, a dev database, never production) follows it.
The workflow's `deploy` job never pushes to hades-server's `main`: it pins `:main-<sha7>@<digest>` in
`docker-compose/work/dartcade-dev.docker-compose.yaml` on a branch `dev-follow/main-<sha7>`, opens a
PR, closes any older `dev-follow/` PR still open (the newer pin replaces it), and merges it by rebase:
auto-merge when hades-server has required checks, else at once, as GitHub refuses auto-merge on a PR
with nothing to wait for. doco-cd deploys the merge as it deploys any other change there. The job then
waits up to 15 minutes for `/api/version` to report the commit. If it doesn't, it reverts the pin
through a PR `dev-follow/revert-<sha7>` landed the same way (or closes the pin PR if it never
merged), so doco-cd brings the previous image back, and fails, which mails the owner. Migrations run
on each deploy; the previous image still boots on the newer schema (migrations never run backwards
and unknown applied ones are ignored), unless a migration dropped something the older code reads.

Setup, once:

1. Create a GitHub App under your account (Settings → Developer settings → GitHub Apps): no webhook,
   repository permissions Contents: Read and write and Pull requests: Read and write, nothing else.
   Install it on W3D3/hades-server only, and generate a private key.
2. In this repository create a `hades` environment (Settings → Environments) limited to the `main`
   branch, with the secrets `HADES_APP_ID` (the App's id) and `HADES_APP_PRIVATE_KEY` (the `.pem`).
   Each run mints a one-hour installation token for hades-server alone with just those two
   permissions. Without the secrets the `deploy` job fails with a message naming them; the image is
   still built.
3. In W3D3/hades-server tick Settings → General → Allow auto-merge (used once hades-server has
   required checks; without branch protection, which the free plan lacks for private repositories,
   the job merges at once). PRs opened with the App's token do trigger hades-server's workflows (ones
   opened with a `GITHUB_TOKEN` would not); none of them deploys a branch, and doco-cd only deploys
   `main`.

To pause following `main`, disable the workflow (`gh workflow disable dev-image.yml`) and pin a
release in hades-server by hand.

### Cutting a bridge release (stable and early access)

A board is offered bridge releases from its channel (the list in `backend/src/shared/bridgeChannels.ts`,
`docs/superpowers/specs/2026-12-16-bridge-channels.md`): **Stable** gets the published releases,
**Early access** (behind `bridge.channels.enabled`) also the ones marked pre-release on GitHub. The
release side knows only that flag, never a channel or a version suffix: every bridge release is
a plain `bridge-vX.Y.Z` (the bridges refuse a `-suffix`), built and signed the same way with the one
`BRIDGE_SIGNING_KEY`. `release-bridge.yml` makes every draft a pre-release, so a release goes to early
access first and reaches every board only when you promote it:

```bash
# 1. Cut it, from main or any branch or commit
git tag bridge-vX.Y.Z <commit> && git push origin bridge-vX.Y.Z
gh run watch --exit-status
gh release edit bridge-vX.Y.Z --notes-file notes.md
scripts/check-bridge-release.sh bridge-vX.Y.Z pre-release --binaries

# 2. Publish to early access: boards on Early access are offered it (within the server's hour of cache)
gh release edit bridge-vX.Y.Z --draft=false --latest=false
scripts/check-bridge-release.sh bridge-vX.Y.Z pre-release

# 3. Once it holds up, promote the same files to every board
gh release edit bridge-vX.Y.Z --prerelease=false --latest=false
scripts/check-bridge-release.sh bridge-vX.Y.Z release
```

A release straight to stable runs steps 2 and 3 together (`--draft=false --prerelease=false
--latest=false`); the workflow's manual run also takes `prerelease: false` to build a draft that is not a
pre-release. Always pass `--latest=false`: GitHub otherwise marks a newly published release Latest, and
the README badge and the app's links mean the app.

`check-bridge-release.sh` checks the pre-release flag, a bridge for every platform,
`bridge-compat.json`, that `SHA256SUMS` verifies against `bridge/internal/update/release.pub` and lists
only files the release carries; `--binaries` downloads them all and checks their sums.

**A broken early access release** is never promoted. Its version is spent: fix it in `bridge-vX.Y.Z+1`,
again early access first, and stable skips the broken one. Boards that took it move on with the fix;
nothing downgrades a bridge, so a board switched back to Stable keeps it until Stable passes it, or its
owner runs the install command again (newest stable). Testing an early release on a fresh machine:
`install-bridge.sh --channel early` or `install-bridge.ps1 -Channel early`.

**Version numbers.** The two lines are independent. A bridge release must be newer than every
earlier bridge, including the last app release that still carried one, because servers compare
bridge versions as semver.

**When both change.** Release the side the other needs first. If a bridge change needs something
new in the server, raise `x-adbridge-level` in `schema/adbridge-v1.json` (and `ADBRIDGE_LEVEL`, the
bridge's `level`) in the server change, and `min_server_level` in `bridge/compat.json` in the
bridge change. Release and deploy the server first; servers below that level never offer the
bridge. A bridge change that an older server simply ignores needs neither.

**Dry runs.** Each workflow has a manual run (Actions → Release / Release bridge → Run workflow)
with `dry_run`: it builds the notes (from the unreleased commits on a branch), the binaries and the
image of any branch or tag, and publishes, pushes and tags nothing. The bridge's dry run signs with
a throwaway key and keeps the files as the run's artifact.

## Production build

```bash
cd backend
POSTGRES_PASSWORD=secret BRIDGE_SECRET=secret docker compose up --build
```

The social cover `backend/frontend/public/og-image.png` is rendered from `scripts/og-image.html`: `cd e2e && node ../scripts/og-image.mjs` (the mark is `docs/brand/mark.svg`, the Classic finish).
