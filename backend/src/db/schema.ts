import type { ColumnType, Generated, RawBuilder } from 'kysely'
import type { BotSpeed } from '../shared/botLevels.js'
import type { Handicap } from '../shared/handicap.js'
import type { components } from '../schema/api.js'
import type { EffectChange, Rule, SegmentMode } from '../shared/lights/types.js'
import type { LegReview } from '../shared/coach/review.js'
import type { MatchOutcome, MatchStatus, TournamentStatus } from '../shared/tournaments/state.js'
import type { Prize } from '../shared/tournaments/prizes.js'
import type { TournamentPlay, TournamentVisibility } from '../shared/tournaments/setup.js'
import type { BridgeHelloData } from '../schema/types.js'
import type { RankedRules } from '../session/rankedClock.js'
import type { RankedEntry } from '../session/types.js'
import type { WebhookEventKind } from '../shared/webhooks/events.js'
import type { BodyType, Conditions, METHODS } from '../shared/webhooks/rules.js'
import type { Donation } from '../supporters/provider.js'

type BigScreenMode = components['schemas']['BigScreenMode']
type BridgeDiagnostics = components['schemas']['BridgeDiagnostics']

// Column names match better-auth's camelCase schema
export interface UserTable {
  id: string
  name: string
  email: string
  emailVerified: boolean
  image: string | null
  createdAt: ColumnType<Date, never, never>
  updatedAt: ColumnType<Date, never, never>
  /** Broke the name rules or duplicated an older name when names became unique (migration 013): pick a new one. */
  name_needs_change: ColumnType<boolean, boolean | undefined, boolean>
  /** Last rename by the user; null until a rename that counts against the cooldown. */
  name_changed_at: ColumnType<Date | null, Date | null | undefined, Date | null>
  /** Friends see this user as offline (migration 016). */
  invisible: ColumnType<boolean, boolean | undefined, boolean>
  /** Who sees when this user was last online (migration 050). */
  show_last_online: ColumnType<'friends' | 'nobody', 'friends' | 'nobody' | undefined, 'friends' | 'nobody'>
  /** Who sees this user's friends list (migration 050). */
  friends_visibility: ColumnType<'friends' | 'me', 'friends' | 'me' | undefined, 'friends' | 'me'>
  /** Friend search finds this user by partial name or email (migration 050). */
  discoverable: ColumnType<boolean, boolean | undefined, boolean>
  last_seen_at: ColumnType<Date | null, Date | null | undefined, Date | null>
  /** Account-wide preferences, only the ones set (migration 022; API schema Preferences). */
  preferences: ColumnType<components['schemas']['Preferences'], never, RawBuilder<unknown>>
  /** better-auth admin plugin (migration 019): 'admin', 'user' or null. */
  role: ColumnType<string | null, string | null | undefined, string | null>
  banned: ColumnType<boolean | null, boolean | undefined, boolean>
  banReason: string | null
  banExpires: Date | null
  /** Set on every sign-in (databaseHooks.session.create.after, auth/index.ts; migration 026); null until then. */
  last_login_at: Date | null
  /** When sign-up's acceptTerms was accepted; null for accounts from before it (migration 028). */
  terms_accepted_at: ColumnType<Date | null, Date | null | undefined, Date | null>
  /** 'preset' (the Dartcade mark, default for new accounts), 'none' (bare initials), or an uploaded photo (migration 039). */
  avatar_kind: ColumnType<'none' | 'preset' | 'upload', 'none' | 'preset' | 'upload' | undefined, 'none' | 'preset' | 'upload'>
  /** The preset's foreground finish (shared/avatarFinishes.ts; migration 038). */
  avatar_preset: string | null
  /** The preset's background finish, picked independently of the foreground (migration 038). */
  avatar_background: string | null
  avatar_image: Buffer | null
  avatar_content_type: string | null
  avatar_version: ColumnType<number, number | undefined, number>
  /** ISO 3166-1 alpha-2 code shown next to the name; null for none (migration 044). */
  country: ColumnType<string | null, string | null | undefined, string | null>
  /** Friends may message this user (migration 086). */
  chat_messages: ColumnType<boolean, boolean | undefined, boolean>
}

export interface BoardsTable {
  id: string
  owner_user_id: string
  name: string
  token_hash: string
  hardware_id: string | null
  created_at: ColumnType<Date, never, never>
  /** Lights master switch for this board (migration 027). */
  lights_enabled: ColumnType<boolean, boolean | undefined, boolean>
  /** The seat colours of the board's light profile (written as JSON); null: the built-in ones (migration 061). */
  light_seat_colors: ColumnType<string[] | null, string | null | undefined, string | null>
  /** What the board changed of the built-in light profile's effects, by `ruleKey` (migrations 065, 105); null: as shipped. */
  light_effect_overrides: ColumnType<Record<string, EffectChange> | null, string | null | undefined, RawBuilder<unknown> | string | null>
  /** Reset the board after a light effect that asks for it (migration 105). */
  light_reset: ColumnType<boolean, boolean | undefined, boolean>
  /** The light profile the board uses (migration 063); null: the built-in one. */
  light_profile_id: string | null
  /** Start the board's stopped Board Manager session with a lobby game (migration 042). */
  auto_start: ColumnType<boolean, boolean | undefined, boolean>
  /** Reset the board when a player presses Next player (migration 051). */
  reset_on_next: ColumnType<boolean, boolean | undefined, boolean>
  /** Keep its camera darts as training data for the dart detection model (migration 057). */
  share_training_images: ColumnType<boolean, boolean | undefined, boolean>
  /** When the big screen follows this board (migration 041). */
  big_screen_mode: ColumnType<BigScreenMode, BigScreenMode | undefined, BigScreenMode>
  /** SHA-256 of the token the bridge machine's big-screen window signs in with; null when none is out. */
  big_screen_token_hash: string | null
  /** The latest bridge.diagnostics of its bridge (migration 082); null until a bridge sent one. */
  diagnostics: ColumnType<BridgeDiagnostics | null, never, string>
  diagnostics_at: ColumnType<Date | null, never, Date>
  /** Keep its bridge's bridge.telemetry (migration 083). */
  telemetry_enabled: ColumnType<boolean, boolean | undefined, boolean>
  /** Which bridge releases it is offered, an id of shared/bridgeChannels.ts (migration 095). */
  bridge_channel: ColumnType<string, string | undefined, string>
  /** From its bridge's last hello (migration 099): where its darts come from, its adbridge level; null before one. */
  bridge_source: ColumnType<NonNullable<BridgeHelloData['source']> | null, never, NonNullable<BridgeHelloData['source']>>
  bridge_level: ColumnType<number | null, never, number>
  /** When its bridge last said hello or disconnected (migration 099). */
  bridge_seen_at: ColumnType<Date | null, never, Date>
}

