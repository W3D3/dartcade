import type { WebSocket } from 'ws'
import { BrowserConnections } from '../browser-gw/connections.js'
import type {
  BoardStatusMessage,
  FriendsMessage,
  LobbyIdleClosedMessage,
  LobbyServerMessage,
  MaintenanceMessage,
  MatchmakingEndedMessage,
  MatchmakingMessage,
  MeMessage,
  XpGainedMessage,
  AchievementUnlockedMessage,
  TeamInviteMessage,
  GuestClaimMessage,
  ChatNewMessage,
  ChatReadMessage,
  ChatRemovedMessage,
  ChatTypingMessage,
  TournamentCheckInMessage,
  TournamentDroppedMessage,
  TournamentMatchMessage,
  TournamentRequestMessage,
} from '../schema/lobby-ws.js'

/** Open lobby sockets (per lobby) and per-user sockets (/ws/me, per user). */
export class LobbyHub {
  private readonly lobbies = new BrowserConnections()
  private readonly users = new BrowserConnections()
  // What each user's /ws/me last got: an unchanged message isn't sent again
  private readonly lastMe = new Map<string, string>()
  private readonly lastFriends = new Map<string, string>()
  private readonly lastMatchmaking = new Map<string, string>()

  addLobbySocket(lobbyId: string, ws: WebSocket, userId: string): void {
    this.lobbies.add(lobbyId, ws, userId)
  }
  // Lobbies and /ws/me never ask when someone left: forget it right away
  removeLobbySocket(lobbyId: string, ws: WebSocket): void {
    this.lobbies.remove(lobbyId, ws)
    this.lobbies.forget(lobbyId)
  }

  /** Open lobby and /ws/me sockets. */
  socketCount(): number {
    return this.lobbies.socketCount() + this.users.socketCount()
  }

  /** Members with the lobby open: shown online, the others away. */
  online(lobbyId: string): Set<string> {
    return this.lobbies.connectedUsers(lobbyId)
  }

  sendLobby(lobbyId: string, msg: LobbyServerMessage): void {
    this.lobbies.pushEach(lobbyId, () => msg)
  }
  closeLobby(lobbyId: string, code: number, reason: string): void {
    this.lobbies.closeAll(lobbyId, code, reason)
  }
  closeLobbyFor(lobbyId: string, userId: string, code: number, reason: string): void {
    this.lobbies.closeAll(lobbyId, code, reason, userId)
  }

  /** Closes every lobby and /ws/me socket the user has open. */
  closeUser(userId: string, code: number, reason: string): void {
    this.lobbies.closeUser(userId, code, reason)
    this.users.closeAll(userId, code, reason)
  }

  /**
   * A /ws/me socket opened: it gets the user's current state, friends list and (where matchmaking
   * runs) ranked search right away.
   * The friends list is remembered only for the user's first socket: a later one may carry a
   * newer list than the open tabs have (a push still pending), so then the next push always goes out.
   */
  addMeSocket(userId: string, ws: WebSocket, first: MeMessage, friends: FriendsMessage, matchmaking?: MatchmakingMessage): void {
    const firstSocket = !this.users.has(userId)
    this.users.add(userId, ws, userId)
    const payload = JSON.stringify(first)
    this.lastMe.set(userId, payload)
    ws.send(payload)
    const friendsPayload = JSON.stringify(friends)
    if (firstSocket) this.lastFriends.set(userId, friendsPayload)
    else this.lastFriends.delete(userId)
    ws.send(friendsPayload)
    if (matchmaking === undefined) return
    const matchmakingPayload = JSON.stringify(matchmaking)
    this.lastMatchmaking.set(userId, matchmakingPayload)
    ws.send(matchmakingPayload)
  }

  removeMeSocket(userId: string, ws: WebSocket): void {
    this.users.remove(userId, ws)
    this.users.forget(userId)
    if (!this.users.has(userId)) {
      this.lastMe.delete(userId)
      this.lastFriends.delete(userId)
      this.lastMatchmaking.delete(userId)
    }
  }

