---
title: Operations
description: Reverse proxy and TLS, backups, upgrades, legal texts, and health checks for a self-hosted server.
sidebar_position: 4
---

# Operations

## Reverse proxy and TLS

Put a reverse proxy with TLS in front of the server. It must pass WebSockets through: the browser uses `/ws/…` and
bridges use `/bridge`. Set `TRUST_PROXY=1` so rate limits see each client's address.

```caddyfile title="Caddyfile"
darts.example.com {
	reverse_proxy 127.0.0.1:3000
}
```

Caddy gets the certificate and passes WebSockets by itself. With nginx, forward the upgrade headers:

```nginx title="nginx"
server {
    listen 443 ssl;
    server_name darts.example.com;
    # ssl_certificate and ssl_certificate_key here

    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_read_timeout 1h;
    }
}
```

## Backups

Everything lives in Postgres: accounts, boards, every game's darts, voice packs and settings. Back it up with `pg_dump`:

```bash
docker compose exec -T postgres pg_dump -U dartgames -Fc dartgames > dartcade-$(date +%F).dump
```

Restore into an empty database with `pg_restore`:

```bash
docker compose exec -T postgres pg_restore -U dartgames -d dartgames --clean --if-exists < dartcade-2026-12-26.dump
```

## Upgrade

1. Read the [release notes](https://github.com/W3D3/dartcade/releases) for anything you need to do.
2. Back up the database.
3. Change the image tag in `docker-compose.yaml` to the new version.
4. Run `docker compose pull && docker compose up -d`.

The server runs its database migrations by itself when it starts. Bridges are updated from the Boards page (see [Update
the bridge](/bridge#update-the-bridge)). Dartcade is in alpha: an upgrade can drop support for data from much older
versions, as the release notes say.

## Legal texts

The server ships default Terms, Privacy and Imprint texts. Fill in your name, address and contact with the `LEGAL_*`
variables, or replace the texts with your own files in `LEGAL_DIR`. See [Configuration](/self-hosting/configuration#legal-texts).
Check them with your own counsel before you open the server to the public.

## Health and version

| Endpoint           | Answers                                                        |
| ------------------ | -------------------------------------------------------------- |
| `GET /health`      | `{"ok":true}` while the server runs. Use it for health checks. |
| `GET /api/version` | The running version, commit and build time.                    |

The logs are one JSON line per entry on standard output: `docker compose logs -f backend`.