export interface BridgeInstallTokensTable {
  token_hash: string
  user_id: string
  expires_at: Date
}

export interface PairingCodesTable {
  code: string
  created_at: ColumnType<Date, never, never>
  expires_at: Date
  claimed_at: Date | null
  raw_token: string | null
  board_id: string | null
}

export interface GameSessionsTable {
  id: string
  owner_user_id: string | null
  board_db_id: string | null
  game_id: string
  config: unknown
  status: string
  created_at: ColumnType<Date, never, never>
  finished_at: ColumnType<Date | null, Date | null | undefined, Date | null>
  game_version: ColumnType<number, number | undefined, number>
  rng_seed: ColumnType<number, number | undefined, number>
  visibility: ColumnType<string, string | undefined, string>
  /** The lobby the game was started from; null for local games. */
  lobby_id: ColumnType<string | null, string | null | undefined, string | null>
  /** Who aborted the game (the host); null otherwise. */
  aborted_by_user_id: ColumnType<string | null, string | null | undefined, string | null>
  /** A moderator marked the game as not counting: it drops out of history, stats and ratings (migration 030). */
  invalidated_at: ColumnType<Date | null, never, Date | null>
  /** Who invalidated it; null once their account is gone. */
  invalidated_by: ColumnType<string | null, never, string | null>
  /** Why, in the moderator's words; optional. */
  invalidation_reason: ColumnType<string | null, never, string | null>
  /** The tournament match this game was played for (migration 066). */
  tournament_match_id: ColumnType<string | null, string | null | undefined, string | null>
}

export interface GamePlayersTable {
  session_id: string
  seat: number
  name: string
  user_id: string | null
  placement: number | null
  stats: unknown
  /** Where the seat threw in the game (0 = first); set with the result. */
  throw_position: number | null
  /** Who may act for the seat (the owner in local games). */
  controller_user_id: string | null
  /** Where the seat's darts come from; null = entered by hand. */
  board_db_id: string | null
  forfeited: ColumnType<boolean, boolean | undefined, boolean>
  /** The seat is a bot thrown by the server, at this difficulty 1-20; null for a human or guest (migration 017). */
  bot_level: number | null
  bot_speed: BotSpeed | null
  /** The tournament spot this seat played for (migration 066): claiming the spot moves the seat to the account. */
  tournament_player_id: ColumnType<string | null, string | null | undefined, string | null>
}

export interface GameSessionEventsTable {
  session_id: string
  seq: number
  source: string
  kind: string
  data: unknown
  /** BIGINT; node-postgres returns it as a string */
  bridge_event_id: string | null
  created_at: Date
  /** The board a 'board' event came from. */
  board_db_id: string | null
}

/** A finished game's stored details page (migration 040): `version` is the code that built it. */
export interface GameDetailsTable {
  session_id: string
  version: string
  detail: ColumnType<components['schemas']['GameDetail']['detail'], string, string>
  stats: ColumnType<components['schemas']['MatchStats'], string, string>
}

export interface GameDartsTable {
  session_id: string
  visit: number
  dart_index: number
  seat: number
  leg: number
  phase: string
  segment: unknown
  coords: unknown
  source: string
  corrected: boolean
  thrown_at: Date
}

/** A camera dart kept as training data (migration 057); its stills or frames are in dart_sample_stills. */
export interface DartSamplesTable {
  /** BIGSERIAL; node-postgres returns it as a string */
  id: Generated<string>
  board_id: string
  bridge_event_id: string
  bm_version: string | null
  bytes: number
  captured_at: ColumnType<Date, Date | undefined, never>
  source: 'board-manager' | 'cameras'
  /** cameras only (migration 089): what dartcade-vision needs to read the frames, `VisionMeta` in db/dartSamples.ts */
  vision: ColumnType<unknown, string | null, never>
}

export interface DungeonArtTable {
  id: Generated<string>
  slug: string
  name: string
  kind: 'png' | 'gif'
  static_png: Buffer
  animated_gif: Buffer | null
  width: number
  height: number
  bytes: number
  duration_ms: number | null
  etag: string
  uploaded_by: string | null
  created_at: ColumnType<Date, Date | undefined, never>
}

export interface DartSampleStillsTable {
  sample_id: string
  phase: 'before' | 'after'
  cam: number
  image: Buffer
}