  hasMe(userId: string): boolean {
    return this.users.has(userId)
  }

  /** Sends the user's /ws/me sockets their state, unless it's what they already have. */
  sendMe(userId: string, msg: MeMessage): void {
    const payload = JSON.stringify(msg)
    if (this.lastMe.get(userId) === payload) return
    this.lastMe.set(userId, payload)
    this.users.pushEach(userId, () => msg)
  }

  /** Sends the user's /ws/me sockets their friends list, unless it's what they already have. */
  sendFriends(userId: string, msg: FriendsMessage): void {
    if (!this.users.has(userId)) return
    const payload = JSON.stringify(msg)
    if (this.lastFriends.get(userId) === payload) return
    this.lastFriends.set(userId, payload)
    this.users.pushEach(userId, () => msg)
  }

  /** Sends the user's /ws/me sockets the XP they just earned (never deduplicated: each is news). */
  sendXp(userId: string, msg: XpGainedMessage): void {
    this.users.pushEach(userId, () => msg)
  }

  sendAchievements(userId: string, msg: AchievementUnlockedMessage): void {
    this.users.pushEach(userId, () => msg)
  }

  /** Tells the user's /ws/me sockets a captain invited them (once, for a toast). */
  /** Tells every open /ws/me the maintenance notice changed. */
  sendMaintenance(msg: MaintenanceMessage): void {
    this.users.pushAll(msg)
  }

  sendTeamInvite(userId: string, msg: TeamInviteMessage): void {
    this.users.pushEach(userId, () => msg)
  }

  /** Tells the user's /ws/me sockets a host asked them to take over a guest seat (once, for a toast). */
  sendGuestClaim(userId: string, msg: GuestClaimMessage): void {
    this.users.pushEach(userId, () => msg)
  }

  /** A chat's news for one of its people (never deduplicated: each is news). */
  sendChat(userId: string, msg: ChatNewMessage | ChatTypingMessage | ChatReadMessage | ChatRemovedMessage): void {
    this.users.pushEach(userId, () => msg)
  }

  /** Tells a user (on /ws/me) someone made them a tournament organizer. */
  sendTournamentRequest(userId: string, msg: TournamentRequestMessage): void {
    this.users.pushEach(userId, () => msg)
  }

  /** Tells a player (on /ws/me) their tournament's check-in opened, they lost their spot to the average limit, or their match's game started. */
  sendTournament(userId: string, msg: TournamentCheckInMessage | TournamentDroppedMessage | TournamentMatchMessage): void {
    this.users.pushEach(userId, () => msg)
  }

  /** Tells a member (on /ws/me) their lobby was closed for being idle. */
  sendIdleClosed(userId: string, minutes: number): void {
    const msg: LobbyIdleClosedMessage = { type: 'lobby.idleClosed', minutes }
    this.users.pushEach(userId, () => msg)
  }

  /** Tells a board's owner its bridge connected or dropped (Settings → Boards). */
  sendBoardStatus(ownerUserId: string, boardId: string, online: boolean): void {
    const msg: BoardStatusMessage = { type: 'board.status', boardId, online }
    this.users.pushEach(ownerUserId, () => msg)
  }

  /** Tells the user's /ws/me sockets that their search or found match ended, and why (once, never deduplicated). */
  sendMatchmakingEnded(userId: string, msg: MatchmakingEndedMessage): void {
    this.users.pushEach(userId, () => msg)
  }

  /** Sends the user's /ws/me sockets their ranked search, unless it's what they already have. */
  sendMatchmaking(userId: string, msg: MatchmakingMessage): void {
    if (!this.users.has(userId)) return
    const payload = JSON.stringify(msg)
    if (this.lastMatchmaking.get(userId) === payload) return
    this.lastMatchmaking.set(userId, payload)
    this.users.pushEach(userId, () => msg)
  }
}
