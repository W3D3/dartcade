// The admin pages that edit Dungeons & Darts content at runtime, a prototyping and balancing tool
// (#/admin/dungeon/segments, schema/api-v1.yaml, tag admin): each part's saved document, which new runs
// play at once, bot-played runs on an unsaved one, and a run on the admin's board.
import type { FastifyInstance, FastifyPluginOptions } from 'fastify'
import type { Kysely } from 'kysely'
import type { Database } from '../db/schema.js'
import { requireAdmin } from '../auth/admin.js'
import { requireAuth } from '../auth/middleware.js'
import { saveContent, savedContent, savedRow } from '../db/dungeonContent.js'
import { ownBoardSeats } from '../db/lobbies.js'
import { simulate } from '../dungeon/simulate.js'
import { setDungeonContent } from '../games/dungeonContent.js'
import type { SessionEngine } from '../session/engine.js'
import {
  checkArtifacts,
  checkEnemies,
  checkSegments,
  issueText,
  resolveContent,
  type ContentPart,
} from '../shared/dungeon/content/overrides.js'
import { ApiError } from './errors.js'
import { engineApiError } from './engineErrors.js'
import { requireFlag } from './flagGate.js'
import { RATE } from './rateLimits.js'
import { fromSpec } from './spec.js'
import type { Route } from './route.js'

type Opts = FastifyPluginOptions & { db: Kysely<Database>; engine: SessionEngine }

// A segments document is a few KB; this leaves room for the later parts
const BODY_LIMIT = 64 * 1024

const CHECK = { segments: checkSegments, enemies: checkEnemies, artifacts: checkArtifacts } satisfies Record<
  ContentPart,
  (doc: unknown) => unknown
>

/** A part's document from the request, checked against its schema; 400 with every issue in `details`. */
function parseDoc<P extends ContentPart>(part: P, doc: unknown): NonNullable<ReturnType<(typeof CHECK)[P]>['doc']> {
  const r = CHECK[part](doc)
  if (r.doc) return r.doc
  throw new ApiError(400, { error: 'invalid content', details: r.issues })
}

async function state(db: Kysely<Database>, part: ContentPart) {
  const row = await savedRow(db, part)
  const checked = row && CHECK[part](row.doc)
  return {
    part,
    saved: checked?.doc ?? null,
    problems: checked?.issues.map(issueText) ?? [],
    savedBy: row?.by ?? null,
    savedAt: row?.at.toISOString() ?? null,
  }
}

export function adminDungeonApiPlugin(app: FastifyInstance, opts: Opts, done: (err?: Error) => void): void {
  const { db, engine } = opts
  const gate = [requireAuth, requireAdmin, (req: { userId: string }) => requireFlag(db, 'gamemode.dungeon.enabled', req.userId)]

  app.get<Route<'getDungeonContent'>>(
    '/api/admin/dungeon/content/:part',
    { preValidation: gate, schema: fromSpec('getDungeonContent') },
    req => state(db, req.params.part),
  )

  app.put<Route<'saveDungeonContent'>>(
    '/api/admin/dungeon/content/:part',
    { preValidation: gate, schema: fromSpec('saveDungeonContent'), bodyLimit: BODY_LIMIT, config: { rateLimit: RATE.poll } },
    async req => {
      await saveContent(db, req.params.part, parseDoc(req.params.part, req.body), req.userId)
      setDungeonContent(resolveContent(await savedContent(db)))
      return state(db, req.params.part)
    },
  )

  app.post<Route<'simulateDungeon'>>(
    '/api/admin/dungeon/simulate',
    { preValidation: gate, schema: fromSpec('simulateDungeon'), bodyLimit: BODY_LIMIT, config: { rateLimit: RATE.lookup } },
    async req => {
      const { drafts, runs, party, difficulty, floors, average, grant } = req.body
      // The unsaved documents given, the saved ones for every other part
      const content = resolveContent({
        ...(await savedContent(db)),
        ...(drafts.segments && { segments: parseDoc('segments', drafts.segments) }),
        ...(drafts.enemies && { enemies: parseDoc('enemies', drafts.enemies) }),
        ...(drafts.artifacts && { artifacts: parseDoc('artifacts', drafts.artifacts) }),
      })
      if (grant !== undefined && !Object.hasOwn(content.artifacts, grant)) throw new ApiError(400, { error: 'no such artifact' })
      const input = { content, runs, party, difficulty, floors, average, seed: Date.now() }
      // With an artifact granted: the same runs (one seed) without it too, so the page shows what it is worth
      return grant === undefined ? { ...simulate(input), baseline: null } : { ...simulate({ ...input, grant }), baseline: simulate(input) }
    },
  )

  app.post<Route<'playDungeon'>>(
    '/api/admin/dungeon/play',
    { preValidation: gate, schema: fromSpec('playDungeon'), config: { rateLimit: RATE.strict } },
    async (req, reply) => {
      const user = await db.selectFrom('user').select('name').where('id', '=', req.userId).executeTakeFirstOrThrow()
      const seats = await ownBoardSeats(db, [{ userId: req.userId, name: user.name }], id => engine.getSessionByBoard(id) !== undefined)
      let sessionId: string
      try {
        ;({ sessionId } = await engine.createWithSeats({ ownerUserId: req.userId, gameId: 'dungeon', config: req.body, seats }))
      } catch (err) {
        throw engineApiError(err)
      }
      return reply.code(201).send({ sessionId })
    },
  )

  done()
}
