# Webhooks design

Status: accepted, behind `webhooks.enabled` (admins by default).

A player sends game events to endpoints they choose. Each webhook says which event, under which
conditions, to which URL, with which request. It runs one of two ways. **Remote** webhooks are
sent by the Dartcade server, for endpoints on the internet. **Local** webhooks are sent by the
bridge on the player's own network, for Home Assistant, WLED or anything else on the LAN.

The use case this is built for: a visit of 140 or more makes a local POST to Home Assistant at
`192.168.0.123:8123`, which flashes the lights.

## Events

Events are derived on the server from two successive snapshots of a game, the way the lights
derive their triggers. They are a module of their own, `backend/src/webhooks/events.ts`. It
reuses `shared/visitOutcome.ts` (already shared by the caller and the lights) and does not
import or change anything under `lights/`, so the held lights PRs stay independent.

Each event has a **subject seat**: the seat the event is about (the thrower, the winner, the
player now up). The player filter tests it. Some events have none.

| Event                                 | When                                                                                    | Subject                                     | Fields (besides the envelope)                                                                                                |
| ------------------------------------- | --------------------------------------------------------------------------------------- | ------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| `game.started`                        | The first snapshot of a game                                                            | none                                        | `players`                                                                                                                    |
| `dart.thrown`                         | A dart lands in the open visit (any mode)                                               | thrower                                     | `dart` (1 to 3), `segment`, `number`, `multiplier`, `ring`, `score`                                                          |
| `dart.bull`                           | A dart lands on 25 or 50                                                                | thrower                                     | as `dart.thrown`, plus `double`                                                                                              |
| `visit.finished`                      | The visit is over (X01: last dart or locked; other modes: at three darts or the commit) | thrower                                     | `score`, `darts`, `bust`                                                                                                     |
| `visit.180`                           | X01 visit of 180                                                                        | thrower                                     | `score`, `darts`                                                                                                             |
| `visit.ton`                           | X01 visit of 100 or more (not a bust)                                                   | thrower                                     | `score`, `darts`                                                                                                             |
| `bust`                                | X01 bust                                                                                | thrower                                     | `score` (0), `darts`                                                                                                         |
| `checkout`                            | X01 checkout                                                                            | thrower                                     | `score` (the checkout), `darts`, `leg`, `match`                                                                              |
| `leg.won`                             | A seat's (or team's) leg count goes up (X01, Cricket)                                   | the leg's thrower                           | `leg`                                                                                                                        |
| `turn`                                | The player who is up changes                                                            | the new player                              | none                                                                                                                         |
| `takeout.started`, `takeout.finished` | The board reports the takeout                                                           | the player up                               | none                                                                                                                         |
| `golf.hole`                           | A seat finishes a minigolf hole                                                         | that seat                                   | `hole`, `strokes`, `par`, `toPar`, `result` (`hole-in-one`, `albatross`, `eagle`, `birdie`, `par`, `bogey`, `double-bogey+`) |
| `game.finished`                       | The game ends finished                                                                  | the winner (none for a co-op loss or a tie) | `winner`, `places`                                                                                                           |
| `game.aborted`                        | The game ends aborted                                                                   | none                                        | none                                                                                                                         |

`game.finished` covers set and match wins, a finished minigolf course, Bob's 27, Killer and
every other mode. "My match win" is `game.finished` with the player filter set to Only me.

A dart correction does not fire `dart.thrown` again. A replay after a restart fires nothing:
the service keeps the last snapshot per game in memory, and the first snapshot it sees of a
game only fires `game.started` when the game has no darts yet.

### Payload

Every event is sent as one JSON envelope. The body template can include it whole
(`{{payload}}`) or pick fields.

```json
{
  "event": "visit.finished",
  "timestamp": "2026-12-26T20:14:03.120Z",
  "game": { "id": "<session id>", "mode": "x01", "modeName": "X01" },
  "board": { "id": "<board id>", "name": "Living room" },
  "player": { "seat": 1, "name": "Lena", "isYou": true },
  "data": { "score": 140, "darts": ["T20", "T20", "D10"], "bust": false }
}
```

`board` is the subject seat's board (else the game's), null in a game without one. `player` is
null for an event without a subject. Names are the display names of the game's seats, which the
owner already sees in that game. No user ids, emails, ratings or anything else from accounts.

**Other players' names** are sent only when the webhook's owner turns on _Include other players'
names_ (`others_names`, migration 119, off by default). Off, every seat but the owner's own is sent
as `Seat N`: in `player.name`, in `game.started`'s `players` and in `game.finished`'s `winner` and
`places`. Their darts and scores still go, since they are the events. The rule lives in one place,
`envelopeOf` in `backend/src/webhooks/service.ts`, which knows the owner. The editor says next to
the switch that a webhook sends every game's events, opponents' included.

