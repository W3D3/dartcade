import { hrefs } from '$lib/routes'
// The two lobby sockets. /ws/lobby?lobbyId= pushes the whole lobby after every change (the
// lobby page). /ws/me pushes your pending invites and a summary of your lobby (the
// indicator and the invite badge, everywhere), your friends list with their status, and your
// ranked search (the match-found prompt, everywhere).
// Both only push; changes go through REST.
import { writable, type Readable } from 'svelte/store'
import { WsCloseCode } from '../api/game-ws'
import { reconnectingSocket, type OpenSocket, type ReconnectingSocket } from '../reconnectingSocket'
import { maintenanceNotice } from '../maintenance'
import { LobbyServerMessageSchema, MeServerMessageSchema } from '../api/zod'
import type {
  ActiveGame,
  BoardStatusMessage,
  FriendsMessage,
  Lobby,
  LobbyServerMessage,
  LobbySummary,
  MatchmakingEndedMessage,
  MatchmakingMessage,
  MeServerMessage,
  PendingInvite,
  XpGainedMessage,
  AchievementUnlockedMessage,
  LobbyIdleClosedMessage,
  TeamInvite,
  GuestClaimInvite,
  GuestClaimMessage,
  TournamentTeamRequest,
  TeamInviteMessage,
  TournamentCheckInMessage,
  TournamentDroppedMessage,
  TournamentMatchMessage,
  TournamentRequestMessage,
  ChatNewMessage,
  ChatReadMessage,
  ChatRemovedMessage,
  ChatTypingMessage,
} from '../api/lobby-ws'

/** Your friends and friend requests (the friends message on /ws/me, GET /api/friends). */
export type FriendList = Omit<FriendsMessage, 'type'>
/** Your ranked search and found match (the matchmaking message on /ws/me). */
export type Matchmaking = Omit<MatchmakingMessage, 'type'>

const isTyped = (m: unknown, ...types: string[]): boolean =>
  typeof m === 'object' && m !== null && 'type' in m && typeof m.type === 'string' && types.includes(m.type)

/** A lobby socket message parsed against schema/lobby-ws-v1.json, or null (warns for broken lobby messages). */
export function parseLobbyMessage(m: unknown): LobbyServerMessage | null {
  const r = LobbyServerMessageSchema.safeParse(m)
  if (r.success) return r.data
  if (isTyped(m, 'lobby', 'lobby_closed')) console.warn('Ignoring a lobby message that does not match the schema', r.error.issues)
  return null
}

export function parseMeMessage(m: unknown): MeServerMessage | null {
  const r = MeServerMessageSchema.safeParse(m)
  return r.success ? r.data : null
}

/** Why a lobby page's socket stopped for good: you're not in the lobby any more, or it closed. */
export type LobbyEnd = 'left' | 'closed'

export function createLobbyStore(lobbyId: string, open?: OpenSocket) {
  const lobby = writable<Lobby | null>(null)
  const ended = writable<LobbyEnd | null>(null)

  function stop(reason: LobbyEnd | null) {
    if (reason) ended.set(reason)
    socket.stop()
  }

  const socket = reconnectingSocket(
    `/ws/lobby?lobbyId=${encodeURIComponent(lobbyId)}`,
    {
      onMessage: data => {
        const msg = parseLobbyMessage(data)
        if (msg?.type === 'lobby') lobby.set(msg.lobby)
        else if (msg?.type === 'lobby_closed') stop('closed')
      },
      onClose: closeCode => {
        const code: string | undefined = WsCloseCode[closeCode]
        if (code === 'Unauthorized') {
          window.location.hash = hrefs.login()
          return 'stop'
        }
        if (code === 'Forbidden') {
          ended.set('left')
          return 'stop'
        }
        if (code === 'NotFound') {
          ended.set('closed')
          return 'stop'
        }
      },
    },
    open,
  )

  return {
    lobby: { subscribe: lobby.subscribe } satisfies Readable<Lobby | null>,
    ended: { subscribe: ended.subscribe } satisfies Readable<LobbyEnd | null>,
    destroy: () => stop(null),
  }
}

export type MeState = {
  invites: PendingInvite[]
  teamInvites: TeamInvite[]
  guestClaims: GuestClaimInvite[]
  tournamentRequests: TournamentTeamRequest[]
  lobby: LobbySummary | null
  game: ActiveGame | null
  friends: FriendList | null
  /** null until the server sent it (a server without matchmaking never does). */
  matchmaking: Matchmaking | null
}

/** What waits on the Invites page: lobby invites and guest seats to take over. */
export const pendingInvites = (s: MeState | null): number => (s?.invites.length ?? 0) + (s?.guestClaims.length ?? 0)

const EMPTY: MeState = {
  invites: [],
  teamInvites: [],
  guestClaims: [],
  tournamentRequests: [],
  lobby: null,
  game: null,
  friends: null,
  matchmaking: null,
}