export interface BridgeEventsTable {
  id: Generated<bigint>
  bridge_id: string
  boot_id: string
  seq: bigint
  board_id: string
  recv_wall: Date
  kind: string
  data: unknown
  inserted_at: ColumnType<Date, never, never>
}

export interface LobbiesTable {
  id: string
  name: string
  /** null only once the host's account is gone; the next change hands over. */
  host_user_id: string | null
  /** 6 characters, unique among open lobbies. */
  code: string
  throw_order: ColumnType<string, string | undefined, string>
  /** friends: the host's friends join without the code (migration 015). */
  access: ColumnType<string, string | undefined, string>
  /** { gameId, config } as the host last set it. */
  next_game: unknown
  created_at: ColumnType<Date, never, never>
  closed_at: ColumnType<Date | null, Date | null | undefined, Date | null>
}

export interface LobbyPeopleTable {
  id: string
  lobby_id: string
  /** Set for members, null for a guest. */
  user_id: string | null
  /** The member themselves; for a guest, who added them (and acts for them in games). */
  added_by_user_id: string
  name: string
  /** null: Manual (darts entered by hand). */
  board_id: string | null
  position: number
  plays: ColumnType<boolean, boolean | undefined, boolean>
  ready: ColumnType<boolean, boolean | undefined, boolean>
  /** Played the lobby's last game (migration 023): a rematch plays exactly these again. */
  played_last: ColumnType<boolean, boolean | undefined, boolean>
  /** Who put them on their board when it wasn't their own (or their adder's) pick. */
  board_moved_by: string | null
  joined_at: ColumnType<Date, Date | undefined, never>
  /** Team A, Team B or none (migration 011); used when the next game is played in teams. */
  team: ColumnType<'A' | 'B' | null, 'A' | 'B' | null | undefined, 'A' | 'B' | null>
  /** The person is a bot the server throws itself, at this difficulty 1-20; null for a member or guest (migration 017). */
  bot_level: number | null
  bot_speed: BotSpeed | null
  /** The host's X01 handicap for them (migration 077); null: the game's own rules. */
  handicap: ColumnType<unknown, Handicap | null | undefined, Handicap | null>
}

export interface LobbyInvitesTable {
  id: string
  lobby_id: string
  invitee_user_id: string
  inviter_user_id: string | null
  status: ColumnType<string, string | undefined, string>
  created_at: ColumnType<Date, never, never>
}

export interface LobbyActivityTable {
  /** BIGSERIAL; node-postgres returns it as a string */
  id: Generated<string>
  lobby_id: string
  at: ColumnType<Date, Date | undefined, never>
  kind: string
  actor_user_id: string | null
  data: unknown
}

/** One audio file, stored once per content hash (migration 012). */
export interface VoiceClipsTable {
  sha256: string
  mime: string
  size: number
  bytes: Buffer
}

/** A voice pack a user imported; nobody else sees it. */
export interface VoicePacksTable {
  id: string
  owner_id: string
  name: string
  lang: string | null
  source: 'upload' | 'url'
  source_url: string | null
  created_at: ColumnType<Date, never, never>
}

/** A player's own leg or match win sound (migration 102); only they hear it. */
export interface UserSoundsTable {
  user_id: string
  kind: WinSoundKind
  mime: string
  size: number
  bytes: Buffer
  created_at: ColumnType<Date, Date | undefined, Date>
}
export type WinSoundKind = 'leg' | 'match'

/** A pack's key → clip mapping, one row per variant. */
export interface VoicePackClipsTable {
  pack_id: string
  key: string
  variant: number
  clip_sha256: string
}

/** A friend request (pending) or a friendship (accepted); one row per pair (migration 014). */
export interface FriendshipsTable {
  id: string
  requester_id: string
  addressee_id: string
  status: ColumnType<string, string | undefined, string>
  created_at: ColumnType<Date, never, never>
  responded_at: ColumnType<Date | null, Date | null | undefined, Date | null>
}

/** Something a user did that their friends see on Home (migration 043). */
export interface FriendActivityTable {
  /** BIGSERIAL; node-postgres returns it as a string */
  id: Generated<string>
  user_id: string
  game_id: string
  kind: string
  payload: unknown
  created_at: Date
}

/** One minute's counts of accounts online, and in a game (migration 079). */
export interface OnlineSamplesTable {
  sampled_at: Date
  online: number
  in_game: number
  /** Bridges connected (migration 099); null before it. */
  bridges: number | null
}

/** Dungeon content an admin edits: a part's saved document (migration 080). */
export interface DungeonContentTable {
  part: string
  doc: ColumnType<unknown, string, string>
  updated_by: string | null
  updated_at: ColumnType<Date, Date | undefined, Date>
}

/** Raw samples older than the retention, rolled into one row per hour (migration 079). */
export interface OnlineHourlyTable {
  hour: Date
  samples: number
  online_min: number
  online_avg: number
  online_max: number
  in_game_avg: number
  in_game_max: number
}

/** The coach's review of one seat's leg in a coachable X01 game (migration 047, coach/store.ts). */
/** A seat's X01 leg (migration 103): its darts and points, darts at a one-dart finish, the score it checked out. */
export interface X01LegsTable {
  session_id: string
  seat: number
  leg: number
  darts: number
  points: number
  tries: number
  checkout: number | null
}

/** A friend the board's owner lets play on it (migration 104, db/boardShares.ts). */
export interface BoardSharesTable {
  board_id: string
  user_id: string
  created_at: Defaulted<Date>
}

