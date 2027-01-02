import type { FastifyInstance, FastifyPluginOptions, FastifyReply } from 'fastify'
import type { Kysely } from 'kysely'
import { requireAuth } from '../auth/middleware.js'
import type { Database } from '../db/schema.js'
import { findOwnBoard } from '../boards/own.js'
import {
  deleteWebhook,
  getWebhook,
  insertWebhook,
  listDeliveries,
  listWebhooks,
  rowFields,
  setEnabled,
  setSecret,
  updateWebhook,
  type WebhookFields,
  type WebhookRow,
} from '../db/webhooks.js'
import { sampleEnvelope, WEBHOOK_LIMITS, WebhookInputSchema, type WebhookInput } from '../shared/webhooks/rules.js'
import { newSecret } from '../webhooks/request.js'
import type { WebhooksService } from '../webhooks/service.js'
import { requireFlag } from './flagGate.js'
import { RATE } from './rateLimits.js'
import type { Route } from './route.js'
import { fromSpec } from './spec.js'
import type { components } from '../schema/api.js'

/** `webhooks` omitted (tests that don't send): Send test answers 404. */
type Opts = FastifyPluginOptions & { db: Kysely<Database>; webhooks?: WebhooksService }
type Webhook = components['schemas']['Webhook']

/** A webhook as its owner sees it: header values and the secret never leave the server. */
export function toApi(r: WebhookRow): Webhook {
  return {
    id: r.id,
    name: r.name,
    enabled: r.enabled,
    event: r.event,
    conditions: r.conditions,
    target: r.target,
    boardId: r.board_id,
    method: r.method,
    url: r.url,
    headers: r.headers.map(h => ({ name: h.name, set: true as const })),
    bodyType: r.body_type,
    body: r.body,
    timeoutMs: r.timeout_ms,
    retries: r.retries,
    cooldownS: r.cooldown_s,
    signing: r.signing_secret !== null,
    othersNames: r.others_names,
    createdAt: r.created_at.toISOString(),
    state: {
      paused: r.paused_reason,
      failures: r.consecutive_failures,
      lastAt: r.last_at?.toISOString() ?? null,
      lastOk: r.last_ok,
      lastStatus: r.last_status,
      lastError: r.last_error,
    },
  }
}

const invalid = (reply: FastifyReply, problems: { path: string; message: string }[]) => reply.code(400).send({ error: 'invalid', problems })

/** The form checked, with each header's value filled in from the saved webhook where it wasn't sent. */
async function parse(
  db: Kysely<Database>,
  userId: string,
  body: unknown,
  saved: WebhookRow | null,
): Promise<{ input: WebhookInput; headers: { name: string; value: string }[] } | { problems: { path: string; message: string }[] }> {
  const r = WebhookInputSchema.safeParse(body)
  if (!r.success) return { problems: r.error.issues.map(i => ({ path: i.path.join('.'), message: i.message })) }
  const input = r.data
  const problems: { path: string; message: string }[] = []
  const headers = input.headers.map((h, i) => {
    const value = h.value ?? saved?.headers.find(s => s.name.toLowerCase() === h.name.toLowerCase())?.value
    if (value === undefined) problems.push({ path: `headers.${i}.value`, message: 'Give the header a value' })
    return { name: h.name, value: value ?? '' }
  })
  if (input.target === 'local' && input.boardId !== null && !('board' in (await findOwnBoard(db, input.boardId, userId))))
    problems.push({ path: 'boardId', message: 'Not one of your boards' })
  return problems.length > 0 ? { problems } : { input, headers }
}

function fields(input: WebhookInput, headers: { name: string; value: string }[], secret: string | null): WebhookFields {
  return {
    name: input.name,
    enabled: input.enabled,
    event: input.event,
    conditions: input.conditions,
    target: input.target,
    board_id: input.target === 'local' ? input.boardId : null,
    method: input.method,
    url: input.url,
    headers,
    body_type: input.bodyType,
    body: input.bodyType === 'none' ? '' : input.body,
    timeout_ms: input.timeoutMs,
    retries: input.retries,
    cooldown_s: input.cooldownS,
    signing_secret: secret,
    others_names: input.othersNames,
  }
}