/** The signed-in user's /ws/me; started once signed in, stopped on sign-out. */
export function createMeStore(open?: OpenSocket) {
  const state = writable<MeState | null>(null)
  const xp = writable<XpGainedMessage | null>(null)
  const achievements = writable<AchievementUnlockedMessage | null>(null)
  const boardStatus = writable<BoardStatusMessage | null>(null)
  const matchmakingEnded = writable<MatchmakingEndedMessage | null>(null)
  const idleClosed = writable<LobbyIdleClosedMessage | null>(null)
  const teamInvite = writable<TeamInviteMessage | null>(null)
  const guestClaim = writable<GuestClaimMessage | null>(null)
  const tournament = writable<TournamentCheckInMessage | TournamentDroppedMessage | TournamentMatchMessage | null>(null)
  const tournamentRequest = writable<TournamentRequestMessage | null>(null)
  const chat = writable<ChatNewMessage | ChatTypingMessage | ChatReadMessage | ChatRemovedMessage | null>(null)
  let socket: ReconnectingSocket | null = null
  const running = () => socket !== null && !socket.stopped

  return {
    subscribe: state.subscribe,
    /** The XP you last earned (xp.gained), as it arrives. */
    xp: { subscribe: xp.subscribe } satisfies Readable<XpGainedMessage | null>,
    /** The achievements you last unlocked (achievement.unlocked), as they arrive. */
    achievements: { subscribe: achievements.subscribe } satisfies Readable<AchievementUnlockedMessage | null>,
    /** One of your boards' bridges last connected or dropped (board.status), as it arrives. */
    boardStatus: { subscribe: boardStatus.subscribe } satisfies Readable<BoardStatusMessage | null>,
    /** The last time your ranked search or found match ended, and why (matchmaking.ended), as it arrives. */
    matchmakingEnded: { subscribe: matchmakingEnded.subscribe } satisfies Readable<MatchmakingEndedMessage | null>,
    /** Your lobby was last closed for being idle (lobby.idleClosed), as it arrives. */
    idleClosed: { subscribe: idleClosed.subscribe } satisfies Readable<LobbyIdleClosedMessage | null>,
    /** A captain last invited you to their team (team.invite), as it arrives. */
    teamInvite: { subscribe: teamInvite.subscribe } satisfies Readable<TeamInviteMessage | null>,
    /** A host last asked you to take over a guest seat of their game (guest.claim), as it arrives. */
    guestClaim: { subscribe: guestClaim.subscribe } satisfies Readable<GuestClaimMessage | null>,
    /** Your tournament's check-in opened, the average limit took your spot, or your match's game started (tournament.checkIn, tournament.dropped, tournament.match), as it arrives. */
    tournament: { subscribe: tournament.subscribe } satisfies Readable<
      TournamentCheckInMessage | TournamentDroppedMessage | TournamentMatchMessage | null
    >,
    /** Someone last made you a tournament organizer, or a captain picked or reminded you to play (tournament.request), as it arrives. */
    tournamentRequest: { subscribe: tournamentRequest.subscribe } satisfies Readable<TournamentRequestMessage | null>,
    /** The last chat news (chat.message, chat.typing, chat.read, chat.removed), as it arrives; lib/chat/store.svelte.ts applies it. */
    chat: { subscribe: chat.subscribe } satisfies Readable<
      ChatNewMessage | ChatTypingMessage | ChatReadMessage | ChatRemovedMessage | null
    >,
    /** False before start(), after stop(), and once the server signed you out (4401). */
    running,
    start() {
      if (running()) return
      socket = reconnectingSocket(
        '/ws/me',
        {
          onMessage: data => {
            const msg = parseMeMessage(data)
            if (msg?.type === 'me') {
              state.update(s => ({
                ...(s ?? EMPTY),
                invites: msg.invites,
                teamInvites: msg.teamInvites,
                guestClaims: msg.guestClaims,
                tournamentRequests: msg.tournamentRequests,
                lobby: msg.lobby,
                game: msg.game,
              }))
            } else if (msg?.type === 'friends') {
              const { type: _type, ...list } = msg
              state.update(s => ({ ...(s ?? EMPTY), friends: list }))
            } else if (msg?.type === 'xp.gained') {
              xp.set(msg)
            } else if (msg?.type === 'achievement.unlocked') {
              achievements.set(msg)
            } else if (msg?.type === 'board.status') {
              boardStatus.set(msg)
            } else if (msg?.type === 'matchmaking.ended') {
              matchmakingEnded.set(msg)
            } else if (msg?.type === 'lobby.idleClosed') {
              idleClosed.set(msg)
            } else if (msg?.type === 'team.invite') {
              teamInvite.set(msg)
            } else if (msg?.type === 'guest.claim') {
              guestClaim.set(msg)
            } else if (msg?.type === 'tournament.checkIn' || msg?.type === 'tournament.dropped' || msg?.type === 'tournament.match') {
              tournament.set(msg)
            } else if (msg?.type === 'tournament.request') {
              tournamentRequest.set(msg)
            } else if (
              msg?.type === 'chat.message' ||
              msg?.type === 'chat.typing' ||
              msg?.type === 'chat.read' ||
              msg?.type === 'chat.removed'
            ) {
              chat.set(msg)
            } else if (msg?.type === 'maintenance') {
              maintenanceNotice.set(msg.notice)
            } else if (msg?.type === 'matchmaking') {
              const { type: _type, ...matchmaking } = msg
              state.update(s => ({ ...(s ?? EMPTY), matchmaking }))
            }
          },
          // Signed out by the server (a ban, say): every page holds this socket, so it sends you to sign in
          onClose: code => {
            if (WsCloseCode[code] !== 'Unauthorized') return
            window.location.hash = hrefs.login()
            return 'stop'
          },
        },
        open,
      )
    },
    stop() {
      socket?.stop()
      socket = null
      state.set(null)
      xp.set(null)
      achievements.set(null)
      boardStatus.set(null)
      matchmakingEnded.set(null)
      idleClosed.set(null)
      teamInvite.set(null)
      guestClaim.set(null)
      tournament.set(null)
      tournamentRequest.set(null)
      chat.set(null)
    },
  }
}

/** The app's one /ws/me (App.svelte starts and stops it with the signed-in user). */
export const me = createMeStore()