export interface CoachLegsTable {
  user_id: string
  game_id: string
  leg: number
  seat: number
  finished_at: Date
  won: boolean
  ranked: boolean
  darts: number
  average: number | null
  low_visits: number
  bad_setups: number
  missed_doubles: number
  clean: boolean
  /** The other seats' names (written as JSON). */
  opponents: ColumnType<string[], string, string>
  /** The list's subtitle, e.g. "501 · Friday darts · leg 3". */
  context: string
  review: ColumnType<LegReview, string, string>
  /** Who won the leg; null when the round limit cut it short (no winner). */
  winner_name: string | null
  /** The winner's darts in this leg; null along with winner_name. */
  winner_darts: number | null
  /** The coach target it was graded for (user.preferences.coachTarget then: auto or a tier, migration 054) */
  target: string
}

/** A game the coach has built, rows or none (migration 048, coach/store.ts). */
export interface CoachGamesTable {
  game_id: string
  /** COACH_VERSION of the code that built it. */
  version: number
  built_at: ColumnType<Date, Date | undefined, Date>
}

/** A player's rating in one ranked mode (migration 020). */
export interface RankedRatingsTable {
  user_id: string
  mode: '1v1' | '2v2'
  rating: ColumnType<number, number | undefined, number>
  /** The stage held (0 = Wood I … 29 = Elite V); null while still placing. */
  rank_index: ColumnType<number | null, number | null | undefined, number | null>
  matches: ColumnType<number, number | undefined, number>
  wins: ColumnType<number, number | undefined, number>
  /** Positive: wins in a row; negative: losses in a row. */
  streak: ColumnType<number, number | undefined, number>
  updated_at: ColumnType<Date, Date | undefined, Date>
}

/** An admin's change to a player's rating, replayed in order with the games (migration 056). */
export interface RankedAdjustmentsTable {
  /** BIGSERIAL; node-postgres returns it as a string */
  id: Generated<string>
  user_id: string
  mode: '1v1' | '2v2'
  kind: 'set' | 'reset'
  rating: number | null
  reason: string
  admin_user_id: string | null
  created_at: ColumnType<Date, Date | undefined, never>
}

/** What one ranked game did to one player's rating (migration 020). */
export interface RankedResultsTable {
  session_id: string
  user_id: string
  mode: '1v1' | '2v2'
  won: boolean
  /** One of the player's placement matches: its ratings stay hidden. */
  placement: boolean
  rating_before: number
  rating_after: number
  /** The player's seat forfeited. */
  forfeited: ColumnType<boolean, boolean | undefined, never>
  /** The rank held going into the game and coming out of it (0 Wood I … 29 Elite V); null while placing. */
  rank_before: number | null
  rank_after: number | null
  /** The player's 3-dart average in the game. */
  average: number | null
  created_at: ColumnType<Date, Date | undefined, never>
}

/** What an admin or moderator did to someone else's data (migration 029). */
export interface AdminAuditTable {
  /** BIGSERIAL; node-postgres returns it as a string */
  id: Generated<string>
  admin_user_id: string | null
  action: string
  target: string
  detail: ColumnType<unknown, string | undefined, never>
  created_at: ColumnType<Date, never, never>
}

/** A hole an editor can draft and publish; shared across courses (migration 021). */
export interface MinigolfHolesTable {
  id: string
  /** null for official holes (v2: the author). */
  owner_user_id: string | null
  published: unknown
  draft: unknown
  version: ColumnType<number, number | undefined, number>
  created_at: ColumnType<Date, never, never>
  updated_at: ColumnType<Date, never, Date>
  published_at: ColumnType<Date | null, Date | null | undefined, Date | null>
}

/** A course an editor can draft and publish; holes are shared, referenced by id (migration 021). */
export interface MinigolfCoursesTable {
  id: string
  /** null for official courses. */
  owner_user_id: string | null
  /** official: admin-made. private: a player's draft or unpublished course. friends/public: a player's published course, for their friends or everyone (migrations 058, 093 check it). */
  visibility: ColumnType<
    'official' | 'private' | 'friends' | 'public',
    'official' | 'private' | 'friends' | 'public' | undefined,
    'official' | 'private' | 'friends' | 'public'
  >
  published: unknown
  draft: unknown
  version: ColumnType<number, number | undefined, number>
  created_at: ColumnType<Date, never, never>
  updated_at: ColumnType<Date, never, Date>
  published_at: ColumnType<Date | null, Date | null | undefined, Date | null>
  /** Why a moderator unpublished the course; set, the author cannot publish it until it is allowed (migration 060). */
  moderation_reason: ColumnType<string | null, never, string | null>
  moderated_at: ColumnType<Date | null, never, Date | null>
}

/** A report on a published user course, one per reporter (migration 060). */
export interface MinigolfCourseReportsTable {
  id: string
  course_id: string
  /** null once the reporter's account is gone. */
  reporter_user_id: string | null
  reason: string
  created_at: ColumnType<Date, never, never>
  dismissed_at: ColumnType<Date | null, never, Date | null>
}

/** A player's rating of a course, 1 to 5 stars (migration 112). */
export interface MinigolfCourseRatingsTable {
  course_id: string
  user_id: string
  stars: number
  created_at: ColumnType<Date, never, never>
  updated_at: ColumnType<Date, never, Date>
}

/** The view of the ratings that count: their player still has a finished, valid game on the course (migration 112). */
export interface MinigolfCountedRatingsView {
  course_id: string
  user_id: string
  stars: number
}

