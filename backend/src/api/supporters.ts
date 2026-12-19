// The Supporter badge's routes (schema/api-v1.yaml, tag supporters): the donation platforms' webhooks,
// a player's claim of a donation made with another email, and the admins' list of donations no
// account has yet. The donor's email and the webhook secret are never logged or answered.
import type { FastifyInstance, FastifyPluginOptions } from 'fastify'
import type { Kysely } from 'kysely'
import type { Database } from '../db/schema.js'
import { requireAuth } from '../auth/middleware.js'
import { requireAdmin } from '../auth/admin.js'
import { assignDonation, confirmClaim, recordDonation, requestClaim, unmatchedDonations } from '../db/supporters.js'
import { supporterClaimMail } from '../mail/templates.js'
import type { Mailer } from '../mail/transport.js'
import { kofi } from '../supporters/kofi.js'
import { donorEmail, maskEmail, type DonationProvider } from '../supporters/provider.js'
import { ApiError, notFound } from './errors.js'
import { requireFlag } from './flagGate.js'
import { RATE } from './rateLimits.js'
import { fromSpec } from './spec.js'
import type { Route } from './route.js'

/** A webhook's form body: a few fields, one of them a small JSON event */
const WEBHOOK_BODY_LIMIT = 64 * 1024

type Opts = FastifyPluginOptions & {
  db: Kysely<Database>
  mailer: Mailer | null
  /** The environment holding each provider's secret (its `secretEnv`); unset, its webhook is off */
  env: Record<string, string | undefined>
  /** The app's public address, for the claim link */
  appUrl: string
}

export function supportersApiPlugin(app: FastifyInstance, opts: Opts, done: (err?: Error) => void): void {
  const { db, mailer, env } = opts
  const adminOnly = [requireAuth, requireAdmin]
  const requireBadge = (userId: string) => requireFlag(db, 'support.badge.enabled', userId)

  // Webhooks post forms; scoped to this plugin, so every other route stays JSON only
  app.addContentTypeParser('application/x-www-form-urlencoded', { parseAs: 'string', bodyLimit: WEBHOOK_BODY_LIMIT }, (_req, body, next) =>
    next(null, Object.fromEntries(new URLSearchParams(String(body)))),
  )

  /** A platform's webhook, POST /api/webhooks/<id>: its own request format, the same storing for all */
  function webhook(provider: DonationProvider, operation: 'receiveKofiWebhook'): void {
    app.post(
      `/api/webhooks/${provider.id}`,
      { schema: fromSpec(operation), bodyLimit: WEBHOOK_BODY_LIMIT, config: { rateLimit: RATE.lookup } },
      async (req, reply) => {
        const secret = env[provider.secretEnv]?.trim()
        if (!secret) throw notFound()
        const donation = provider.read(req.body, secret)
        if (donation === 'unauthorized') throw new ApiError(401, { error: 'unauthorized' })
        if (donation === 'malformed') throw new ApiError(400, { error: 'bad request' })
        const { recorded, matched } = await recordDonation(db, donation)
        req.log.info({ provider: provider.id, kind: donation.kind, recorded, matched }, 'donation received')
        return reply.code(204).send()
      },
    )
  }
  webhook(kofi, 'receiveKofiWebhook')

  app.post<Route<'requestSupporterClaim'>>(
    '/api/me/supporter/claim',
    { preValidation: requireAuth, schema: fromSpec('requestSupporterClaim'), config: { rateLimit: RATE.supporterClaim } },
    async (req, reply) => {
      await requireBadge(req.userId)
      if (!mailer) throw new ApiError(503, { error: 'mail is not set up on this server' })
      const email = donorEmail(req.body.email)
      if (!email) throw new ApiError(400, { error: 'that is not an email address' })
      const token = await requestClaim(db, req.userId, email)
      // Never the requester's name: the address may be a stranger's
      if (token) mailer.send(supporterClaimMail(email, `${opts.appUrl}/#/settings/profile?supporter=${token}`))
      return reply.code(204).send()
    },
  )

  app.post<Route<'confirmSupporterClaim'>>(
    '/api/me/supporter/claim/confirm',
    { preValidation: requireAuth, schema: fromSpec('confirmSupporterClaim'), config: { rateLimit: RATE.lookup } },
    async (req, reply) => {
      await requireBadge(req.userId)
      if ((await confirmClaim(db, req.userId, req.body.token)) === 'invalid') {
        throw new ApiError(409, { error: 'this link has expired or was already used' })
      }
      return reply.code(204).send()
    },
  )

  app.get<Route<'listUnmatchedDonations'>>(
    '/api/admin/donations',
    { preValidation: adminOnly, schema: fromSpec('listUnmatchedDonations') },
    async () => {
      const { total, donations } = await unmatchedDonations(db)
      return {
        total,
        donations: donations.map(d => ({
          id: d.id,
          provider: d.provider,
          kind: d.kind,
          email: maskEmail(d.email),
          receivedAt: d.receivedAt.toISOString(),
        })),
      }
    },
  )

  app.post<Route<'assignDonation'>>(
    '/api/admin/donations/:id/assign',
    { preValidation: adminOnly, schema: fromSpec('assignDonation') },
    async (req, reply) => {
      const result = await assignDonation(db, req.userId, req.params.id, req.body.userId)
      if (result === 'not-found') throw notFound()
      if (result === 'no-user') throw new ApiError(400, { error: 'no such account' })
      req.log.info({ targetId: req.body.userId, adminId: req.userId }, 'admin assigned a donation')
      return reply.code(204).send()
    },
  )

  done()
}
