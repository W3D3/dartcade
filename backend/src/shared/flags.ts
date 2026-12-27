// What the admin flags page shows for each flag, and the type of a flag key. Plain data, so the SPA
// imports FlagKey too; the evaluation rules are in flags/definitions.ts.
import { PRESETS } from './defuse.js'
import { ACCEPT_SECONDS, RESERVE_SECONDS, VISIT_SECONDS } from './ranked.js'

/** The defaults of the lobby.idleMinutes.* flags: minutes of inactivity before a lobby closes. */
export const LOBBY_IDLE_SOLO_MINUTES = 10
export const LOBBY_IDLE_SHARED_MINUTES = 20

/** What the admin flags page shows for one flag (schema/api-v1.yaml, api/adminFlags.ts): who an
 *  on/off flag is on for by default, or a number flag's range and code default. */
export type FlagMeta =
  | { kind: 'boolean'; description: string; defaultRule: 'admins' | 'moderators' | 'nobody' | 'everyone' }
  | { kind: 'number'; description: string; range: [number, number]; defaultNumber: number }

export const FLAG_META = {
  'home.enabled': {
    kind: 'boolean',
    description: 'Makes Home the landing page. Off shows the Play page at the root instead.',
    defaultRule: 'everyone',
  },
  'tournaments.enabled': {
    kind: 'boolean',
    description: 'Turns on tournaments: the Tournaments page and its API. Off, the nav item is dimmed and the API answers 404.',
    defaultRule: 'admins',
  },
  'tournaments.community.enabled': {
    kind: 'boolean',
    description:
      'Lets a player create community tournaments (on top of tournaments.enabled). Official tournaments are planned by admins either way.',
    defaultRule: 'moderators',
  },
  'gamemode.minigolf.enabled': {
    kind: 'boolean',
    description: 'Shows Minigolf on the Play page, so players can start Minigolf games.',
    defaultRule: 'everyone',
  },
  'minigolf.userCourses.enabled': {
    kind: 'boolean',
    description: 'Lets players make, publish and play their own Minigolf courses (on top of the Minigolf game mode).',
    defaultRule: 'admins',
  },
  'minigolf.ratings.enabled': {
    kind: 'boolean',
    description:
      'Lets players rate a Minigolf course (1 to 5 stars) once they finished a game on it, and shows the average on course cards and to its author.',
    defaultRule: 'admins',
  },
  'gamemode.p121.enabled': {
    kind: 'boolean',
    description: 'Shows 121, the checkout drill, on the Play page.',
    defaultRule: 'everyone',
  },
  'gamemode.catch40.enabled': {
    kind: 'boolean',
    description: "Shows Catch 40, John Part's checkout routine (61 to 100), on the Play page.",
    defaultRule: 'admins',
  },
  'gamemode.hilo.enabled': {
    kind: 'boolean',
    description: 'Shows Higher Lower on the Play page.',
    defaultRule: 'everyone',
  },
  'gamemode.cricket.enabled': {
    kind: 'boolean',
    description: 'Shows Cricket on the Play page.',
    defaultRule: 'everyone',
  },
  'gamemode.shanghai.enabled': {
    kind: 'boolean',
    description: 'Shows Shanghai on the Play page.',
    defaultRule: 'admins',
  },
  'gamemode.bobs27.enabled': {
    kind: 'boolean',
    description:
      "Shows Bob's 27 on the Play page: the doubles routine from 27 points, D1 to D20 and the bull. Off, no Bob's 27 game can start.",
    defaultRule: 'admins',
  },
  'gamemode.soccer.enabled': {
    kind: 'boolean',
    description:
      'Shows Dart Soccer on the Play page: two players or teams, a bull wins the ball and every double with it is a goal. Off, no Dart Soccer game can start.',
    defaultRule: 'admins',
  },
  'gamemode.killer.enabled': {
    kind: 'boolean',
    description:
      'Shows Killer on the Play page: a party game where everyone owns a number, becomes a killer on their own double and takes the others’ lives. Off, no Killer game can start.',
    defaultRule: 'nobody',
  },
  'gamemode.defuse.enabled': {
    kind: 'boolean',
    description:
      'Shows Bomb Defusal on the Play page: a co-op bomb whose wires are cut in order by checking out each one in a visit before the clock runs out. Off, no Bomb Defusal game can start.',
    defaultRule: 'nobody',
  },
  'defuse.time.easy': {
    kind: 'number',
    description:
      'The time on the clock of a new Bomb Defusal game on Easy, in seconds (a multiple of 15). Games already started keep theirs. A value that is out of range or not a multiple of 15 plays the default.',
    range: [60, 600],
    defaultNumber: PRESETS.easy.timeS,
  },
  'defuse.time.normal': {
    kind: 'number',
    description:
      'The time on the clock of a new Bomb Defusal game on Normal, in seconds (a multiple of 15). Games already started keep theirs. A value that is out of range or not a multiple of 15 plays the default.',
    range: [60, 600],
    defaultNumber: PRESETS.normal.timeS,
  },
  'defuse.time.medium': {
    kind: 'number',
    description:
      'The time on the clock of a new Bomb Defusal game on Medium, in seconds (a multiple of 15). Games already started keep theirs. A value that is out of range or not a multiple of 15 plays the default.',
    range: [60, 600],
    defaultNumber: PRESETS.medium.timeS,
  },
  'defuse.time.hard': {
    kind: 'number',
    description:
      'The time on the clock of a new Bomb Defusal game on Hard, in seconds (a multiple of 15). Games already started keep theirs. A value that is out of range or not a multiple of 15 plays the default.',
    range: [60, 600],
    defaultNumber: PRESETS.hard.timeS,
  },
  'defuse.time.extreme': {
    kind: 'number',
    description:
      'The time on the clock of a new Bomb Defusal game on Extreme, in seconds (a multiple of 15). Games already started keep theirs. A value that is out of range or not a multiple of 15 plays the default.',
    range: [60, 600],
    defaultNumber: PRESETS.extreme.timeS,
  },
  'gamemode.dungeon.enabled': {
    kind: 'boolean',
    description:
      'Shows Dungeons & Darts on the Play page: a co-op roguelike where the party throws to fight its way up to a boss. Off, no Dungeons & Darts game can start.',
    defaultRule: 'admins',
  },
  'missions.enabled': {
    kind: 'boolean',
    description:
      'Turns on missions: practice goals made of steps that players build, share and race each other on. Off, the missions API answers 404 and no mission game can start.',
    defaultRule: 'admins',
  },
  'missions.sets.enabled': {
    kind: 'boolean',
    description:
      'Shows the daily and weekly mission sets on the Missions page (needs Missions on): an Easy, Medium and Hard mission every day and every week, scheduled by admins at Admin › Daily & weekly. Off, the account’s games clear no slot and pay no set XP.',
    defaultRule: 'admins',
  },
  'create.enabled': {
    kind: 'boolean',
    description:
      'Shows the Create page: start a new mission, minigolf hole or course, and find your own and your friends’ creations. Each kind shows only while its own flag is on (Missions, user Minigolf courses).',
    defaultRule: 'admins',
  },
  'auth.passkeys.enabled': {
    kind: 'boolean',
    description: 'Lets players add passkeys to their account, sign in with one and confirm account deletion with one.',
    defaultRule: 'everyone',
  },
  'matchmaking.enabled': {
    kind: 'boolean',
    description: 'Turns on ranked play: the Matchmaking page, ratings and ranks.',
    defaultRule: 'admins',
  },
  'achievements.enabled': {
    kind: 'boolean',
    description:
      'Turns on achievements: badges with tiers counted from finished games, their XP, the unlock push, the showcase and the profile tab. Counting runs for everyone; this gates what is paid and shown.',
    defaultRule: 'admins',
  },
  'guestClaims.enabled': {
    kind: 'boolean',
    description:
      'Lets the host of a finished game ask a friend to take over a guest seat (Claim guests on the match details), and the friend answer on Invites. Both need it: off, the API answers 404 and the invite is not shown.',
    defaultRule: 'admins',
  },
  'chat.friends.enabled': {
    kind: 'boolean',
    description:
      'Chat between friends: the Chats page, its tab in the friends drawer, the unread badge, message toasts, lobby invites and shared games in the chat, the Settings switch. Both friends need it: off, their chat answers 404 and nothing is pushed. Lobby and match chat are chat.ingame.enabled.',
    defaultRule: 'admins',
  },
  'chat.ingame.enabled': {
    kind: 'boolean',
    description:
      'Chat in a lobby and during a match: the lobby chat and the match Chat button. Each person needs it to read or write there; it works without chat.friends.enabled. Blocking, reports and moderation work whenever either chat flag is on.',
    defaultRule: 'admins',
  },
  'support.badge.enabled': {
    kind: 'boolean',
    description:
      'The Supporter badge, a thank-you for a donation (no price, nothing in a game): the Badge tab on Customise for those who hold it, and wearing it. Off, nobody can put it on; one already worn still shows. Admins give and take it back on the Users page either way.',
    defaultRule: 'admins',
  },
  'winsounds.enabled': {
    kind: 'boolean',
    description:
      'Win sounds: the sound that plays when a leg or a match is won, the player’s own MP3 uploads and their Settings › Sounds card and drawer switch. Off, no win sound plays, the controls are hidden and the win-sound API answers 404. Uploads are kept.',
    defaultRule: 'admins',
  },
  'webhooks.enabled': {
    kind: 'boolean',
    description:
      'Webhooks: a player’s own requests sent on game events to addresses they choose, from the server or their board’s bridge, and the Settings › Webhooks section. Off, nothing is sent, the section is hidden and the webhook API answers 404. Saved webhooks are kept.',
    defaultRule: 'admins',
  },
  'lobby.handicap.enabled': {
    kind: 'boolean',
    description:
      "Lets a lobby's host give one player of an X01 singles game their own start score, check-in or check-out (the cog on a player's row). Checked for the host when they set one. A handicapped game shows in history but counts for no stats, records, XP, challenges or achievements.",
    defaultRule: 'admins',
  },
  'progression.enabled': {
    kind: 'boolean',
    description:
      'Turns on progression: XP and levels, the Progress page, the XP chip on the win screen, day streaks, challenges and profile cosmetics.',
    defaultRule: 'everyone',
  },
  'progression.manualDarts': {
    kind: 'boolean',
    description:
      'Lets typed-in darts count towards dart challenges (doubles, trebles, checkouts) for testing without a board. Dart XP still ignores them.',
    defaultRule: 'nobody',
  },
  'progression.seasons.enabled': {
    kind: 'boolean',
    description:
      'Shows seasons: the season strip on Progress and Rewards, Season level and XP this season, the season on the account card, and the admin Seasons page. XP and levels count per season for everyone either way; while only Season 1 exists that changes nothing.',
    defaultRule: 'admins',
  },
  'sounds.anyPack': {
    kind: 'boolean',
    description: 'Lets a player pick any sound pack in Settings → Sounds to play for every dart, not only the ones they unlocked.',
    defaultRule: 'admins',
  },
  'lights.enabled': {
    kind: 'boolean',
    description: 'Shows Settings → Lights, so players can pair WLED devices and drive them from games.',
    defaultRule: 'admins',
  },
  'detection.collect.enabled': {
    kind: 'boolean',
    description:
      "Keeps a Dartcade Vision camera board's own frames of each dart as training data, on boards whose owner has it on (and boards.vision.enabled). For Board Manager boards it only shows the board setting, the stills themselves also need detection.collect.boardmanager.enabled. Off stops collecting at once.",
    defaultRule: 'everyone',
  },
  'detection.collect.boardmanager.enabled': {
    kind: 'boolean',
    description:
      "Keeps each Board Manager board's camera darts (before and after stills) as training data for the dart detection model, on boards whose owner has it on (also needs detection.collect.enabled). Off (the default) stores nothing from Board Manager boards, whatever a board's own setting; Vision camera boards and already stored samples are unaffected.",
    defaultRule: 'nobody',
  },
  'coach.enabled': {
    kind: 'boolean',
    description:
      "Shows the Coach: a review of a finished X01 game's darts on its details page, and the Coach page listing the games it can review.",
    defaultRule: 'admins',
  },
  'coach.live.enabled': {
    kind: 'boolean',
    description:
      'Shows the live coach beside a solo X01 game (double out): the best aims for the next dart, how each dart of the visit is classed, and the grade of the last visit.',
    defaultRule: 'nobody',
  },
  'coach.debug.enabled': {
    kind: 'boolean',
    description: "Shows the coach's probabilities and model numbers on the leg review and live panel, for checking the model.",
    defaultRule: 'nobody',
  },
  'stats.enabled': {
    kind: 'boolean',
    description:
      'Shows the Stats page: your X01 averages, scoring and checkouts over your last legs or days, compared with the same range before.',
    defaultRule: 'everyone',
  },
  'bigscreen.enabled': {
    kind: 'boolean',
    description: "Big screen: a view-only game display that follows a board, optionally on the bridge machine's screen",
    defaultRule: 'admins',
  },
  'boards.vision.enabled': {
    kind: 'boolean',
    description:
      "Boards scored by the bridge's own cameras: the board's source (Board Manager or cameras), calibrating the cameras in the board's settings, and the cameras' health under the camera tiles. Checked on every source and calibration route.",
    defaultRule: 'admins',
  },
  'bridge.channels.enabled': {
    kind: 'boolean',
    description:
      "Bridge release channels: a board's owner picks Stable or Early access (also GitHub pre-releases) for its Update bridge. Without the flag every board is offered Stable, whatever it picked.",
    defaultRule: 'admins',
  },
  'boards.sharing.enabled': {
    kind: 'boolean',
    description:
      "Board sharing: a board's owner lets friends play on it (the Shared with card in the board's settings), and a friend picks a board shared with them for a lobby seat and, while playing at it, starts, stops, resets and calibrates it. They never manage it. Checked for whoever shares or uses the board.",
    defaultRule: 'admins',
  },
  'watch.enabled': {
    kind: 'boolean',
    description: "Watch: friends can watch each other's running games, view only, from the Friends page or Home.",
    defaultRule: 'admins',
  },
  'caller.autodartsImport': {
    kind: 'boolean',
    description: "Lets players import Autodarts' caller voices in Settings → Caller.",
    defaultRule: 'admins',
  },
  'caller.packDetails': {
    kind: 'boolean',
    description:
      'Adds a Details button to each imported voice pack in Settings → Caller: every sound the caller can use, with a preview of each one the pack has.',
    defaultRule: 'admins',
  },
  'avatar.upload.enabled': {
    kind: 'boolean',
    description: 'Lets players upload a photo as their avatar through the API. There is no UI for it for now.',
    defaultRule: 'admins',
  },
  'matchmaking.manualEntry': {
    kind: 'boolean',
    description: 'Lets ranked players enter darts by hand. Off: the server rejects hand-entered darts in ranked games.',
    defaultRule: 'everyone',
  },
  'matchmaking.visitSeconds': {
    kind: 'number',
    description: 'How long a ranked player has for each visit, in seconds.',
    range: [10, 300],
    defaultNumber: VISIT_SECONDS,
  },
  'matchmaking.acceptSeconds': {
    kind: 'number',
    description: 'How long both sides of a found ranked match have to accept it, in seconds.',
    range: [10, 300],
    defaultNumber: ACCEPT_SECONDS,
  },
  'matchmaking.reserveSeconds': {
    kind: 'number',
    description: 'Extra time each ranked player can use up across a match when visits run over, in seconds.',
    range: [0, 900],
    defaultNumber: RESERVE_SECONDS,
  },
  'lobby.idleMinutes.solo': {
    kind: 'number',
    description:
      'Minutes without activity after which a lobby with one real player (guests and bots do not count) closes by itself. A running game counts as idle only once it has had no dart, correction or bull-off step for this long (the game is then aborted); ranked games are never closed this way.',
    range: [1, 1440],
    defaultNumber: LOBBY_IDLE_SOLO_MINUTES,
  },
  'lobby.idleMinutes.shared': {
    kind: 'number',
    description:
      'Minutes without activity after which a lobby with more than one real player (guests and bots do not count) closes by itself. A running game counts as idle only once it has had no dart, correction or bull-off step for this long (the game is then aborted); ranked games are never closed this way.',
    range: [1, 1440],
    defaultNumber: LOBBY_IDLE_SHARED_MINUTES,
  },
} satisfies Record<string, FlagMeta>

/** Every flag key; the flag lookups take only these. */
export type FlagKey = keyof typeof FLAG_META