/** A mission (migration 078): its definition is checked by shared/missions/types.ts MissionSchema. */
export interface MissionsTable {
  id: string
  /** null for an official mission (admins write it). */
  owner_user_id: string | null
  visibility: 'private' | 'friends' | 'public'
  /** draft: its author's (an official one admins') until saved as a mission (migration 094). */
  status: ColumnType<'draft' | 'saved', 'draft' | 'saved' | undefined, 'draft' | 'saved'>
  definition: unknown
  hidden_at: ColumnType<Date | null, never, Date | null>
  hidden_reason: ColumnType<string | null, never, string | null>
  created_at: ColumnType<Date, never, never>
  updated_at: ColumnType<Date, never, Date>
}

/** A player's best completed run of a mission (migration 078). */
export interface MissionBestsTable {
  mission_id: string
  user_id: string
  time_ms: number
  darts: number
  session_id: string | null
  achieved_at: ColumnType<Date, Date | undefined, Date>
}

/** A scheduled daily or weekly mission (migration 100); keyed by period, difficulty and start date. */
export interface MissionSlotsTable {
  period: 'daily' | 'weekly'
  difficulty: 'easy' | 'medium' | 'hard'
  /** YYYY-MM-DD: the day, or a weekly slot's Monday. */
  starts_on: ColumnType<string, string, string>
  /** null once the mission was deleted. */
  mission_id: string | null
  /** null: the period's default (mission_set_rewards). */
  xp: number | null
  live_at: ColumnType<'local' | 'utc', 'local' | 'utc' | undefined, 'local' | 'utc'>
  updated_by: string | null
  updated_at: ColumnType<Date, Date | undefined, Date>
}

/** A player who played a slot's mission while it was theirs, and their clear (migration 100). */
export interface MissionSlotPlaysTable {
  period: 'daily' | 'weekly'
  difficulty: 'easy' | 'medium' | 'hard'
  starts_on: ColumnType<string, string, string>
  user_id: string
  played_at: ColumnType<Date, Date | undefined, Date>
  cleared_at: Date | null
  session_id: string | null
  time_ms: number | null
  darts: number | null
  xp: number | null
}

/** The XP a period's clears pay by default, and its set bonus (migration 100). */
export interface MissionSetRewardsTable {
  period: 'daily' | 'weekly'
  easy: number
  medium: number
  hard: number
  bonus: number
}

export interface MissionReportsTable {
  id: string
  mission_id: string
  /** null once the reporter's account is gone. */
  reporter_user_id: string | null
  reason: string
  created_at: ColumnType<Date, never, never>
  dismissed_at: ColumnType<Date | null, never, Date | null>
}

/** A flag's override, set at runtime (migration 025); no row for a key means today's default. */
/** The one maintenance notice an admin posts for every user, or no row (migration 113). */
export interface MaintenanceNoticeTable {
  id: ColumnType<boolean, boolean | undefined, never>
  message: string
  tone: 'info' | 'warning'
  starts_at: Date | null
  ends_at: Date | null
  updated_by: string | null
  updated_at: Date
}

export interface FeatureFlagOverridesTable {
  key: string
  /** Null for a number override. */
  mode: ColumnType<
    'off' | 'admins' | 'users' | 'on' | null,
    'off' | 'admins' | 'users' | 'on' | null | undefined,
    'off' | 'admins' | 'users' | 'on' | null
  >
  user_ids: ColumnType<string[], string[] | undefined, string[]>
  /** Null for a mode override. */
  number: number | null
  updated_by: string | null
  updated_at: ColumnType<Date, Date | undefined, Date>
}

/** A light profile a player made by duplicating or importing one (migration 063). */
export interface LightProfilesTable {
  id: string
  owner_user_id: string
  name: string
  /** One #rrggbb per seat (written as JSON). */
  seat_colors: ColumnType<string[], string, string>
  /** The profile's rules (written as JSON). */
  rules: ColumnType<Rule[], string, string | RawBuilder<unknown>>
  created_at: ColumnType<Date, never, never>
}

/** WLED devices paired to a board (migration 027). */
export interface WledDevicesTable {
  id: string
  board_id: string
  mac: string
  name: string
  host: string
  leds: number
  version: string
  segments: ColumnType<number, number | undefined, number>
  segment_mode: SegmentMode
  max_bri: ColumnType<number, number | undefined, number>
  created_at: ColumnType<Date, never, never>
}

/** XP paid to an account for one reason (migration 032): unique per user, kind, source_type and source_id. */
export interface XpLedgerTable {
  /** BIGSERIAL; node-postgres returns it as a string */
  id: Generated<string>
  user_id: string
  kind: string
  source_type: string
  source_id: string
  amount: number
  /** DATE, written as YYYY-MM-DD; select it as `local_date::text` (pg reads a DATE as a Date) */
  local_date: ColumnType<string, string, never>
  meta: ColumnType<Record<string, unknown>, string | undefined, never>
  created_at: ColumnType<Date, Date | undefined, never>
  /** The season the row counts for (migration 115) */
  season_id: number
}

/** A season (migration 115): its number, name, reward track and dates. */
export interface SeasonsTable {
  id: number
  name: string
  /** A track id from shared/progression.ts TRACKS */
  track: string
  starts_at: Date
  /** The planned end; the season runs until the next one starts */
  ends_at: Date
  created_at: ColumnType<Date, Date | undefined, never>
}

/** An account's XP and level in a season (migration 115); rebuildable from xp_ledger. */
export interface SeasonProgressTable {
  user_id: string
  season_id: number
  xp: ColumnType<number, number | undefined, number>
  level: ColumnType<number, number | undefined, number>
  updated_at: ColumnType<Date, Date | undefined, Date>
}

