---
title: Self-hosting
description: Run your own Dartcade server with Docker and Postgres, from the first start to your first admin.
sidebar_position: 1
slug: /self-hosting
---

# Self-hosting

Want to play? The official server at [play.dartca.de](https://play.dartca.de/) needs no setup. This section is for
running your own: your data, on your network.

## What you need

- A host that runs Docker with Compose and can reach the internet.
- A domain name and TLS in front of it (see [Reverse proxy](/self-hosting/operations#reverse-proxy-and-tls)), so browsers
  and bridges reach it over `https://` and `wss://`.

The server never needs to reach your boards' network. Bridges connect out to it.

## Run it

1. Create a folder with this `docker-compose.yaml`. Use the [newest release's](https://github.com/W3D3/dartcade/releases)
   version in the image tag. The `main` and `main-<commit>` tags are untested builds of every commit, for the
   project's own dev server: they are not for production and not supported.

   ```yaml title="docker-compose.yaml"
   services:
     backend:
       image: ghcr.io/w3d3/dartcade:0.23.0
       restart: unless-stopped
       ports:
         - '127.0.0.1:3000:3000'
       env_file: .env
       environment:
         DATABASE_URL: postgres://dartgames:${POSTGRES_PASSWORD}@postgres:5432/dartgames
       depends_on:
         postgres:
           condition: service_healthy
     postgres:
       image: postgres:16-alpine
       restart: unless-stopped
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

2. Create a `.env` file next to it. Make every secret a long random string, for example from `openssl rand -hex 32`.

   ```bash title=".env"
   POSTGRES_PASSWORD=<random>
   BRIDGE_SECRET=<random>
   BETTER_AUTH_SECRET=<random>
   BETTER_AUTH_URL=https://darts.example.com
   BETTER_AUTH_TRUSTED_ORIGINS=https://darts.example.com
   TRUST_PROXY=1
   ADMIN_EMAIL=you@example.com
   ADMIN_PASSWORD=<random, at least 8 characters>
   ```

3. Start it:

   ```bash
   docker compose up -d
   ```

4. Put your [reverse proxy](/self-hosting/operations#reverse-proxy-and-tls) in front of port 3000 and open your address.

Every other setting is optional. See [Configuration](/self-hosting/configuration) for the full list, including mail.

## First start

1. The server starts and runs its database migrations.
2. When no account is an admin, it creates `ADMIN_EMAIL` with `ADMIN_PASSWORD` as the admin, and logs one line saying so
   (never the password). If that email already has an account, it becomes an admin only if `ADMIN_PASSWORD` signs into it.
3. Sign in with that account. Pick a long password up front: it stays this account's password.
4. Promote other admins at **Admin → Users**, and turn features on at **Admin → Feature flags**.
5. Remove `ADMIN_EMAIL` and `ADMIN_PASSWORD` from `.env` and run `docker compose up -d` again. Once an admin exists they
   do nothing, and anyone who can inspect the container could read the password.

:::warning[Locked out?]

Clear the admin role from every account and restart with `ADMIN_EMAIL` and `ADMIN_PASSWORD` set, so the first start runs
again:

```bash
docker compose exec postgres psql -U dartgames -d dartgames -c "UPDATE \"user\" SET role = NULL WHERE role = 'admin'"
```

:::

## Connect boards

Bridges connect to your server instead of play.dartca.de. The install command on your server's **Settings → Boards**
already carries your address. When you start a bridge by hand, pass `--backend-url wss://darts.example.com`. See
[Pair your board](/bridge).