/** A player's webhooks (design: docs/superpowers/specs/2026-12-26-webhooks-design.md): only they reach them. */
export function webhooksApiPlugin(app: FastifyInstance, opts: Opts, done: (err?: Error) => void): void {
  const { db, webhooks } = opts
  const gate = [requireAuth, (req: { userId: string }) => requireFlag(db, 'webhooks.enabled', req.userId)]
  const limitReached = (reply: FastifyReply) => reply.code(409).send({ error: `You can have ${WEBHOOK_LIMITS.perUser} webhooks` })

  app.get<Route<'listWebhooks'>>('/api/webhooks', { preValidation: gate, schema: fromSpec('listWebhooks') }, async req => ({
    webhooks: (await listWebhooks(db, req.userId)).map(toApi),
    limit: WEBHOOK_LIMITS.perUser,
  }))

  app.post<Route<'createWebhook'>>('/api/webhooks', { preValidation: gate, schema: fromSpec('createWebhook') }, async (req, reply) => {
    const parsed = await parse(db, req.userId, req.body, null)
    if ('problems' in parsed) return invalid(reply, parsed.problems)
    const secret = parsed.input.signing ? newSecret() : null
    const row = await insertWebhook(db, req.userId, fields(parsed.input, parsed.headers, secret))
    if (!row) return limitReached(reply)
    return reply.code(201).send({ webhook: toApi(row), signingSecret: secret })
  })

  app.put<Route<'updateWebhook'>>('/api/webhooks/:id', { preValidation: gate, schema: fromSpec('updateWebhook') }, async (req, reply) => {
    const saved = await getWebhook(db, req.userId, req.params.id)
    if (!saved) return reply.code(404).send({ error: 'not found' })
    const parsed = await parse(db, req.userId, req.body, saved)
    if ('problems' in parsed) return invalid(reply, parsed.problems)
    // Signing keeps its secret; turning it on makes one, shown this once
    const fresh = parsed.input.signing && saved.signing_secret === null ? newSecret() : null
    const secret = parsed.input.signing ? (saved.signing_secret ?? fresh) : null
    const row = await updateWebhook(db, req.userId, saved.id, fields(parsed.input, parsed.headers, secret))
    if (!row) return reply.code(404).send({ error: 'not found' })
    return { webhook: toApi(row), signingSecret: fresh }
  })

  app.patch<Route<'setWebhookEnabled'>>(
    '/api/webhooks/:id',
    { preValidation: gate, schema: fromSpec('setWebhookEnabled') },
    async (req, reply) => {
      const row = await setEnabled(db, req.userId, req.params.id, req.body.enabled)
      return row ? toApi(row) : reply.code(404).send({ error: 'not found' })
    },
  )

  app.delete<Route<'deleteWebhook'>>(
    '/api/webhooks/:id',
    { preValidation: gate, schema: fromSpec('deleteWebhook') },
    async (req, reply) => {
      if (!(await deleteWebhook(db, req.userId, req.params.id))) return reply.code(404).send({ error: 'not found' })
      return reply.code(204).send()
    },
  )

  app.post<Route<'duplicateWebhook'>>(
    '/api/webhooks/:id/duplicate',
    { preValidation: gate, schema: fromSpec('duplicateWebhook') },
    async (req, reply) => {
      const r = await getWebhook(db, req.userId, req.params.id)
      if (!r) return reply.code(404).send({ error: 'not found' })
      const secret = r.signing_secret === null ? null : newSecret()
      const copy = await insertWebhook(db, req.userId, {
        ...rowFields(r),
        name: `${r.name} (copy)`.slice(0, WEBHOOK_LIMITS.name),
        enabled: false,
        signing_secret: secret,
      })
      if (!copy) return limitReached(reply)
      return reply.code(201).send({ webhook: toApi(copy), signingSecret: secret })
    },
  )

  app.post<Route<'rotateWebhookSecret'>>(
    '/api/webhooks/:id/secret',
    { preValidation: gate, schema: fromSpec('rotateWebhookSecret') },
    async (req, reply) => {
      const secret = newSecret()
      if (!(await setSecret(db, req.userId, req.params.id, secret))) return reply.code(404).send({ error: 'not found' })
      return { signingSecret: secret }
    },
  )

  app.get<Route<'listWebhookDeliveries'>>(
    '/api/webhooks/:id/deliveries',
    { preValidation: gate, schema: fromSpec('listWebhookDeliveries') },
    async (req, reply) => {
      if (!(await getWebhook(db, req.userId, req.params.id))) return reply.code(404).send({ error: 'not found' })
      const rows = await listDeliveries(db, req.params.id)
      return {
        deliveries: rows.map(d => ({
          id: d.id,
          at: d.at.toISOString(),
          event: d.event,
          test: d.test,
          via: d.via,
          ok: d.ok,
          status: d.status,
          durationMs: d.duration_ms,
          error: d.error,
          excerpt: d.excerpt,
        })),
      }
    },
  )

  app.post<Route<'testWebhook'>>(
    '/api/webhooks/test',
    { preValidation: gate, schema: fromSpec('testWebhook'), config: { rateLimit: RATE.webhookTest } },
    async (req, reply) => {
      if (!webhooks) return reply.code(404).send({ error: 'not found' })
      const saved = req.body.id === null ? null : await getWebhook(db, req.userId, req.body.id)
      if (req.body.id !== null && !saved) return reply.code(404).send({ error: 'not found' })
      const parsed = await parse(db, req.userId, req.body.webhook, saved)
      if ('problems' in parsed) return invalid(reply, parsed.problems)
      const { input, headers } = parsed
      const secret = input.signing ? (saved?.signing_secret ?? newSecret()) : null
      return webhooks.test(
        { id: saved?.id ?? null, ...fields(input, headers, secret) },
        { ...sampleEnvelope(input.event), timestamp: new Date().toISOString() },
      )
    },
  )

  done()
}