### Variables

The template variables are the envelope flattened: `{{event}}`, `{{timestamp}}`, `{{game}}`
(session id), `{{mode}}`, `{{modeName}}`, `{{board}}` (name), `{{boardId}}`, `{{player}}`
(name), `{{seat}}` (1-based), `{{isYou}}`, `{{score}}`, `{{darts}}` (joined by spaces),
`{{dart}}`, `{{segment}}`, `{{number}}`, `{{multiplier}}`, `{{ring}}`, `{{bust}}`, `{{leg}}`,
`{{match}}`, `{{winner}}`, `{{hole}}`, `{{strokes}}`, `{{par}}`, `{{toPar}}`, `{{result}}`, and
`{{payload}}` (the whole envelope as JSON). The list lives in `backend/src/shared/webhooks/`, so
the server, the editor's insert menu and the preview read one table.

### Escaping

Rendering never builds the request by string concatenation of unchecked input.

- **JSON body.** A string value is replaced by its JSON string content, escaped (`"` becomes `\"`,
  control characters become `\uXXXX`), so `"text": "{{player}} hit {{score}}"` is always valid.
  A number or boolean becomes its literal, so `"score": {{score}}` works unquoted. A value the
  event lacks becomes `null`. `{{payload}}` is the envelope's JSON. A JSON template must parse
  after rendering with sample data, or saving fails ("Put text variables in quotes").
- **Form body.** Each value is `encodeURIComponent`-encoded.
- **Plain text.** Values as they are.
- **URL.** Values are `encodeURIComponent`-encoded wherever they appear.
- **Headers.** Values as they are, with CR and LF removed.

The renderer is about 40 lines of regex substitution. A mustache library would HTML-escape by
default and know nothing of JSON context, so it would not save code.

## Rules and conditions

A webhook has one event and a condition object. The model is a zod schema in
`backend/src/shared/webhooks/rules.ts`, shared by the server, the editor and (for slice 2's
types) the bridge messages.

```ts
type Conditions = {
  player: 'me' | 'any' | { seat: number } // the subject seat
  modes: GameId[] | null                   // null: every mode
  myBoard: boolean                         // only events on a board I own
  value: { field: NumericField; op: '>' | '>=' | '=' | '<=' | '<'; value: number } | null
}
```

`value.field` is one of the event's numeric fields (`score`, `darts`, `number`, `multiplier`,
`leg`, `strokes`, `toPar`, …); the event table decides which apply, and the editor shows only
those. The owner's example is event `visit.finished`, `score >= 140`, player Only me.

Matching is a pure function, `matches(webhook, event, ctx)`, tested per event.

**Whose games.** An event of a game reaches a webhook only when its owner plays a seat in that
game or owns one of its boards. This is checked on the server for every fire. Nothing else
leaves: a webhook never sees a game its owner isn't part of.

## A webhook

| Field             | Rules                                                                                                                                     |
| ----------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| name              | 1 to 60 characters                                                                                                                        |
| enabled           | switch                                                                                                                                    |
| event, conditions | above                                                                                                                                     |
| target            | `remote`, or `local` with a board the owner owns                                                                                          |
| method            | `POST` (default), `GET`, `PUT`, `PATCH`                                                                                                   |
| url               | `http` or `https`, at most 2048 characters, no user info                                                                                  |
| headers           | at most 10, token names, values at most 2 KB, never `Host`, `Content-Length`, `Content-Type`, `Transfer-Encoding`, `Connection`, `Cookie` |
| body type         | `json` (default), `form`, `text`, `none` (sets `Content-Type`)                                                                            |
| body              | template, at most 8 KB, rendered at most 16 KB                                                                                            |
| timeout           | 1 to 10 s remote, 1 to 5 s local (default 5 s and 3 s)                                                                                    |
| retries           | remote 0 to 2 extra tries, local 0 or 1                                                                                                   |
| cooldown          | 0 to 3600 s between fires                                                                                                                 |
| signing           | optional HMAC secret                                                                                                                      |

Limits: 20 webhooks per player (`WEBHOOK_LIMITS` in the shared module).

## Remote delivery

`backend/src/webhooks/remote.ts` sends with Node's `http`/`https`, no new HTTP client.

**SSRF guard.** The connection goes only to a public unicast address.

- The guard runs in the request's own `lookup` function, the one the socket connects with. It
  resolves every address, refuses the request when any of them is not public, and returns the
  checked address. The address that was checked is the address connected to, so DNS rebinding
  between a check and the connect cannot happen. An IP literal in the URL skips Node's lookup,
  so it is checked before the request starts.
