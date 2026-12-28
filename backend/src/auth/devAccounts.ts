import { APIError, getSessionFromCtx } from 'better-auth/api'
import type { GenericEndpointContext } from '@better-auth/core'
import type { Kysely } from 'kysely'
import type { Database } from '../db/schema.js'
import { onPreview } from '../preview.js'
import { DEV_ACCOUNTS, DEV_ADMIN_EMAIL, PREVIEW_REFUSAL, devAccountByEmail } from '../shared/devAccounts.js'

/** The seeded passwords, public in this repository: the accounts only exist where NODE_ENV is development. */
const PASSWORDS: Record<string, string> = Object.fromEntries(
  DEV_ACCOUNTS.map(a => [a.email, a.email === DEV_ADMIN_EMAIL ? 'admin1234' : 'darts1234']),
)

export const devPassword = (email: string): string | undefined => PASSWORDS[email.trim().toLowerCase()]

/** The parts of a better-auth instance seeding needs. */
type SeedAuth = {
  api: { signUpEmail(req: { body: { email: string; password: string; name: string; acceptTerms: true } }): Promise<unknown> }
  $context: Promise<{
    password: { hash(pw: string): Promise<string> }
    internalAdapter: { updatePassword(userId: string, hash: string): Promise<void> }
  }>
}

/**
 * Creates the dev accounts, or puts them back as seeded: the seeded password, email verified, not
 * banned, the admin an admin. Runs at every startup, so a preview whose admin someone locked heals on
 * its next restart or deploy. Returns the admin's id.
 */
export async function seedDevAccounts(db: Kysely<Database>, auth: SeedAuth): Promise<string> {
  const ctx = await auth.$context
  for (const { name, email } of DEV_ACCOUNTS) {
    const password = PASSWORDS[email]
    const found = await db.selectFrom('user').select('id').where('email', '=', email).executeTakeFirst()
    if (found) await ctx.internalAdapter.updatePassword(found.id, await ctx.password.hash(password))
    else await auth.api.signUpEmail({ body: { email, password, name, acceptTerms: true } })
    await db
      .updateTable('user')
      .set({
        emailVerified: true,
        banned: false,
        banReason: null,
        banExpires: null,
        ...(email === DEV_ADMIN_EMAIL ? { role: 'admin' } : {}),
      })
      .where('email', '=', email)
      .execute()
  }
  const admin = await db.selectFrom('user').select('id').where('email', '=', DEV_ADMIN_EMAIL).executeTakeFirstOrThrow()
  return admin.id
}

export const isDevUser = async (db: Kysely<Database>, userId: string): Promise<boolean> => {
  const user = await db.selectFrom('user').select('email').where('id', '=', userId).executeTakeFirst()
  return user !== undefined && devAccountByEmail(user.email) !== undefined
}

/** Our own routes' check (an admin setting a dev account's role or ban): refused on a preview. */
export const lockedOnPreview = async (db: Kysely<Database>, userId: string): Promise<boolean> =>
  onPreview() && (await isDevUser(db, userId))

/** Who a better-auth route is refused for on a preview: everyone, the signed-in dev accounts, or when it targets one (body.userId). */
const LOCKED: Record<string, 'anyone' | 'devSelf' | 'devTarget'> = {
  '/delete-user': 'anyone',
  '/delete-user/callback': 'anyone',
  '/delete-user/passkey': 'anyone',
  '/request-password-reset': 'anyone',
  '/reset-password': 'anyone',
  '/reset-password/:token': 'anyone',
  '/change-password': 'devSelf',
  '/change-email': 'devSelf',
  '/admin/set-role': 'devTarget',
  '/admin/set-user-password': 'devTarget',
  '/admin/update-user': 'devTarget',
  '/admin/remove-user': 'devTarget',
  '/admin/ban-user': 'devTarget',
}

/**
 * better-auth's before hook on a preview: nobody can lock the dev accounts others sign in with
 * (their password, email, role, the account itself), and no account is deleted or reset by mail.
 */
export async function previewGate(db: Kysely<Database>, ctx: GenericEndpointContext): Promise<void> {
  const who = ctx.path ? LOCKED[ctx.path] : undefined
  if (!who || !onPreview()) return
  const body: unknown = ctx.body
  const target = body && typeof body === 'object' && 'userId' in body && typeof body.userId === 'string' ? body.userId : null
  const userId = who === 'anyone' ? null : who === 'devTarget' ? target : ((await getSessionFromCtx(ctx))?.user.id ?? null)
  if (who === 'anyone' || (userId !== null && (await isDevUser(db, userId)))) throw new APIError('FORBIDDEN', { message: PREVIEW_REFUSAL })
}
