# Self-hosting dartcade

Just want to play? The official instance at [play.dartca.de](https://play.dartca.de) needs no setup:
see [`GETTING_STARTED.md`](../GETTING_STARTED.md). This page is for running your own.

You need a host that can run Docker and reach the internet. It never needs to reach your boards'
network: the bridge connects out to it.

Create a `docker-compose.yaml`:

```yaml
services:
  backend:
    image: ghcr.io/w3d3/dartcade:latest
    ports:
      - '3000:3000'
    environment:
      DATABASE_URL: postgres://dartgames:${POSTGRES_PASSWORD}@postgres:5432/dartgames
      BRIDGE_SECRET: ${BRIDGE_SECRET}
      BETTER_AUTH_SECRET: ${BETTER_AUTH_SECRET}
      BETTER_AUTH_URL: ${BETTER_AUTH_URL}
      BETTER_AUTH_TRUSTED_ORIGINS: ${BETTER_AUTH_TRUSTED_ORIGINS}
      ADMIN_EMAIL: ${ADMIN_EMAIL}
      ADMIN_PASSWORD: ${ADMIN_PASSWORD}
    depends_on:
      postgres:
        condition: service_healthy
  postgres:
    image: postgres:16-alpine
    volumes:
      - pg_data:/var/lib/postgresql/data
    environment:
      POSTGRES_DB: dartgames
      POSTGRES_USER: dartgames
      POSTGRES_PASSWORD: ${POSTGRES_PASSWORD}
    healthcheck:
      test: ['CMD-SHELL', 'pg_isready -U dartgames']
      interval: 5s
      timeout: 5s
      retries: 5
volumes:
  pg_data:
```

Then run it:

```bash
POSTGRES_PASSWORD=<something-secret> BRIDGE_SECRET=<something-secret> \
BETTER_AUTH_SECRET=<something-secret> BETTER_AUTH_URL=https://dartcade.example.com \
BETTER_AUTH_TRUSTED_ORIGINS=https://dartcade.example.com \
ADMIN_EMAIL=you@example.com ADMIN_PASSWORD=<something-secret> \
docker compose up -d
```

| Variable                        | Required    | Description                                                                                              |
| ------------------------------- | ----------- | -------------------------------------------------------------------------------------------------------- |
| `POSTGRES_PASSWORD`             | Yes         | Postgres's password for the `dartgames` user                                                             |
| `BRIDGE_SECRET`                 | Yes         | Shared secret the bridge authenticates with                                                              |
| `BETTER_AUTH_SECRET`            | Yes         | Signs and encrypts sessions and cookies (better-auth); any long random string                            |
| `BETTER_AUTH_URL`               | Yes         | This dartcade's public URL, e.g. `https://dartcade.example.com`                                          |
| `BETTER_AUTH_TRUSTED_ORIGINS`   | Yes         | Comma-separated origins allowed to sign in; your public URL (add more for a staging domain, say)         |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` | First start | Creates the first admin account on startup (at least 8 characters) — see "First start" below             |
| `DISPOSABLE_EMAIL_ALLOW`        | No          | Sign-up refuses disposable email domains. Comma-separated domains (subdomains too) to let through anyway |

Put it behind a reverse proxy with TLS (e.g. Caddy or nginx) so the frontend and bridges can
reach it over `https://`/`wss://`. More env vars worth knowing about (all optional, see
[`DEVELOPMENT.md`](../DEVELOPMENT.md#environment-variables) for the full list):

- `TRUST_PROXY` — set to `1` behind one reverse proxy, so rate limits count each client, not the proxy
- `COUNTRY_HEADER`, `GEO_TRUST_HEADER`, `GEOIP_DB_PATH` — pre-fill a new account's country once at sign-up, from a country header your proxy sets (Cloudflare's `cf-ipcountry` is the default; `auto` also tries `x-vercel-ip-country`, `x-country-code`, `cloudfront-viewer-country`) or from a local GeoLite2/DB-IP country `.mmdb` file. The header is read only when `TRUST_PROXY` is set or `GEO_TRUST_HEADER=1`. Nothing happens when unset; existing accounts are not backfilled
- `PUBLIC_URL` — the address the app is reached at, e.g. `https://darts.example.com`, so shared links show a preview image
- `RUM_SCRIPT_URL` — an `https` URL of a real-user-monitoring script (e.g. Dynatrace), loaded first in every page's `<head>`. Unset by default: nothing is loaded. It collects visitors' session data, which the bundled privacy policy does not mention, so update yours (`LEGAL_DIR`) before turning it on
- `RUM_CONSENT_REQUIRED` — `true` (or `1`): with `RUM_SCRIPT_URL` set, the script is not put in `<head>`; visitors first see a banner with Accept and Decline buttons, and the script loads only after Accept (no cookies or requests before). The choice is kept in the browser and, for a signed-in user, in their account (`rumConsent` in the preferences, newest wins), so other devices apply it without asking; a device that already loaded the script keeps it until its next page load. It can be changed under Cookie settings (sign-in footer, the legal pages, Settings' version line); withdrawing stops the script and removes its cookies. The big screen never asks and follows the choice made in the app. Unset: the script loads for everyone, as above
- Passkeys need nothing extra: the relying party id is the host of `BETTER_AUTH_URL`, so keep that URL stable (moving to another domain makes existing passkeys unusable) and serve over `https://`. They are on for everyone; an admin can turn them off at `#/admin/flags` (`auth.passkeys.enabled`)
- `LOG_LEVEL` — `info` by default; `debug` adds health checks, the app's static files and socket closes, `warn` keeps only problems. Logs are one JSON line each on stdout (`LOG_FORMAT=pretty` for reading them by hand); see [`DEVELOPMENT.md`](../DEVELOPMENT.md#logging) for what is logged
- `VOICE_STORAGE_LIMIT_MB` — caller voice pack storage per user, in MB (default `50`)
- `DART_SAMPLES_MAX_GB` — how much of the database the dart detection training pictures may take, in GB (default `20`; `0` keeps none). They stay on your server; see `#/admin/dart-samples`

**Mail and legal pages**: without `SMTP_URL` set, there's no verification mail, password reset
or account-deletion mail, and sign-up skips verification. Pass `SMTP_URL`, `MAIL_FROM` and
`BETTER_AUTH_URL` (plus `LEGAL_OPERATOR_NAME`, `LEGAL_ADDRESS`, `LEGAL_CONTACT_EMAIL` if you're
in Austria) through to the backend service, as in `backend/docker-compose.yaml`. See
[`DEVELOPMENT.md`](../DEVELOPMENT.md#mail-in-production)'s "Mail in production" for details.
In-app bug reports (the Alpha badge, Settings) are mailed to `FEEDBACK_EMAIL`, or to
`LEGAL_CONTACT_EMAIL` without it; with neither, the app hides them.
Set `DISCORD_INVITE_URL` (an `https` URL) to show a Join our Discord link in the nav and on Home.

**Sign in with Discord**: create an application in the
[Discord Developer Portal](https://discord.com/developers/applications), add
`<BETTER_AUTH_URL>/api/auth/callback/discord` under OAuth2 → Redirects, and pass its client ID and
secret as `DISCORD_CLIENT_ID` and `DISCORD_CLIENT_SECRET` (as in `backend/docker-compose.yaml`).
Without them there's no Discord button. See
[`DEVELOPMENT.md`](../DEVELOPMENT.md#sign-in-with-discord)'s "Sign in with Discord" for the steps
and how linking, missing emails and account deletion work.

**Admins** (the minigolf course editor, features still behind a flag) are users with
better-auth's `admin` role. The first one comes from `ADMIN_EMAIL`/`ADMIN_PASSWORD` (see "First
start"), and admins promote others on `#/admin/users`. Without those variables, sign up, then give
your account the role in the database:

```bash
docker compose exec postgres psql -U dartgames -d dartgames \
  -c "UPDATE \"user\" SET role = 'admin' WHERE email = 'you@example.com'"
```

## First start

What happens the first time this comes up, in order:

1. The backend starts, runs its migrations, and sees that no account has `role = 'admin'`. It
   creates the account `ADMIN_EMAIL` with `ADMIN_PASSWORD` and the admin role, and logs one line
   saying so (never the password). If an account with `ADMIN_EMAIL` already exists, it's promoted
   only when `ADMIN_PASSWORD` signs into it; otherwise the backend logs an error and leaves it
   alone, and you promote it with the SQL above.
2. Sign in with that account. There's no in-app way to change a password yet (a planned
   follow-up), so pick a long, random `ADMIN_PASSWORD` up front and keep it in your secret
   store — it stays this account's password.
3. On `#/admin/users`, promote anyone else who should be an admin.
4. On `#/admin/flags`, turn features on for admins, chosen users or everyone — changes apply at
   once, with no restart.
5. Once you've signed in, remove `ADMIN_EMAIL` and `ADMIN_PASSWORD` from the container's env:
   `ADMIN_PASSWORD` is the account's live password, and anyone who can run `docker inspect` on the
   host can read it. Once any admin exists they do nothing; you only need them again to recover
   from a lockout.

Settings shows everyone the running version at the bottom; admins see the build, runtime,
database and live connections on `#/admin/system` (with a Copy debug info button for bug reports).

**Locked out** (no admin can sign in): clear the role from every admin
(`UPDATE "user" SET role = NULL WHERE role = 'admin'`) and restart with `ADMIN_EMAIL` and
`ADMIN_PASSWORD` set, so the first-start rules above run again. Or give an account the role
directly with the SQL above.

Once it's up, continue with [`GETTING_STARTED.md`](../GETTING_STARTED.md) to install the bridge
and pair a board.
