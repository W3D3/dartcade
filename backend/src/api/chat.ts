// Chat (schema/api-v1.yaml, tag chat) and its moderation (tag admin). The rules are in chat/service.ts.
import type { FastifyInstance, FastifyPluginOptions } from 'fastify'
import type { Kysely } from 'kysely'
import { requireModerator } from '../auth/admin.js'
import { requireAuth } from '../auth/middleware.js'
import { VIEW_AS_REFUSAL } from '../auth/viewAs.js'
import { ChatError, type ChatService } from '../chat/service.js'
import type { Database } from '../db/schema.js'
import { ApiError, notFound } from './errors.js'
import { flagEnabled, loadFlagUser } from '../flags/index.js'
import { fromSpec } from './spec.js'
import type { Route } from './route.js'

type Opts = FastifyPluginOptions & { db: Kysely<Database>; chat: ChatService }

/** The service's refusal as the API's 404, 400, 429 or 409. */
async function answering<T>(run: () => Promise<T>): Promise<T> {
  try {
    return await run()
  } catch (err) {
    if (!(err instanceof ChatError)) throw err
    if (err.kind === 'not_found') throw notFound()
    if (err.kind === 'invalid') throw new ApiError(400, { error: err.message })
    if (err.kind === 'too_many') throw new ApiError(429, { error: err.message })
    throw new ApiError(409, { error: err.message, code: err.kind })
  }
}