/** An account's day streak (migration 032; its XP moved to season_progress in 115). */
export interface UserProgressTable {
  user_id: string
  streak_current: ColumnType<number, number | undefined, number>
  streak_best: ColumnType<number, number | undefined, number>
  /** DATE; select it as text, like xp_ledger.local_date */
  streak_last_date: ColumnType<string | null, string | null | undefined, string | null>
  freezes: ColumnType<number, number | undefined, number>
  updated_at: ColumnType<Date, Date | undefined, Date>
}

/** One slot of a daily or weekly challenge set (migration 033). */
export interface UserChallengesTable {
  id: string
  user_id: string
  period: 'daily' | 'weekly'
  /** DATE; select it as text, like xp_ledger.local_date */
  period_key: ColumnType<string, string, never>
  slot: number
  template_id: string
  target: number
  progress: ColumnType<number, number | undefined, number>
  xp: number
  completed_at: ColumnType<Date | null, Date | null | undefined, Date | null>
  /** Paid (migration 036): claimed, or settled after its period ended */
  claimed_at: ColumnType<Date | null, Date | null | undefined, Date | null>
  reroll: ColumnType<number, number | undefined, number>
  state: ColumnType<Record<string, unknown>, string | undefined, string>
  created_at: ColumnType<Date, never, never>
}

/** A cosmetic perk an account has unlocked (migration 034). */
export interface UserUnlocksTable {
  user_id: string
  perk_id: string
  source: string
  unlocked_at: ColumnType<Date, Date | undefined, never>
}

export interface SupporterDonationsTable {
  id: Generated<string>
  provider: string
  external_id: string
  kind: Donation['kind']
  email: string | null
  amount_cents: number
  currency: string
  received_at: ColumnType<Date, Date | undefined, never>
  matched_user_id: string | null
  matched_at: Date | null
}

export interface SupporterClaimsTable {
  token_hash: string
  user_id: string
  email: string
  expires_at: Date
  created_at: ColumnType<Date, Date | undefined, never>
}

export interface UserAchievementsTable {
  user_id: string
  achievement_id: string
  count: number
  tier: number
  earned_at: Date | null
  tier_at: Date | null
  game_id: string | null
  seen_tier: ColumnType<number, number | undefined, number>
  showcase_slot: number | null
}

type Defaulted<T> = ColumnType<T, T | undefined, T>
type Stamp = ColumnType<Date | null, Date | null | undefined, Date | null>

/** A tournament (migration 066); its status moves by shared/tournaments/state.ts's table. */
export interface TournamentsTable {
  id: string
  owner_user_id: string | null
  kind: 'official' | 'community'
  /** Where it is played, whether the organizers add the players (in person only) and who sees it (migration 073). */
  play: TournamentPlay
  preselected: boolean
  visibility: TournamentVisibility
  status: Defaulted<TournamentStatus>
  name: string
  description: Defaulted<string>
  game_id: string
  /** The game's options (written as JSON). */
  game_config: ColumnType<Record<string, unknown>, string, string>
  format: 'single_elimination' | 'double_elimination' | 'round_robin' | 'groups_knockout'
  /** Players per entry: 1 solo, 2-4 a team. */
  team_size: number
  max_entries: number
  /** Null: an organizer starts it. */
  starts_at: Date | null
  /** Seeding, match length, check-in and the other organizer choices (written as JSON). */
  settings: ColumnType<components['schemas']['TournamentSettings'], string | undefined, string>
  created_at: ColumnType<Date, never, never>
  published_at: Stamp
  started_at: Stamp
  /** Finished or cancelled. */
  ended_at: Stamp
  /** The invite link's code (migration 068); null on tournaments made before it. */
  invite_code: ColumnType<string | null, string | undefined, never>
  /** Labels shown next to the name (migration 075), e.g. 'weekly'; official ones are marked by `kind`. */
  tags: ColumnType<string[], string[] | undefined, string[]>
  /** What the final places win (migration 075); empty for community tournaments. */
  prizes: ColumnType<Prize[], string | undefined, string>
}

/** A venue device in tournament mode (migration 074): its pairing code and token are kept only as hashes. */
export interface TournamentDevicesTable {
  id: string
  tournament_id: string
  created_by: string
  name: string | null
  /** Set while the code is unused; null once the device paired. */
  pair_code_hash: ColumnType<string | null, string, string | null>
  pair_expires_at: Date
  token_hash: ColumnType<string | null, string | undefined, string | null>
  created_at: ColumnType<Date, never, never>
  paired_at: Stamp
  last_seen_at: Stamp
  revoked_at: Stamp
  /** The session's max age, from pairing. */
  expires_at: Stamp
}

export interface TournamentOrganizersTable {
  tournament_id: string
  user_id: string
  added_at: ColumnType<Date, never, never>
}

export interface TournamentEntriesTable {
  id: string
  tournament_id: string
  name: string
  status: Defaulted<'pending' | 'registered' | 'checked_in' | 'withdrawn'>
  seed: ColumnType<number | null, number | null | undefined, number | null>
  final_place: ColumnType<number | null, number | null | undefined, number | null>
  registered_by_user_id: ColumnType<string | null, string | null | undefined, string | null>
  /** The named team it plays as (migration 067). */
  team_id: ColumnType<string | null, string | null | undefined, string | null>
  /** An in-person team's own tag and colour (migration 071). */
  tag: ColumnType<string | null, string | null | undefined, string | null>
  color: ColumnType<string | null, string | null | undefined, string | null>
  /** Where the organizers put it on an in-person tournament's list (migration 071). */
  list_position: ColumnType<number | null, number | null | undefined, number | null>
  created_at: ColumnType<Date, never, never>
}

