import type { components } from '../schema/api.js'
import type { Handicap } from '../shared/handicap.js'
import type { Face } from '../schema/lobby-ws.js'
import type { BotConfig, GameConfig } from '../session/types.js'

/** lobby: as the lobby lists people. random: shuffled per game. bulloff: a bull off decides. */
export type ThrowOrder = 'lobby' | 'random' | 'bulloff'

/** friends: the host's friends join without the code. invite: code, link or invite only. */
export type LobbyAccess = 'friends' | 'invite'

/** The game the host set up next. */
export type NextGame = { gameId: string; config: GameConfig }

/** The game a lobby start creates: the next game, with who plays (lobby person ids). */
export type StartGame = NextGame & { personIds: string[] }

/** A lobby's two teams; inside a game they're team indices 0 and 1. */
export type TeamId = 'A' | 'B'

/** A member (userId set), a guest at a member's board (userId null), or a bot (userId null,
 *  bot set) — added, and controlled, by whoever added it, exactly like a guest. */
export type LobbyPerson = {
  id: string
  userId: string | null
  /** The member themselves; for a guest or a bot, who added them (and controls their seat). */
  addedByUserId: string
  name: string
  boardId: string | null
  boardName: string | null
  boardOwnerUserId: string | null
  position: number
  plays: boolean
  ready: boolean
  boardMovedBy: string | null
  joinedAt: Date
  /** A member's usual board (latest game's own board, else first paired); null for guests and bots. */
  usualBoardName: string | null
  /** Their team, kept from game to game (and while the next game is singles); null: none yet. */
  team: TeamId | null
  /** A bot's difficulty 1-20 and speed; null for a member or guest. */
  bot: BotConfig | null
  /** {kind: 'none'} for a guest or bot (no account to carry one). */
  avatar: components['schemas']['Avatar']
  /** The host's X01 handicap for them; null: the game's own rules. */
  handicap: Handicap | null
}

/** Someone invited into the lobby who hasn't answered yet. */
export type LobbyInvitee = {
  id: string
  userId: string
  name: string
  avatar: components['schemas']['Avatar']
  invitedByUserId: string | null
  createdAt: Date
}

export const ACTIVITY_KINDS = [
  'opened',
  'joined',
  'left',
  'removed',
  'guest_added',
  'board_moved',
  'game_played',
  'game_aborted',
  'host_changed',
  'ready',
  'game_changed',
] as const
export type ActivityKind = (typeof ACTIVITY_KINDS)[number]

export type ActivityPlayer = { name: string; placement: number; forfeited: boolean }

/**
 * What an activity line shows, stored with names as they were then. Per kind:
 * opened/joined/left/removed/guest_added/host_changed: name. board_moved: name, userId
 * (the person moved; null for a guest), fromBoardName, toBoardName. game_played:
 * sessionId, gameId, winnerName, players. game_aborted: sessionId, gameId. ready: name, userId.
 * game_changed: name (who changed it), gameId, config (the new next game).
 */
export type ActivityData = {
  name?: string
  userId?: string | null
  fromBoardName?: string | null
  toBoardName?: string | null
  sessionId?: string
  gameId?: string
  winnerName?: string | null
  players?: ActivityPlayer[]
  config?: Record<string, unknown>
}

export type LobbyActivityEntry = {
  id: string
  at: Date
  kind: ActivityKind
  actorUserId: string | null
  actorName: string | null
  data: ActivityData
}

/** A lobby as loaded from the database. */
export type LobbyState = {
  id: string
  name: string
  hostUserId: string | null
  code: string
  throwOrder: ThrowOrder
  access: LobbyAccess
  nextGame: NextGame | null
  createdAt: Date
  closedAt: Date | null
  /** In lobby order. */
  people: LobbyPerson[]
  /** Pending invites, oldest first. */
  invites: LobbyInvitee[]
  /** Newest first, at most ACTIVITY_LIMIT. */
  activity: LobbyActivityEntry[]
}

/** A pending invite as its invitee sees it. */
export type InviteRow = {
  id: string
  lobbyId: string
  lobbyName: string
  /** Null once the inviter's account is gone. */
  inviter: Face | null
  createdAt: Date
}
