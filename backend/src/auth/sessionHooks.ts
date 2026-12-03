import type { Kysely } from 'kysely'
import type { Database } from '../db/schema.js'
import { errorLog, lastLoginHooks } from './lastLogin.js'
import { log as appLog } from '../log.js'

type Log = { error(msg: string, err: unknown): void }

/**
 * better-auth's session hooks. A sign-in stamps last_login_at (lastLogin.ts). An admin's
 * impersonation session (impersonatedBy set) is not a sign-in of the user it shows: it leaves their
 * last login alone and writes an admin_audit row instead. A failed audit write is logged, never thrown.
 */
export function sessionHooks(db: Kysely<Database>, log: Log = errorLog) {
  const stampLastLogin = lastLoginHooks(db, log).session.create.after
  return {
    session: {
      create: {
        after: async (session: { userId: string; impersonatedBy?: string | null }, ctx?: { path?: string } | null): Promise<void> => {
          if (typeof session.impersonatedBy !== 'string') {
            // The path says how: /sign-in/email, /callback/discord, /passkey/verify-authentication, /sign-up/email, /verify-email
            appLog.info({ userId: session.userId, via: ctx?.path }, 'signed in')
            return stampLastLogin(session)
          }
          appLog.info({ userId: session.userId, adminId: session.impersonatedBy }, 'impersonation started')
          try {
            await db
              .insertInto('admin_audit')
              .values({ admin_user_id: session.impersonatedBy, action: 'user.impersonate', target: session.userId })
              .execute()
          } catch (err) {
            log.error('Failed to audit impersonation', err)
          }
        },
      },
    },
  }
}
