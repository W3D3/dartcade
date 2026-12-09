// The app's one ChatService, on the lobbies and the engine: who is in a lobby's or a game's chat.
import type { Kysely } from 'kysely'
import type { Database } from '../db/schema.js'
import { flagEnabled, loadFlagUser } from '../flags/index.js'
import type { LobbyHub } from '../lobby/hub.js'
import type { LobbyService } from '../lobby/service.js'
import { canWatchSession } from '../session/access.js'
import type { SessionEngine } from '../session/engine.js'
import { gameTitle } from '../shared/gameNames.js'
import { ChatService, chatFlag } from './service.js'

const memberIds = (l: { people: { userId: string | null }[] }) => l.people.flatMap(p => (p.userId === null ? [] : [p.userId]))

export function createChatService(deps: {
  db: Kysely<Database>
  hub: LobbyHub
  lobbies: LobbyService
  engine: SessionEngine
}): ChatService {
  const { db, hub, lobbies, engine } = deps
  return new ChatService({
    db,
    available: async (userId, kind) => flagEnabled(chatFlag(kind), await loadFlagUser(db, userId)),
    push: (userId, msg) => hub.sendChat(userId, msg),
    lobby: async id => {
      const lobby = await lobbies.view(id)
      return lobby && { name: lobby.name, members: memberIds(lobby) }
    },
    currentLobby: async userId => (await lobbies.current(userId))?.id ?? null,
    game: async id => {
      const session = engine.getSession(id)
      if (!session || session.status !== 'active') return null
      const lobby = session.lobbyId === null ? null : await lobbies.view(session.lobbyId)
      const inLobby = lobby ? memberIds(lobby) : []
      // Everyone who could watch, kept only if canWatchSession agrees: one rule for both
      const candidates = new Set([session.ownerUserId, ...session.seats.map(s => s.controllerUserId), ...inLobby])
      const isMember = (_: string, userId: string) => Promise.resolve(inLobby.includes(userId))
      const members = []
      for (const userId of candidates) if (await canWatchSession(userId, session, isMember)) members.push(userId)
      return { title: gameTitle(session.module.id), members }
    },
  })
}
