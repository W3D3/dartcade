import type { Session, UserAction } from './types.js'

/** The seat whose turn it is (during a bull off: the bull off's thrower). */
export function currentSeat(session: Session): number {
  return session.module.getCurrentPlayer(session.currentState)
}

/** The host, everyone who controls a seat and the owners of the seats' boards can see the game. */
export function canAccessSession(userId: string, session: Session): boolean {
  return (
    isHost(userId, session) ||
    session.seats.some(s => s.controllerUserId === userId || (s.boardId !== null && session.boardOwners.get(s.boardId) === userId))
  )
}

/** The user plays a seat of the game at this board: the seat's player or its controller. */
export function playsAtBoard(userId: string, session: Session, boardId: string): boolean {
  return session.seats.some(s => s.boardId === boardId && (s.userId === userId || s.controllerUserId === userId))
}

/** Ranked and tournament games have no host: neither side may decide for the other. */
export const hasHost = (session: Session): boolean => !session.ranked && session.tournamentMatchId === null

/** The host started the game: starts the bull off, aborts. A ranked or tournament game has none. */
export function isHost(userId: string, session: Session): boolean {
  return hasHost(session) && session.ownerUserId === userId
}

/** Whether the user is a member of the lobby (LobbyService.isMember). */
export type IsLobbyMember = (lobbyId: string, userId: string) => Promise<boolean>

/** For callers without lobbies (tests, the local flow): nobody is a lobby member. */
export const noLobbies: IsLobbyMember = () => Promise.resolve(false)

/** Who may watch a game: whoever may open it (canAccessSession: host, seat controllers, the seats' board owners) and, for a lobby game, everyone in the lobby. */
export async function canWatchSession(userId: string, session: Session, isLobbyMember: IsLobbyMember): Promise<boolean> {
  if (canAccessSession(userId, session)) return true
  return session.lobbyId !== null && (await isLobbyMember(session.lobbyId, userId))
}

/** Whether the viewer is a friend of any of these accounts, and that friend is not Invisible. */
export type WatchableFriend = (viewerId: string, userIds: string[]) => Promise<boolean>

/** Whether the viewer may see the tournament the game's match belongs to. */
export type TournamentVisible = (viewerId: string, tournamentMatchId: string) => Promise<boolean>

/** For callers without tournaments: nobody sees one. */
export const noTournaments: TournamentVisible = () => Promise.resolve(false)

/**
 * Why the viewer may spectate a running game (Watch), or null:  a friend of a seated account (a seat's player or its
 * controller; any seat in a team or remote game) who is not Invisible, and for a tournament game
 * anyone who may see the tournament (Q16), and an admin (any running game; moderators and players
 * get no such right). Whoever may play or already watch it as a participant
 * uses the game socket as before, so is not a spectator. Ended games are not watched.
 */
export type SpectateReason = 'tournament' | 'friend' | 'admin'

export async function canSpectateSession(
  userId: string,
  session: Session,
  watchable: WatchableFriend,
  tournamentVisible: TournamentVisible = noTournaments,
  viewerIsAdmin = false,
): Promise<SpectateReason | null> {
  if (session.status !== 'active' || canAccessSession(userId, session)) return null
  if (session.tournamentMatchId !== null && (await tournamentVisible(userId, session.tournamentMatchId))) return 'tournament'
  const seated = new Set(session.seats.flatMap(s => [s.userId, s.controllerUserId]).filter((id): id is string => id !== null))
  if (seated.size > 0 && (await watchable(userId, [...seated]))) return 'friend'
  return viewerIsAdmin ? 'admin' : null
}

// Actions on the turn in progress: only whoever controls the seat that's up
function bullOffNeedsRethrow(session: Session): boolean {
  const view = session.module.view(session.currentState, session.players)
  return 'bullOff' in view && view.bullOff?.result?.rethrow === true
}

const BULL_OFF_ACTIONS = new Set(['bulloff_start', 'bulloff_rethrow'])
/** Killer's draw for numbers: deal the rest, start the game. */
const DRAW_ACTIONS = new Set(['killer_shuffle', 'killer_start'])
const DUNGEON_CHOICES = new Set(['dungeon_pick_class', 'dungeon_choose_reward', 'dungeon_pass_reward', 'dungeon_vote'])
const SEAT_ACTIONS = new Set([
  'add_dart',
  'undo_dart',
  'takeout',
  'bulloff_skip',
  'p121_give_up',
  // A mission's actions are the run of the player up
  'mission_switch',
  'mission_pause',
  'mission_resume',
  'mission_give_up',
  'mission_clock',
])

// Ranked without hand entry (flag matchmaking.manualEntry): hand-entered darts and corrections are refused
const handEntryOff = (session: Session): boolean => session.clock !== null && !session.clock.rules.manualEntry

/**
 * Who may correct a dart of the open visit: whoever controls the seat that's up and, in a game with a
 * host, the owner of the board it throws at (a friend playing at your board). A ranked or tournament
 * game keeps it to the seat's own side.
 */
export function mayCorrect(session: Session, userId: string): boolean {
  if (handEntryOff(session)) return false
  const seat = session.seats[currentSeat(session)]
  if (seat.controllerUserId === userId) return true
  return hasHost(session) && seat.boardId !== null && session.boardOwners.get(seat.boardId) === userId
}

/** The action as it may be applied (forfeit gets its seats), or null when the user may not send it. */
export function authorizeAction(session: Session, userId: string, action: UserAction): UserAction | null {
  if (action.type === 'add_dart' && handEntryOff(session)) return null
  if (action.type === 'correct_dart') return mayCorrect(session, userId) ? action : null
  if (SEAT_ACTIONS.has(action.type)) {
    return session.seats[currentSeat(session)].controllerUserId === userId ? action : null
  }
  // Bomb Defusal's countdown reached 0 on someone's screen: the server only reads its own time, so any player may ask
  if (action.type === 'defuse_clock')
    return isHost(userId, session) || session.seats.some(s => s.controllerUserId === userId) ? action : null
  if (action.type === 'forfeit') {
    const live = session.seats.flatMap((s, i) => (session.forfeited.includes(i) ? [] : [{ s, i }]))
    const mine = live.filter(x => x.s.controllerUserId === userId).map(x => x.i)
    if (mine.length === 0) return null // Nothing to give up
    const teamOf = session.module.teamsOf?.(session.committedState) ?? session.seats.map((_, i) => i)
    // Nobody left to lose to: the sender's teams plus the already-forfeited teams cover every team
    const covered = new Set([...mine, ...session.forfeited].map(i => teamOf[i]))
    if (covered.size >= new Set(teamOf).size) return null
    return { type: 'forfeit', seats: mine }
  }
  // A game without a host (ranked, a tournament match) has none to wait for: any side starts the bull
  // off and Killer's game after the draw, and repeats the bull off only when its result calls for that
  // (a tie, nobody on the bull), never to get a second go
  if (!hasHost(session) && (BULL_OFF_ACTIONS.has(action.type) || DRAW_ACTIONS.has(action.type))) {
    if (action.type === 'bulloff_rethrow' && !bullOffNeedsRethrow(session)) return null
    return session.seats.some(s => s.controllerUserId === userId) ? action : null
  }
  // A Dungeon choice names its hero: the host, or whoever controls that seat
  if (DUNGEON_CHOICES.has(action.type) && 'seat' in action) {
    return isHost(userId, session) || session.seats[action.seat]?.controllerUserId === userId ? action : null
  }
  // The bull off's start/rethrow and any game action decide for everyone: the host
  return isHost(userId, session) ? action : null
}
