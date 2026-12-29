# Seasons: level, XP and the rewards track per season

Status: proposed. Flag `progression.seasons.enabled` (admins by default).

## Goal

XP, level and the 50-level rewards track belong to a season. Everything built so far becomes
Season 1. When a season ends, level, XP and the track start over in the next season, with a new
reward set. Rewards a player unlocked stay theirs.

## Design artboards (scope floor)

From the Dartcade Platform Design canvas, page Progression and Profile:

| Artboard                              | What it shows about seasons                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| ------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Note `season-spec` (Progression page) | The rules: progression is per season; everything designed so far is Season 1, Opening season, 1 Oct 2026 to 31 Mar 2027, 23:59; Progress has a season strip (start, end, days left); per season: level, XP, the 50-level track, season points from official tournaments; at the end level, XP and the track start over in Season 2; unlocked titles, frames, pictures and badges stay; day streak and challenges carry on; staff screens show the current season. |
| `Progress.dc.html`                    | Season strip on top: SEASON 1, Opening season, Started 1 Oct 2026, Ends 31 Mar 2027 · 23:59, "Level, XP and the rewards track start over in Season 2. Everything you unlocked stays yours.", 93 days left. The level card reads Season level, 5,420 XP this season. The side nav's account card reads Level 14 · Season 1 · ends 31 Mar 2027.                                                                                                                     |
| `Mobile-Progress.dc.html`             | The same strip and card on a phone; the top bar reads Season 1 · ends 31 Mar 2027.                                                                                                                                                                                                                                                                                                                                                                                |
| `Rewards.dc.html`                     | Header Progress · Season 1, title Season 1 rewards, the same season strip, "Season level · n of 50 unlocked".                                                                                                                                                                                                                                                                                                                                                     |
| `Rewards-Details.dc.html`             | The same page with a level's details modal open.                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `Profile-Customise.dc.html`           | The Holo picture's unlock line reads "Season 1 reward".                                                                                                                                                                                                                                                                                                                                                                                                           |
| `Admin-Tournament-Edit.dc.html`       | Prizes and season points per place range (tournaments, see open question 4).                                                                                                                                                                                                                                                                                                                                                                                      |

Profile, profile popup, Home and the other Customise artboards show a level but nothing
season-specific: the level shown there is the current season's.

## What carries over

| Thing                                                           | At a season change                                                                    |
| --------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| XP, level                                                       | Start at 0 / level 1 in the new season. The old season's final level and XP are kept. |
| Rewards track                                                   | The new season's track. Old season's track rewards can no longer be earned.           |
| Unlocked rewards (any source)                                   | Kept and wearable forever.                                                            |
| Day streak, freezes, streak rewards                             | Unchanged, they carry on.                                                             |
| Challenges, missions, mission sets, achievements, ranked, stats | Unchanged.                                                                            |
| Daily XP caps                                                   | Unchanged: they count by the player's local day, across a season change.              |

## Data model

### Seasons

```sql
CREATE TABLE seasons (
  id         INT PRIMARY KEY,           -- the season's number: 1, 2, ...
  name       TEXT NOT NULL,             -- 'Opening season'
  track      TEXT NOT NULL,             -- a track id from shared/seasons.ts
  starts_at  TIMESTAMPTZ NOT NULL UNIQUE,
  ends_at    TIMESTAMPTZ NOT NULL,      -- the planned end, shown to players
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
```

- **The current season** at instant `t` is the season with the latest `starts_at <= t`. Before the
  first season's start it is the first season. So seasons never overlap and there is never a gap:
  a season runs until the next one starts.
- **`ends_at` is the plan, not a cut-off.** If it passes and no next season is scheduled, the season
  keeps running (players keep earning; the strip says "Ending soon" instead of a countdown) and the
  admin page lists it under Needs attention. No XP is ever paid into nothing (open question 1).
- A season's status is derived, never stored: `scheduled` (starts in the future), `current`, `past`.

### Tracks live in code

A track is a list of levels and the perk ids each unlocks. Reward art ships in code
(`lib/assets/finishes/`, `CARD_COLORS`, frames), so a track can only name perks that exist in code;
the admin page picks a track for a season, it doesn't build one (open question 2).

```ts
// backend/src/shared/seasons.ts
export type TrackId = 'season-1'
export const TRACKS: Record<TrackId, { name: string; levels: readonly { level: number; perks: readonly string[] }[] }>
```

`Unlock` in `shared/progression.ts` changes:

