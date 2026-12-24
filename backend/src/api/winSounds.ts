import type { FastifyInstance, FastifyPluginOptions } from 'fastify'
import type { Kysely } from 'kysely'
import type { Database } from '../db/schema.js'
import { requireAuth } from '../auth/middleware.js'
import { voiceConfig } from '../caller/config.js'
import { VoiceLimitError } from '../caller/service.js'
import { saveWinSound, winSounds, WinSoundError, WIN_SOUND_MAX_BYTES } from '../caller/winSounds.js'
import { deleteWinSound, getWinSound } from '../db/winSounds.js'
import { requireFlag } from './flagGate.js'
import { RATE } from './rateLimits.js'
import { fromSpec } from './spec.js'
import type { Route } from './route.js'

type Opts = FastifyPluginOptions & {
  db: Kysely<Database>
  /** Per-user storage limit, shared with the voice packs; from VOICE_STORAGE_LIMIT_MB unless given (tests). */
  limitBytes?: number
}

/** Fastify leaves the body undefined for a request without one: that reads as an empty file (not an MP3). */
const orEmpty = (body: Buffer | undefined): Buffer => body ?? Buffer.alloc(0)

// Twice the largest sound, so a file a little over it gets the friendly "over 1 MB" rather than Fastify's 413
const BODY_LIMIT = 2 * WIN_SOUND_MAX_BYTES

/** A player's own win sounds (design: docs/superpowers/specs/2026-12-14-win-sounds.md): only they can fetch them. */
export function winSoundsApiPlugin(app: FastifyInstance, opts: Opts, done: (err?: Error) => void): void {
  const { db, limitBytes = voiceConfig().limitBytes } = opts
  const gate = [requireAuth, (req: { userId: string }) => requireFlag(db, 'winsounds.enabled', req.userId)]

  app.get<Route<'listWinSounds'>>('/api/me/win-sounds', { preValidation: gate, schema: fromSpec('listWinSounds') }, async req =>
    winSounds(db, req.userId),
  )

  app.get<Route<'getWinSound'>>(
    '/api/me/win-sounds/:kind',
    { preValidation: gate, schema: fromSpec('getWinSound') },
    async (req, reply) => {
      const sound = await getWinSound(db, req.userId, req.params.kind)
      if (!sound) return reply.code(404).send({ error: 'not found' })
      reply.header('content-type', sound.mime)
      // The client asks with ?v=<updatedAt>, so an address names one upload for good
      reply.header('cache-control', 'private, max-age=31536000, immutable')
      return reply.send(sound.bytes)
    },
  )

  app.delete<Route<'deleteWinSound'>>(
    '/api/me/win-sounds/:kind',
    { preValidation: gate, schema: fromSpec('deleteWinSound') },
    async (req, reply) => {
      if (!(await deleteWinSound(db, req.userId, req.params.kind))) return reply.code(404).send({ error: 'not found' })
      return reply.code(204).send()
    },
  )

  // Uploads in a scope of their own that takes an MP3 only (as one Buffer); other bodies get a 415
  app.register((scope, _opts, registered) => {
    scope.removeAllContentTypeParsers()
    scope.addContentTypeParser('audio/mpeg', { parseAs: 'buffer', bodyLimit: BODY_LIMIT }, (_req, body, parsed) => {
      parsed(null, body)
    })

    scope.put<Route<'uploadWinSound'>>(
      '/api/me/win-sounds/:kind',
      {
        preValidation: gate,
        schema: fromSpec('uploadWinSound'),
        bodyLimit: BODY_LIMIT,
        config: { rateLimit: RATE.strict },
      },
      async (req, reply) => {
        try {
          const sound = await saveWinSound(db, req.userId, req.params.kind, orEmpty(req.body), limitBytes)
          return await reply.code(201).send(sound)
        } catch (err) {
          if (err instanceof WinSoundError) return reply.code(400).send({ error: err.message })
          if (err instanceof VoiceLimitError) return reply.code(413).send({ error: err.message })
          throw err
        }
      },
    )
    registered()
  })

  done()
}
