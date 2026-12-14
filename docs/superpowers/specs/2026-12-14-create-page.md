# Create page

The Create page is one place where a player makes missions, minigolf holes and minigolf courses,
finds what they made, and picks up what their friends shared. It is the way to bring the minigolf
editor to every player. The design is the `Create` and `Create-Phone` artboards of the Dartcade
Platform Design canvas.

## What exists before this

- **User minigolf courses** (`minigolf.userCourses.enabled`, admins by default): a player's own holes
  and courses, drafts and Publish with the same checks as official courses, visibility `private`
  (draft or unpublished) or `public`, per-player limits (`MINIGOLF_LIMITS`), Browse, Report and
  moderation, a hole copy (`copyOf`), the lobby picker's User courses, and account deletion. The
  editor is not made for phones and says so in a banner.
- **Missions** (`missions.enabled`, admins by default): the builder, visibility only me, friends or
  everyone, Duplicate (`?from=`), Report and moderation. A saved mission is live at once.

So opening the minigolf editor to every player is mostly a flag change, which the owner makes. The
Create page adds the entry point and the parts the artboards draw that do not exist yet.

## Decisions (owner, 2026-12-14)

1. A new flag `create.enabled`, admins first. The page shows each kind only while that kind's own
   flag is on, so turning Create on never turns on missions or user courses.
2. Golf courses and holes get a Friends visibility.
3. Missions get a real draft state: a `status` column, a draft is unlisted and nobody else can play
   it until it is saved for real.
4. The owner turns `minigolf.userCourses.enabled` and `missions.enabled` on for everyone himself.

## The pieces, in three PRs against main

Each PR stands on main alone. None depends on another.

| PR  | What                                                                                   | Migration        |
| --- | -------------------------------------------------------------------------------------- | ---------------- |
| P1  | The flag, the page, the nav entry, `GET /api/creations`                                | none             |
| P2  | Friends visibility for golf courses and holes; golf under Shared with you; Copy course | next free number |
| P3  | Mission drafts; the Drafts filter for missions; "not tested yet"                       | next free number |

## P1: the page

### API

`GET /api/creations` (`api/creations.ts`, schema `Creations`) answers 404 while `create.enabled` is
off for the user. Otherwise it returns:

- `missions`: the user's missions, as the Missions list's `MissionCard` (`listMissions(…, 'mine')`).
- `sharedMissions`: the friends' missions the user may see (`listMissions(…, 'friends')`).
- `holes`: the user's holes with `usedBy` (`listHoles` with an owner).
- `courses` and `coursePlays`: the user's courses and the games started on each (`ownedCourses`).

Missions are empty while `missions.enabled` is off for the user, holes and courses while
`minigolf.userCourses.enabled` is. An admin's new holes and courses are official (no owner), so an
admin's holes and courses are the official ones.

### One shape for three kinds

`lib/create/view.ts` turns each row into a `Creation`: kind, name, status (Draft, Only me, Friends,
Public, Official), the card's facts, the Continue line, whether it is unfinished, where Edit goes, what
Play does and its picture. The page lists, filters and sorts `Creation`s without asking which kind
each one is. A builder per kind (`missionCreation`, `holeCreation`, `courseCreation`) is the only
place that knows a kind's rules.

- A hole is Draft until published. After that it is Public when a public course of its owner uses
  it, else Only me. A player's course only uses the player's own holes, so the user's own courses
  are enough to tell.
- A hole or course is unfinished while it has never been published or has changes to publish. The
  unfinished ones are Continue where you left off (the newest two) and the Drafts filter.
- A hole's Continue line is its first Publish problem (`holeChecks`), else "ready".
- Play: a mission opens the start dialog, a hole opens the editor on Test putt (`?putt=1`), a
  published course opens Play with Minigolf on that course (`#/play?course=<id>`). An unpublished
  course has nothing to play.

### Page

`routes/Create.svelte` at `#/create`: the title, the three start cards (New mission opens the
builder; New hole and New course make one and open the editor), Continue where you left off, Your
creations with All, Missions, Holes, Courses and Drafts and a sort (Recently edited, Name), each card
with Edit, Play and More (Duplicate for missions and holes, Delete), and Shared with you with Make a
copy to edit. On a phone the start cards and the list are rows, Continue is left out (as on the
artboard), and a line says holes and courses are edited on a bigger screen.

Nav: Create after Tournaments in the side nav, in the tablet rail, and under Play in the phone menu.

### Not in P1

- Shared golf (P2: needs Friends visibility), Copy course (P2), the mission Draft chip and "not
  tested yet" (P3).
- The artboard's "41 players" on a mission is its play count ("41 plays"): distinct players are not
  counted anywhere yet.
- The course card says "copy one from the library" where the artboard says "any hole from the
  library": a player's course only takes the player's own holes.

## P2: Friends for golf

- `minigolf_courses.visibility` gains `friends`. A hole stays no more visible than its course.
- `canReadCourse` and `listCourses` follow the missions rule: the owner, admins, and friends for a
  friends course.
- Publish asks Only me (unlisted), Friends or Public.
- `GET /api/creations` adds the friends' courses and their holes to Shared with you; Make a copy to
  edit copies a course with copies of its holes (within the owner's limits).

## P3: mission drafts

- `missions.status` (`draft` or `saved`). A new mission and a copy start as a draft. A draft is
  listed only for its owner, can't be started by anyone else, and has no highscores.
- The builder keeps its work on the device as it goes (as today). Save draft stores it as a draft
  mission; Save makes it a mission. Test it first saves a new mission as a draft.
- "not tested yet" while the mission has no test run since its last change.