- `{ level: n }` becomes `{ track: 'season-1', level: n }`. `TRACKS` is built from `PERKS` (one source of truth).
- Every track's level 1 (Rookie, plain banner, Dartcade colours, no frame, the basic pictures, ...)
  is held by every account in every season (`FREE_PERKS`).
- Holo's placeholder `{ challenge: 'Season 1 reward' }` stays a placeholder (open question 3).
- `unlockText` gives 'Level 14' for the current season's track and 'Season 1 · level 14' for another.
- `levelPerks(level)` becomes `trackPerks(track, level)`; `nextLevelPerk` takes the track.
- Built in https://github.com/W3D3/dartcade/pull/997 (slice 1).

### XP per season

- `xp_ledger.season_id INT NOT NULL REFERENCES seasons(id)`: written on every insert from the
  current season at the row's `created_at` (the payment time, so a game started before the change
  and finished after pays the new season). Index `(user_id, season_id)`.
- `season_progress (user_id, season_id, xp, level, updated_at, PRIMARY KEY (user_id, season_id))`
  replaces `user_progress.xp_total` and `user_progress.level`, which are dropped. Like them it is a
  cache, rebuilt from the ledger. `user_progress` keeps the streak columns.
- The level curve (`levelOf`, `levelCost`) is unchanged and applies to the season's XP.

### Owned rewards

`unlockedPerks` today adds the perks the account's current level reaches, read live from
`xp_total`. It becomes: the `user_unlocks` rows, plus the `start` perks, plus, for every
`season_progress` row, the perks that season's track has up to that level, plus the streak perks.
Because every season's progress row is kept, a past season's rewards stay held without a job that
writes rows at season end. `unlock()` keeps writing rows when a level is reached, as today.

## Migration (115, `115_seasons.sql`)

One transaction, idempotent through `IF NOT EXISTS` and `ON CONFLICT`:

1. Create `seasons`; insert Season 1 (`id 1`, 'Opening season', track `season-1`,
   `2026-10-01T00:00Z` to `2027-03-31T23:59:59Z`, see open question 5) `ON CONFLICT DO NOTHING`.
2. Add `xp_ledger.season_id` with default 1, then drop the default (so new code must name it).
3. Create `season_progress`; fill it from `user_progress` (`xp_total`, `level`) for season 1.
4. Drop `user_progress.xp_total` and `level`. The copy runs in the same transaction; the
   migration test proves it (the runner splits files on `;`, so no `DO` check block).

No XP, level or reward is lost: every existing ledger row is Season 1, every total moves to Season 1,
every `user_unlocks` row stays, and the level perks they reach are still derived from the Season 1
row. Test in `db/migrations.test.ts` style with real data: a user with game, daily, milestone,
challenge, admin, tournament and mission rows, unlocks by level, streak and an event, a supporter
grant; after the migration the totals, level and `unlockedPerks` are what they were.

## Rules

- **Paying XP** (`insertAwards`, `creditXp`, `addXp`): each looks up the season at its `at` and
  writes `season_id`, adds to that season's `season_progress`, and unlocks the perks the new level
  reaches on that season's track. `levelBefore`/`levelAfter` in the `xp.gained` push are season levels.
- **Taking XP back** (`revokeGameXp`): recomputes the progress of each `(user, season)` the removed
  rows belonged to. A past season's level can drop; rewards whose row was written stay (as today).
- **Admin Give XP**: pays the current season.
- **Season change**: nothing runs. The next payment after the new season's `starts_at` lands in it;
  readers ask for the current season. No sweep, no job, nothing to retry (the brief asked for one in
  the 5-minute sweep; it is not needed because the current season is a function of time).

## Flag

`progression.seasons.enabled`, admins by default, in `FLAG_META` and the flags test list.

- The data is season-aware from the migration on, for everyone. While only Season 1 exists, which
  is open-ended in effect, every rule gives the same numbers as today: same XP, same level, same rewards.
- The flag switches only what the UI shows: the season strip, "Season level", "XP this season",
  "Season 1 rewards", the account card's season line, Season · level in unlock texts, and the
  admin Seasons page.
- Scheduling Season 2 changes levels for everyone, flag or not. The admin page refuses to schedule a
  season while the flag is not on for everyone (open question 6).

## API (`schema/api-v1.yaml`, `npm run gen:api`)

- `Season`: `{ id, name, track, startsAt, endsAt, status }`.
- `GET /api/progress/me` adds `season: Season` (current); `xp` and `level` are the season's.
  Profiles (`GET /api/users/{id}/profile`) are the same: the current season's level.