export interface TournamentPlayersTable {
  id: string
  tournament_id: string
  entry_id: string
  /** Null for a guest or an unclaimed spot. */
  user_id: string | null
  name: string
  position: number
  confirmed_at: Stamp
  /** A registered player, or a spot an organizer added in person (migration 071). */
  kind: Defaulted<'player' | 'spot' | 'guest'>
  /** A spot's claim link code; null for a player. */
  claim_code: ColumnType<string | null, string | null | undefined, string | null>
  created_at: ColumnType<Date, never, never>
}

export interface TournamentMatchesTable {
  id: string
  tournament_id: string
  bracket: 'main' | 'lower' | 'final' | 'group'
  /** Set for a group match only. */
  group_no: ColumnType<number | null, number | null | undefined, number | null>
  round: number
  slot: number
  entry_a_id: ColumnType<string | null, string | null | undefined, string | null>
  entry_b_id: ColumnType<string | null, string | null | undefined, string | null>
  first_to: number
  status: Defaulted<MatchStatus>
  /** Set exactly when the match is finished. */
  outcome: ColumnType<MatchOutcome | null, MatchOutcome | null | undefined, MatchOutcome | null>
  winner_entry_id: ColumnType<string | null, string | null | undefined, string | null>
  legs_a: Defaulted<number>
  legs_b: Defaulted<number>
  ready_at: Stamp
  started_at: Stamp
  finished_at: Stamp
}

/** A named team (migration 067); its captain is always one of its members. */
export interface TeamsTable {
  id: string
  name: string
  /** 2-4 capital letters. */
  tag: string
  color: string
  captain_user_id: string
  created_at: ColumnType<Date, never, never>
}

export interface TeamMembersTable {
  team_id: string
  user_id: string
  joined_at: Defaulted<Date>
}

/** A pending invite; answered or cancelled ones are deleted. */
export interface TeamInvitesTable {
  id: string
  team_id: string
  invitee_user_id: string
  inviter_user_id: string | null
  created_at: Defaulted<Date>
  expires_at: Date
}

/** A host's invite to a friend to take over a guest seat of a finished game (migration 072). */
export interface GameGuestClaimsTable {
  id: string
  game_session_id: string
  seat: number
  invited_user_id: string
  invited_by: string
  status: 'pending' | 'accepted' | 'declined' | 'cancelled'
  created_at: Defaulted<Date>
  answered_at: ColumnType<Date | null, Date | null | undefined, Date | null>
}

export interface AchievementRecountsTable {
  achievement_id: string
  done_at: ColumnType<Date, Date | undefined, never>
}

export interface AchievementGamesTable {
  user_id: string
  game_id: string
}

export interface ProgressionBackfillTable {
  done_at: ColumnType<Date, Date | undefined, never>
}

/** better-auth's sessions (002_auth.sql); only what our own queries touch */
export interface AuthSessionTable {
  id: string
  token: string
  userId: string
  expiresAt: Date
  createdAt: ColumnType<Date, Date | undefined, Date>
}

/** better-auth's sign-in methods per user (002_auth.sql): 'credential' (with a password hash) or a social provider like 'discord'; only what our own queries touch */
export interface AuthAccountTable {
  id: string
  userId: string
  providerId: string
  password: string | null
}

/** better-auth's passkey plugin (migration 059, auth/passkeys.ts); only what our own queries and tests touch. */
export interface PasskeyTable {
  id: string
  name: string | null
  publicKey: string
  userId: string
  credentialID: string
  counter: number
  deviceType: string
  backedUp: boolean
}

/** A game the ranked queue started, with who played on which side (migration 039). */
export interface RankedMatchesTable {
  session_id: string
  mode: '1v1' | '2v2'
  /** The user ids of each side's players (written as JSON). */
  sides: ColumnType<[string[], string[]], string, never>
  /** What each player went into the game with, by user id (written as JSON). */
  entries: ColumnType<Record<string, RankedEntry>, string | undefined, never>
  /** Why a finished game was deliberately not rated; null while it still is to be. */
  void_reason: string | null
  /** The ranked rules the game started with (written as JSON); null for a game from before them. */
  rules: ColumnType<RankedRules | null, string | null | undefined, never>
  created_at: ColumnType<Date, Date | undefined, never>
}

/** A player's webhook (migration 116); header values and the signing secret never leave the server. */
export interface WebhooksTable {
  id: string
  user_id: string
  name: string
  enabled: Generated<boolean>
  event: WebhookEventKind
  conditions: ColumnType<Conditions, string, string>
  target: 'remote' | 'local'
  board_id: string | null
  method: (typeof METHODS)[number]
  url: string
  headers: ColumnType<{ name: string; value: string }[], string, string>
  body_type: BodyType
  body: string
  timeout_ms: number
  retries: number
  cooldown_s: number
  signing_secret: string | null
  consecutive_failures: Generated<number>
  paused_reason: 'failing' | null
  last_at: Date | null
  last_ok: boolean | null
  last_status: number | null
  last_error: string | null
  created_at: ColumnType<Date, never, never>
  updated_at: ColumnType<Date, never, Date>
}

export interface WebhookDeliveriesTable {
  id: Generated<string>
  webhook_id: string
  at: ColumnType<Date, Date | undefined, never>
  event: string
  test: boolean
  via: 'remote' | 'local'
  ok: boolean
  status: number | null
  duration_ms: number
  error: string | null
  excerpt: string | null
}

