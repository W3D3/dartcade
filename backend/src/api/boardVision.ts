import type { FastifyInstance, FastifyPluginOptions, FastifyReply } from 'fastify'
import type { Kysely } from 'kysely'
import type { Database } from '../db/schema.js'
import type { components } from '../schema/api.js'
import { requireAuth } from '../auth/middleware.js'
import { findOwnBoard } from '../boards/own.js'
import { bridgeConnections, type VisionRequest, type VisionResponse } from '../bridge-gw/connections.js'
import { NO_ANSWER_ERROR, type NoAnswer } from '../shared/boardErrors.js'
import { requireFlag } from './flagGate.js'
import { fromSpec } from './spec.js'
import type { Route } from './route.js'

/** The adbridge level of bridges that switch their source and calibrate their cameras. */
export const VISION_LEVEL = 3

// How long each request waits for the bridge: Fit board averages half a second of frames on every
// camera and runs dartcade-vision, a source switch may stop or start Board Manager (about 10 s, up to
// 45 s for it to answer) before it checks the new source runs
const TIMEOUT_MS = { state: 10_000, frame: 5_000, calibrate: 30_000, fit: 60_000, done: 10_000, source: 90_000 }

// The bridge's statuses passed on as they are; anything else is the bridge's own failure (502)
const PASSED_ON = new Set([400, 404, 409, 422, 503])

type VisionState = components['schemas']['VisionState']

/** The bridge's VisionState as the API has it. */
function toApi(st: NonNullable<VisionResponse['state']>): VisionState {
  return {
    calibrating: st.calibrating,
    rings: st.rings ?? null,
    cameras: st.cameras.map(c => ({
      input: c.input,
      width: c.width,
      height: c.height,
      calibrated: c.calibrated,
      errorPx: c.error_px ?? null,
      errorMm: c.error_mm ?? null,
      edges: c.edges ?? null,
      wires: c.wires ?? [],
    })),
  }
}

type Opts = FastifyPluginOptions & { db: Kysely<Database> }

/** A board's source and its cameras' calibration, made by its bridge (#846). */
export function boardVisionApiPlugin(app: FastifyInstance, opts: Opts, done: (err?: Error) => void): void {
  const { db } = opts

  /** The board's bridge if the user owns the board, has the flag and the bridge can be asked;
   *  otherwise sends why and returns false. */
  async function bridgeOf(id: string, userId: string, reply: FastifyReply): Promise<boolean> {
    await requireFlag(db, 'boards.vision.enabled', userId)
    const own = await findOwnBoard(db, id, userId)
    if (!('board' in own)) {
      reply.code(own.problem === 'not_found' ? 404 : 403).send({ error: own.problem === 'not_found' ? 'not found' : 'forbidden' })
      return false
    }
    const conn = bridgeConnections.get(id)
    if (!conn?.helloReceived) {
      reply.code(503).send({ error: 'the board is offline' })
      return false
    }
    if ((conn.bridgeLevel ?? 1) < VISION_LEVEL) {
      reply.code(409).send({ error: "update the board's bridge first: this one can't switch its source or calibrate its cameras" })
      return false
    }
    return true
  }

  // A bridge asked here has the level for it, so a timeout is no hint to update it
  const noAnswer = (why: NoAnswer) => (why === 'timeout' ? "the board's bridge didn't answer" : NO_ANSWER_ERROR[why])

  /** The bridge's answer to req when it did it; otherwise sends why and returns null. */
  async function ask(id: string, req: VisionRequest, reply: FastifyReply): Promise<VisionResponse | null> {
    const res = await bridgeConnections.vision(id, req, TIMEOUT_MS[req.op])
    if (typeof res === 'string') {
      reply.code(503).send({ error: noAnswer(res) })
      return null
    }
    if (res.status !== 200) {
      reply.code(PASSED_ON.has(res.status) ? res.status : 502).send({ error: res.error ?? 'the bridge refused' })
      return null
    }
    return res
  }

  /** Answers with the cameras after req. */
  async function withState(id: string, req: VisionRequest, reply: FastifyReply) {
    const res = await ask(id, req, reply)
    if (!res) return reply
    if (!res.state) return reply.code(502).send({ error: 'the bridge sent no cameras' })
    return reply.send(toApi(res.state))
  }

  app.put<Route<'setBoardSource'>>(
    '/api/boards/:id/source',
    { preValidation: requireAuth, schema: fromSpec('setBoardSource') },
    async (req, reply) => {
      const { id } = req.params
      if (!(await bridgeOf(id, req.userId, reply))) return reply
      const res = await bridgeConnections.switchSource(id, req.body.source, TIMEOUT_MS.source)
      const answer = typeof res === 'string' ? null : res
      const outcome = answer ? (answer.error ? 'refused' : 'ok') : res
      req.log.info(
        { boardId: id, action: 'source', to: req.body.source, byOwner: true, outcome, boardManager: answer?.board_manager ?? null },
        'board command',
      )
      if (typeof res === 'string') return reply.code(503).send({ error: noAnswer(res) })
      if (res.error) return reply.code(409).send({ error: res.error })
      return reply.code(204).send()
    },
  )

  app.get<Route<'getBoardVision'>>(
    '/api/boards/:id/vision',
    { preValidation: requireAuth, schema: fromSpec('getBoardVision') },
    async (req, reply) => {
      const { id } = req.params
      if (!(await bridgeOf(id, req.userId, reply))) return reply
      return withState(id, { op: 'state' }, reply)
    },
  )

  app.get<Route<'getBoardVisionFrame'>>(
    '/api/boards/:id/vision/cameras/:index/frame',
    { preValidation: requireAuth, schema: fromSpec('getBoardVisionFrame') },
    async (req, reply) => {
      const { id, index } = req.params
      if (!(await bridgeOf(id, req.userId, reply))) return reply
      const res = await ask(id, { op: 'frame', cam: index }, reply)
      if (!res) return reply
      if (!res.image) return reply.code(502).send({ error: 'the bridge sent no frame' })
      reply.header('content-type', 'image/jpeg')
      reply.header('cache-control', 'no-store')
      return reply.send(Buffer.from(res.image, 'base64'))
    },
  )

  app.post<Route<'calibrateBoardCamera'>>(
    '/api/boards/:id/vision/cameras/:index/calibrate',
    { preValidation: requireAuth, schema: fromSpec('calibrateBoardCamera') },
    async (req, reply) => {
      const { id, index } = req.params
      if (!(await bridgeOf(id, req.userId, reply))) return reply
      return withState(id, { op: 'calibrate', cam: index, twenty: req.body.twenty }, reply)
    },
  )

  app.post<Route<'fitBoardVision'>>(
    '/api/boards/:id/vision/fit',
    { preValidation: requireAuth, schema: fromSpec('fitBoardVision') },
    async (req, reply) => {
      const { id } = req.params
      if (!(await bridgeOf(id, req.userId, reply))) return reply
      return withState(id, { op: 'fit' }, reply)
    },
  )

  app.post<Route<'finishBoardVision'>>(
    '/api/boards/:id/vision/done',
    { preValidation: requireAuth, schema: fromSpec('finishBoardVision') },
    async (req, reply) => {
      const { id } = req.params
      if (!(await bridgeOf(id, req.userId, reply))) return reply
      if (!(await ask(id, { op: 'done' }, reply))) return reply
      return reply.code(204).send()
    },
  )

  done()
}