- The Rewards page builds the track on the client from `$shared` (`lib/progress/track.ts`), so it
  reads the current season's `track` id from `season` and calls `TRACKS[track]`; unlock texts follow
  the rules above. No new route.
- Admin, behind `requireAdmin`: `GET /api/admin/seasons`, `POST /api/admin/seasons` (create a
  scheduled one), `PATCH /api/admin/seasons/{id}` (name and `endsAt` any time; `startsAt` and
  `track` only while scheduled), `POST /api/admin/seasons/{id}/start` (sets `startsAt` to now, which
  ends the current one), `DELETE` only while scheduled. Each writes an `admin_audit` row
  `season.create` / `season.update` / `season.start` / `season.delete`. Checks: a start after the
  current season's start, `endsAt` after `startsAt`, a known track, the next number.

## UI (per artboard)

- **Progress** (desktop, phone): the season strip on top (number, name, started, ends with time,
  the start-over line, days left; Ending soon past the planned end), the level card's Season level
  and XP this season.
- **Rewards** and its details modal: Progress · Season n, Season n rewards, the strip, "Season
  level · n of 50 unlocked". Rewards of a past season's track that you hold show in Customise, not here.
- **Account card** (side nav, rail tooltip, phone top bar): Level n · Season n · ends date.
- **Customise**: unlock lines per the rules (Level 14, Season 1 · level 14, Season 1 reward).
- **Admin Seasons page** `#/admin/seasons` (hub card in Operations): the current season (Season 1 ·
  until 31 Mar 2027), scheduled and past seasons with their dates, track and players who reached
  each level band; New season (number, name, track, start, end, a preview of the track); Start now;
  Edit; Delete a scheduled one. No artboard exists for it: it follows the admin pages' patterns
  (Admin-Missions) and the note's "staff screens show the current season".
- **Admin cosmetics** `#/admin/cosmetics`: each reward's track and level, or how else it unlocks.
- **Admin users**: level shows as Season n · level n.

## Edge cases

- **Midnight**: `starts_at` is an instant. The admin form takes a date and time in Europe/Vienna by
  default (open question 5). Day streaks and daily caps keep using the player's local day.
- **A game across the change**: paid to the season of the moment it is paid.
- **Invalidating an old game**: its XP leaves the season it was paid in.
- **A new account in Season 2**: holds the `start` perks; Season 1's track rewards stay out of reach.
- **Account deletion**: `season_progress` rows cascade with the user.

## Official missions (asked alongside)

Official missions (owner null) already pay first-completion XP by difficulty like other players'
missions: `missionReward` in `backend/src/missions/rewards.ts` only refuses an author's own,
private, test runs and the daily cap, and `missions/rewards.test.ts` checks the official case. The
daily and weekly sets pay the slot XP and set bonus whoever made the mission (`missions/sets.ts`).
Slice 1 adds a service-level test that an official mission's completion writes its ledger row.

## Slices (each mergeable alone behind the flag)

1. Data model, migration 115, `shared/seasons.ts`, season-aware payment, revoke and owned
   rewards; tests (season-scoped XP and level, the change at `starts_at`, unlocks per track,
   permanence, migration of real rows, official mission XP).
2. API and the Progress, Rewards, account card and Customise screens per the artboards; DOM tests,
   e2e with the flag on for the user through `#/admin/flags`, screenshots `docs/seasons/`.
3. Admin Seasons page, the cosmetics page's track column, admin users' season level.
4. Docs site (progression pages) and AGENTS.md.

## Open questions for the owner

1. **Planned end passes with no Season 2**: the default keeps Season 1 running (Ending soon) so no
   XP is lost. The alternative ends it hard and pays no XP until the next season starts.
2. **Tracks in code**: Season 2's rewards need a code PR with their art anyway, so the admin picks
   a track from code. Do you want a runtime track editor (pick perks per level) instead?
3. **Holo, "Season 1 reward"**: what earns it? A proposal: reaching level 50 in Season 1, or
   playing in Season 1 at all (given at the start of Season 2). Today nothing does.
4. **Season points from official tournaments** are on the note and the tournament artboard, but
   tournaments v1 has no season points (#596 Q2). Leave them out of this work?
5. **Season 1's dates and time zone**: 1 Oct 2026 to 31 Mar 2027, 23:59 in UTC or in Vienna?
   XP earned before 1 Oct 2026 also counts for Season 1.
6. **Rollout**: Season 2 resets everyone's level, so it can only be scheduled once the flag is on
   for everyone. Fine?
7. **Past seasons on the profile** ("Season 1: level 34"): no artboard shows it. The data is kept;
   build it later with a design, or now?