- Refused ranges: everything `ipaddr.js` does not call `unicast`. That covers private (RFC 1918),
  loopback, link-local (and so `169.254.169.254`), CGNAT `100.64/10`, ULA `fc00::/7`,
  multicast, reserved, unspecified and benchmarking `198.18/15`. An IPv4-mapped IPv6 address is
  checked as IPv4; NAT64, 6to4 and Teredo addresses are refused outright.
- A self-hosted server can let its webhooks reach its own network with `WEBHOOKS_ALLOW_PRIVATE=1`
  (off by default). That is the operator's call, never the player's.
- Ports: 80, 443 and 1024 to 65535. Below 1024 only 80 and 443, so the server can't be pointed
  at SMTP, SSH or other services on public hosts.
- Redirects are never followed. A 3xx is a result like any other.
- `http` is allowed for public hosts; the editor warns that it is unencrypted.
- A total timeout (the webhook's, at most 10 s), a 16 KB request body cap, and a 16 KB read cap
  on the response (the log keeps the first 512 characters).

**Load.** At most 4 requests in flight per player and 32 in total; more wait their turn, up to 16
per player. Per player at most 60 fires a minute, 600 a minute over the server. A fire past a
minute's limit or a full queue is dropped and logged as `rate limited`. A cooldown skip is not logged (it would flood the log for "every
dart" webhooks).

**Retry.** A network error, a timeout, a 429 or a 5xx retries after 1 s and then 4 s, up to the
webhook's retries. Retries live in memory; a restart drops them.

**Failing.** 20 failed deliveries in a row pause the webhook (`paused_reason = 'failing'`,
enabled off). The list shows "Paused after 20 failures", and turning it on again clears the
count. Tests don't count.

**Signature.** With signing on, the server sends
`X-Dartcade-Signature: t=<unix seconds>,v1=<hex HMAC-SHA256 of "<t>.<body>">`, plus
`X-Dartcade-Event` and `X-Dartcade-Delivery` (a random id), and `User-Agent: Dartcade-Webhooks/1`.
The secret is made by the server (32 random bytes), shown once when it is made, and can be
rotated.

## Local delivery (slice 2)

The backend renders the request and the bridge sends it. The bridge holds no rules and no
templates.

Why the bridge stays dumb: the rules, the conditions and the template renderer exist once, in
TypeScript, and the bridge needs no copy kept in sync. A change to a webhook takes effect on the
next event. Secrets reach the bridge only inside one request, in memory, and are never written
or logged there. The events come through the backend in any case, so a fire never needs more
than the bridge being online.

**Protocol.** adbridge level 6. The backend sends
`webhook.send { id, method, url, headers, body, timeout_ms }` and the bridge answers
`webhook.result { id, status?, duration_ms, error?, excerpt? }`, through
`BridgeConnections.ask` like `vision.request`. Bridges below 6 never get it: the webhook's
delivery says "Update your bridge", and the editor shows the same hint on that board.

**The bridge's guard.** This is the boundary against a compromised backend using bridges as an
open proxy. The bridge refuses any destination that is not on the LAN, with no flag to allow it:
anyone who wants a public endpoint uses Remote.

- Allowed: RFC 1918, link-local (but never `169.254.169.254`), CGNAT `100.64/10` (Tailscale),
  ULA `fc00::/7`. Names resolve through the system resolver, so `.local` mDNS names and
  `homeassistant.lan` work.
- Loopback only with `DARTCADE_WEBHOOK_ALLOW_LOOPBACK=1`, like the WLED rule.
- The check runs in the dialer's `Control` hook, on the address actually connected to.
- No redirects (`CheckRedirect` returns the response), `http`/`https` only, timeout at most 5 s,
  16 KB request body, 4 KB response read.
- A queue of 32 with 2 workers. A full queue answers `bridge busy`. A request that waited more
  than 10 s in the queue is dropped as `expired`.
- One retry on a network error, after 500 ms, when the webhook asks for it.

**Offline.** A board whose bridge is offline records `bridge offline` at once. Nothing is
queued for later: a light flash a minute late is worse than none.

## Secrets

The repo has no encryption helper and no key management. Encrypting with an app key would add a
key every self-hoster must keep beside the database, and protects only against a database leak
that exposes much more anyway. So secrets are plain columns, handled as write-only:

- Header values and the signing secret are never returned by the API. A header comes back as
  `{ name, set: true }`; saving a header without a value keeps the stored one.
- The URL is returned to its owner (they need it to edit), but it is never written to logs or to
  the delivery log, because Home Assistant webhook URLs carry their secret in the path.
- The delivery log's response excerpt has every header value and the secret replaced by `•••`.
- Pino lines carry the webhook id, the event, the status and the time, never the URL, headers
  or body.

## Delivery log

Table `webhook_deliveries`: time, event, test or not, `remote`/`local`, status, ok, duration,
error, excerpt (512 characters, redacted). The 5-minute sweep keeps the last 50 per webhook and
nothing older than 30 days. The webhook row keeps `last_status`, `last_at`, `last_error` and the
failure count for the list.

## Data model

Migration `116_webhooks.sql` (the next free number at merge time). Two tables, `webhooks`
(owner, name, enabled, event, conditions JSONB, target, board id (set null when the board is
deleted), method, url, headers JSONB, body type, body, timeout, retries, cooldown, signing
secret, failure count, paused reason, last result) and `webhook_deliveries`. Both are deleted
with the account (foreign key cascade).

## API

All under `requireAuth` and the flag (404 while off), all owner-only (another player's id is a
404).

| Route                               | What                                                                                                                                                                                        |
| ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /api/webhooks`                 | The list, with each one's last result                                                                                                                                                       |
| `POST /api/webhooks`                | Create; answers the secret once when signing is on                                                                                                                                          |
| `PUT /api/webhooks/{id}`            | Save                                                                                                                                                                                        |
| `DELETE /api/webhooks/{id}`         | Delete                                                                                                                                                                                      |
| `POST /api/webhooks/{id}/duplicate` | Copy, with its stored header values                                                                                                                                                         |
| `POST /api/webhooks/{id}/secret`    | Make a new signing secret, answered once                                                                                                                                                    |
| `POST /api/webhooks/test`           | Send a sample event through the real path, for a saved webhook or the editor's unsaved form (with `id`, missing header values come from the saved one); answers status, time and an excerpt |
| `GET /api/webhooks/{id}/deliveries` | The last 50 deliveries                                                                                                                                                                      |

Test sends are rate limited (`RATE.strict`).

## Flag

`webhooks.enabled`, admins by default. Off: no route answers, nothing fires (checked for the
owner on every fire), the Settings section is hidden. Stored webhooks are kept.

## UI

Settings gets a Webhooks section (`#/settings/webhooks`), its components in
`lib/components/settings/webhooks/`.

- **List.** Each webhook as a row: name, the event in words ("A visit of 140 or more, only
  me"), Remote or Local with the board, the state (on, paused after failures, last result and
  when), an enable switch and a menu (Edit, Duplicate, Delete).
- **Empty state.** What webhooks do, the Home Assistant example, and buttons for the presets.
- **Editor.** A dialog (a full-height sheet on phones) with tabs Trigger, Request and Log:
  event and conditions, target, method and URL, headers, body type and template with an
  insert-variable menu and a live preview rendered from sample data, timeout, retries,
  cooldown, signing. Validation messages under each field, from the same shared schema the
  server checks. Send test shows the status, the time and the excerpt.
- **Presets** (slice 3): Home Assistant webhook, Home Assistant service call (REST API with a
  long-lived token), Generic JSON, Chat message (Discord or Slack style JSON, remote), WLED JSON
  API (local).
- Skeletons while loading (`loadingGate`), keyboard reachable, labelled fields.

## Privacy

The default privacy text gains a paragraph: events of your games go to the addresses you set
in Webhooks, from our server (Remote) or from your bridge (Local); nothing is sent until you
make one.

## Slices

Each is a PR against `main`, mergeable alone behind the flag.

1. This spec, the flag, the tables, the shared rules and renderer, event derivation, remote
   delivery, the delivery log, the API, and the Settings section with the editor, test and log.
2. Local delivery: adbridge level 6, `webhook.send`/`webhook.result`, the bridge's LAN-only
   sender, the board picker and the "Update your bridge" hint. Needs a bridge release later.
3. Presets, the docs-site page "Webhooks and Home Assistant", the privacy text, the
   screenshots and the AGENTS.md rows.

## Alternatives rejected

- **Rules on the bridge.** Pushing webhook definitions to the bridge and firing there would put
  a second rule engine in Go and keep secrets on the bridge for good. Rendering on the server
  keeps one engine.
- **Allowing public addresses from the bridge behind a flag.** It would make every bridge a
  potential proxy for whoever controls the backend. Remote covers public endpoints.
- **Following redirects with a re-check.** It adds a loop of checks for a case receivers rarely
  need. A 3xx is shown as the result instead.
- **Queueing fires while a bridge is offline.** A late light flash is worse than none.
- **Reusing the lights' triggers.** They drop events the lights don't need (each dart, takeout
  per seat) and are changed by the held lights PRs. The webhooks derive their own events from
  the shared `visitOutcome`.