export interface Database {
  user: UserTable
  session: AuthSessionTable
  passkey: PasskeyTable
  account: AuthAccountTable
  boards: BoardsTable
  bridge_install_tokens: BridgeInstallTokensTable
  pairing_codes: PairingCodesTable
  game_sessions: GameSessionsTable
  game_players: GamePlayersTable
  game_session_events: GameSessionEventsTable
  game_darts: GameDartsTable
  game_details: GameDetailsTable
  bridge_events: BridgeEventsTable
  dart_samples: DartSamplesTable
  dart_sample_stills: DartSampleStillsTable
  dungeon_art: DungeonArtTable
  lobbies: LobbiesTable
  lobby_people: LobbyPeopleTable
  lobby_invites: LobbyInvitesTable
  lobby_activity: LobbyActivityTable
  voice_clips: VoiceClipsTable
  voice_packs: VoicePacksTable
  voice_pack_clips: VoicePackClipsTable
  user_sounds: UserSoundsTable
  friendships: FriendshipsTable
  friend_activity: FriendActivityTable
  online_samples: OnlineSamplesTable
  dungeon_content: DungeonContentTable
  online_hourly: OnlineHourlyTable
  ranked_ratings: RankedRatingsTable
  ranked_results: RankedResultsTable
  ranked_adjustments: RankedAdjustmentsTable
  minigolf_holes: MinigolfHolesTable
  minigolf_courses: MinigolfCoursesTable
  minigolf_course_reports: MinigolfCourseReportsTable
  minigolf_course_ratings: MinigolfCourseRatingsTable
  minigolf_counted_ratings: MinigolfCountedRatingsView
  missions: MissionsTable
  mission_slots: MissionSlotsTable
  mission_slot_plays: MissionSlotPlaysTable
  mission_set_rewards: MissionSetRewardsTable
  mission_bests: MissionBestsTable
  mission_reports: MissionReportsTable
  feature_flag_overrides: FeatureFlagOverridesTable
  maintenance_notice: MaintenanceNoticeTable
  wled_devices: WledDevicesTable
  light_profiles: LightProfilesTable
  admin_audit: AdminAuditTable
  xp_ledger: XpLedgerTable
  user_progress: UserProgressTable
  seasons: SeasonsTable
  season_progress: SeasonProgressTable
  progression_backfill: ProgressionBackfillTable
  user_challenges: UserChallengesTable
  user_unlocks: UserUnlocksTable
  supporter_donations: SupporterDonationsTable
  supporter_claims: SupporterClaimsTable
  user_achievements: UserAchievementsTable
  achievement_games: AchievementGamesTable
  achievement_recounts: AchievementRecountsTable
  ranked_matches: RankedMatchesTable
  coach_legs: CoachLegsTable
  x01_legs: X01LegsTable
  board_shares: BoardSharesTable
  coach_games: CoachGamesTable
  tournaments: TournamentsTable
  tournament_organizers: TournamentOrganizersTable
  tournament_devices: TournamentDevicesTable
  tournament_entries: TournamentEntriesTable
  tournament_players: TournamentPlayersTable
  tournament_matches: TournamentMatchesTable
  teams: TeamsTable
  team_members: TeamMembersTable
  team_invites: TeamInvitesTable
  game_guest_claims: GameGuestClaimsTable
  chat_conversations: ChatConversationsTable
  chat_members: ChatMembersTable
  chat_messages: ChatMessagesTable
  chat_reads: ChatReadsTable
  chat_blocks: ChatBlocksTable
  chat_reports: ChatReportsTable
  webhooks: WebhooksTable
  webhook_deliveries: WebhookDeliveriesTable
}

/** A chat: two friends (user_a < user_b), a lobby, a game (migration 086) or a named group (090). */
export interface ChatConversationsTable {
  id: string
  kind: 'dm' | 'lobby' | 'game' | 'group'
  user_a: string | null
  user_b: string | null
  lobby_id: string | null
  game_session_id: string | null
  name: string | null
  created_by: string | null
  created_at: Defaulted<Date>
}

/** A group chat's members (migration 090). */
export interface ChatMembersTable {
  conversation_id: string
  user_id: string
  added_by: string | null
  created_at: Defaulted<Date>
}

/** A chat line; `sender_id` null for a system line. BIGINT: node-postgres returns the id as a string. */
export interface ChatMessagesTable {
  id: Generated<string>
  conversation_id: string
  sender_id: string | null
  kind: 'text' | 'system' | 'share' | 'invite'
  body: Defaulted<string>
  data: ColumnType<Record<string, unknown> | null, string | null | undefined, RawBuilder<unknown>>
  client_id: string | null
  created_at: Defaulted<Date>
  deleted_at: ColumnType<Date | null, never, Date | null>
  deleted_by: ColumnType<string | null, never, string | null>
}

export interface ChatReadsTable {
  conversation_id: string
  user_id: string
  last_read_id: Defaulted<string>
  muted: Defaulted<boolean>
}

export interface ChatBlocksTable {
  user_id: string
  blocked_user_id: string
  created_at: Defaulted<Date>
}

export interface ChatReportsTable {
  id: string
  message_id: string
  reporter_id: string
  reason: string
  created_at: Defaulted<Date>
  resolved_at: ColumnType<Date | null, never, Date | null>
  resolved_by: ColumnType<string | null, never, string | null>
  resolution: ColumnType<'removed' | 'dismissed' | null, never, 'removed' | 'dismissed' | null>
}