export function chatApiPlugin(app: FastifyInstance, opts: Opts, done: (err?: Error) => void): void {
  const { db, chat } = opts
  const auth = { preValidation: requireAuth }

  // Every route here: 404 while both chat flags are off for the caller (after requireAuth, a
  // preValidation); the service then checks the flag of each kind (DM, lobby, match) it serves
  app.addHook('preHandler', async req => {
    // An admin viewing as someone reads their chats but never writes in them
    if (typeof req.impersonatedBy === 'string' && req.method !== 'GET') {
      req.authRefused = true
      throw new ApiError(403, { error: VIEW_AS_REFUSAL })
    }
    const user = await loadFlagUser(db, req.userId)
    const on = await Promise.all([flagEnabled('chat.friends.enabled', user), flagEnabled('chat.ingame.enabled', user)])
    if (!on.some(Boolean)) throw notFound()
  })

  app.get<Route<'listChats'>>('/api/chat', { ...auth, schema: fromSpec('listChats') }, async req => ({
    chats: await chat.list(req.userId),
  }))

  app.put<Route<'openDirectChat'>>('/api/chat/dm/:userId', { ...auth, schema: fromSpec('openDirectChat') }, req =>
    answering(() => chat.openDm(req.userId, req.params.userId)),
  )

  app.get<Route<'openLobbyChat'>>('/api/chat/lobby/:lobbyId', { ...auth, schema: fromSpec('openLobbyChat') }, req =>
    answering(() => chat.openLobby(req.userId, req.params.lobbyId)),
  )

  app.get<Route<'openGameChat'>>('/api/chat/game/:sessionId', { ...auth, schema: fromSpec('openGameChat') }, req =>
    answering(() => chat.openGame(req.userId, req.params.sessionId)),
  )

  app.post<Route<'createChatGroup'>>('/api/chat/groups', { ...auth, schema: fromSpec('createChatGroup') }, async (req, reply) => {
    const chatSummary = await answering(() => chat.createGroup(req.userId, req.body.name, req.body.userIds))
    return reply.code(201).send(chatSummary)
  })

  app.patch<Route<'renameChatGroup'>>('/api/chat/:chatId', { ...auth, schema: fromSpec('renameChatGroup') }, async (req, reply) => {
    await answering(() => chat.renameGroup(req.userId, req.params.chatId, req.body.name))
    return reply.code(204).send()
  })

  app.post<Route<'addChatGroupMembers'>>(
    '/api/chat/:chatId/members',
    { ...auth, schema: fromSpec('addChatGroupMembers') },
    async (req, reply) => {
      await answering(() => chat.addMembers(req.userId, req.params.chatId, req.body.userIds))
      return reply.code(204).send()
    },
  )

  app.delete<Route<'leaveChatGroup'>>(
    '/api/chat/:chatId/members/me',
    { ...auth, schema: fromSpec('leaveChatGroup') },
    async (req, reply) => {
      await answering(() => chat.leaveGroup(req.userId, req.params.chatId))
      return reply.code(204).send()
    },
  )

  app.get<Route<'listChatMessages'>>('/api/chat/:chatId/messages', { ...auth, schema: fromSpec('listChatMessages') }, req =>
    answering(() => chat.page(req.userId, req.params.chatId, req.query.before ?? null)),
  )

  app.post<Route<'sendChatMessage'>>('/api/chat/:chatId/messages', { ...auth, schema: fromSpec('sendChatMessage') }, async (req, reply) => {
    const message = await answering(() => chat.send(req.userId, req.params.chatId, req.body))
    return reply.code(201).send(message)
  })

  app.post<Route<'readChat'>>('/api/chat/:chatId/read', { ...auth, schema: fromSpec('readChat') }, async (req, reply) => {
    await answering(() => chat.read(req.userId, req.params.chatId, req.body.messageId))
    return reply.code(204).send()
  })

  app.post<Route<'typingInChat'>>('/api/chat/:chatId/typing', { ...auth, schema: fromSpec('typingInChat') }, async (req, reply) => {
    await answering(() => chat.typing(req.userId, req.params.chatId))
    return reply.code(204).send()
  })

  app.put<Route<'muteChat'>>('/api/chat/:chatId/mute', { ...auth, schema: fromSpec('muteChat') }, async (req, reply) => {
    await answering(() => chat.mute(req.userId, req.params.chatId, req.body.muted))
    return reply.code(204).send()
  })

  app.post<Route<'reportChatMessage'>>(
    '/api/chat/messages/:messageId/report',
    { ...auth, schema: fromSpec('reportChatMessage') },
    async (req, reply) => {
      await answering(() => chat.report(req.userId, req.params.messageId, req.body.reason))
      return reply.code(204).send()
    },
  )

  app.get<Route<'listChatBlocks'>>('/api/chat/blocks', { ...auth, schema: fromSpec('listChatBlocks') }, async req => ({
    users: await chat.blocks(req.userId),
  }))

  app.put<Route<'blockInChat'>>('/api/chat/blocks/:userId', { ...auth, schema: fromSpec('blockInChat') }, async (req, reply) => {
    await answering(() => chat.block(req.userId, req.params.userId))
    return reply.code(204).send()
  })

  app.delete<Route<'unblockInChat'>>('/api/chat/blocks/:userId', { ...auth, schema: fromSpec('unblockInChat') }, async (req, reply) => {
    await chat.unblock(req.userId, req.params.userId)
    return reply.code(204).send()
  })

  done()
}

/** Reported chat lines for moderators and admins; behind no chat flag, so reports can always be settled. */
export function adminChatApiPlugin(app: FastifyInstance, opts: Opts, done: (err?: Error) => void): void {
  const { chat } = opts
  const moderatorOnly = { preValidation: [requireAuth, requireModerator] }

  app.get<Route<'listChatReports'>>('/api/admin/chat/reports', { ...moderatorOnly, schema: fromSpec('listChatReports') }, async () => ({
    reports: await chat.reports(),
  }))

  app.post<Route<'dismissChatReport'>>(
    '/api/admin/chat/reports/:reportId/dismiss',
    { ...moderatorOnly, schema: fromSpec('dismissChatReport') },
    async (req, reply) => {
      await answering(() => chat.dismiss(req.userId, req.params.reportId))
      return reply.code(204).send()
    },
  )

  app.post<Route<'removeChatMessage'>>(
    '/api/admin/chat/messages/:messageId/remove',
    { ...moderatorOnly, schema: fromSpec('removeChatMessage') },
    async (req, reply) => {
      await answering(() => chat.remove(req.userId, req.params.messageId))
      return reply.code(204).send()
    },
  )

  done()
}
