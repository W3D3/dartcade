// Failed password sign-ins counted per account, not per address: guessing one account's password
// from many addresses still stops. Passkeys and Discord keep working while an account is locked.
import { APIError, isAPIError } from 'better-auth/api'
import type { GenericEndpointContext } from '@better-auth/core'

export const LOCKOUT = { failures: 10, windowMs: 15 * 60_000 }

/** Accounts counted before the expired ones are dropped: an email nobody retries would otherwise stay. */
const SWEEP_AT = 1000

const emailOf = (ctx: GenericEndpointContext): string | null => {
  const body: unknown = ctx.body
  return body && typeof body === 'object' && 'email' in body && typeof body.email === 'string' ? body.email.trim().toLowerCase() : null
}

// shortcut: kept in memory, as one backend serves a database; move it to the database if that changes
export function signInLockout(now = () => Date.now(), sweepAt = SWEEP_AT) {
  const failed = new Map<string, { count: number; since: number }>()
  const expired = (entry: { since: number }) => now() - entry.since >= LOCKOUT.windowMs
  const current = (email: string) => {
    const entry = failed.get(email)
    if (entry && expired(entry)) failed.delete(email)
    return failed.get(email)
  }
  return {
    /** How many accounts have failures counted. */
    get tracked(): number {
      return failed.size
    },
    /** better-auth's before hook: refuses a password sign-in to an account with too many recent failures. */
    before(ctx: GenericEndpointContext): void {
      const email = ctx.path === '/sign-in/email' ? emailOf(ctx) : null
      const entry = email ? current(email) : undefined
      if (!entry || entry.count < LOCKOUT.failures) return
      const minutes = Math.ceil((entry.since + LOCKOUT.windowMs - now()) / 60_000)
      throw new APIError('TOO_MANY_REQUESTS', {
        message: `Too many failed sign-ins for this account. Try again in ${minutes} minute${minutes === 1 ? '' : 's'}, or use a passkey.`,
      })
    },
    /** better-auth's after hook, with what the route returned: counts a wrong password, forgets the count on a sign-in. */
    after(ctx: GenericEndpointContext, returned: unknown): void {
      const email = ctx.path === '/sign-in/email' ? emailOf(ctx) : null
      if (!email) return
      if (!isAPIError(returned)) failed.delete(email)
      else if (returned.statusCode === 401) {
        const entry = current(email)
        if (!entry && failed.size >= sweepAt) for (const [key, old] of failed) if (expired(old)) failed.delete(key)
        failed.set(email, entry ? { ...entry, count: entry.count + 1 } : { count: 1, since: now() })
      }
    },
  }
}
