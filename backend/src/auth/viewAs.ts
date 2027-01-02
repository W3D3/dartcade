// An admin's "View as" session (better-auth's impersonation): it sees and plays as the user, but
// can't change how the account signs in or talk for them, and every change it makes is audited.
import type { FastifyReply, FastifyRequest } from 'fastify'
import { APIError, getSessionFromCtx } from 'better-auth/api'
import type { GenericEndpointContext } from '@better-auth/core'
import type { Kysely } from 'kysely'
import type { Database } from '../db/schema.js'
import { log } from '../log.js'

export const VIEW_AS_REFUSAL = "Not available while you're viewing as someone"

/** better-auth routes that change how the account signs in, its email, or its sessions. */
const REFUSED_PATHS = new Set([
  '/change-email',
  '/change-password',
  '/update-user',
  '/delete-user',
  '/delete-user/passkey',
  '/link-social',
  '/unlink-account',
  '/list-sessions',
  '/revoke-session',
  '/revoke-sessions',
  '/revoke-other-sessions',
  '/update-session',
  '/passkey/generate-register-options',
  '/passkey/verify-registration',
  '/passkey/update-passkey',
  '/passkey/delete-passkey',
  '/admin/impersonate-user',
])

const STOP_PATH = '/admin/stop-impersonating'

async function audit(db: Kysely<Database>, adminId: string, action: string, target: string, detail?: object): Promise<void> {
  try {
    await db
      .insertInto('admin_audit')
      .values({ admin_user_id: adminId, action, target, detail: detail ? JSON.stringify(detail) : undefined })
      .execute()
  } catch (err) {
    log.error({ err, action }, 'failed to audit view as')
  }
}

/** better-auth's before hook: refuses the account routes above for a View as session, audits its end. */
export async function viewAsGate(db: Kysely<Database>, ctx: GenericEndpointContext): Promise<void> {
  if (!ctx.path || (!REFUSED_PATHS.has(ctx.path) && ctx.path !== STOP_PATH)) return
  const session = await getSessionFromCtx(ctx)
  // The admin plugin's field, not in better-auth's base session type
  const adminId: unknown = session?.session.impersonatedBy
  if (!session || typeof adminId !== 'string') return
  if (ctx.path === STOP_PATH) {
    log.info({ userId: session.user.id, adminId }, 'impersonation stopped')
    return audit(db, adminId, 'user.impersonate.stop', session.user.id)
  }
  throw new APIError('FORBIDDEN', { message: VIEW_AS_REFUSAL })
}

const READS = new Set(['GET', 'HEAD', 'OPTIONS'])

/** Fastify's onResponse hook: one audit row per change a View as session made through our API. */
export const auditViewAs =
  (db: Kysely<Database>) =>
  async (req: FastifyRequest, reply: FastifyReply): Promise<void> => {
    if (typeof req.impersonatedBy !== 'string' || READS.has(req.method)) return
    await audit(db, req.impersonatedBy, 'user.impersonate.request', req.userId, {
      method: req.method,
      route: req.routeOptions.url,
      status: reply.statusCode,
    })
  }
