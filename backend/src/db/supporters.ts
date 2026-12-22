// Donations and the Supporter badge they give (migration 101). A donation matched to an account
// gives it the badge and drops the email; an unmatched one keeps it 12 months so its donor can
// still claim it (a one-time link mailed to that address) or an admin can hand it to an account.
import { createHash, randomBytes } from 'node:crypto'
import { sql, type Kysely } from 'kysely'
import type { Database } from './schema.js'
import { grantSupporter } from './progression.js'
import type { Donation } from '../supporters/provider.js'

/** How long an unmatched donation is kept for a claim. */
export const UNMATCHED_KEEP_DAYS = 365
/** How long a claim link works. */
export const CLAIM_TTL_MS = 60 * 60 * 1000

const hash = (token: string) => createHash('sha256').update(token).digest('hex')

/** Gives `userId` the donation `id` and the badge; the email goes, as it was only kept to match. */
async function match(trx: Kysely<Database>, id: string, userId: string, at: Date): Promise<void> {
  await trx.updateTable('supporter_donations').set({ matched_user_id: userId, matched_at: at, email: null }).where('id', '=', id).execute()
  await grantSupporter(trx, userId, `donation:${id}`, at)
}

/**
 * Stores a donation once (a redelivered webhook changes nothing) and, when its email is a
 * verified account's, gives that account the badge. `recorded`: it was new; `matched`: an account got it.
 */
export async function recordDonation(db: Kysely<Database>, d: Donation, at = new Date()): Promise<{ recorded: boolean; matched: boolean }> {
  return db.transaction().execute(async trx => {
    const row = await trx
      .insertInto('supporter_donations')
      .values({
        provider: d.provider,
        external_id: d.externalId,
        kind: d.kind,
        email: d.email,
        amount_cents: d.amountCents,
        currency: d.currency,
        received_at: at,
      })
      .onConflict(oc => oc.columns(['provider', 'external_id']).doNothing())
      .returning('id')
      .executeTakeFirst()
    if (!row) return { recorded: false, matched: false }
    const user = d.email
      ? await trx
          .selectFrom('user')
          .select('id')
          .where(sql<string>`lower(email)`, '=', d.email)
          .where('emailVerified', '=', true)
          .executeTakeFirst()
      : undefined
    if (user) await match(trx, row.id, user.id, at)
    return { recorded: true, matched: user !== undefined }
  })
}

export type UnmatchedDonation = { id: string; provider: string; kind: Donation['kind']; email: string | null; receivedAt: Date }

/** The donations no account has yet, newest first (at most 200). */
export async function unmatchedDonations(db: Kysely<Database>): Promise<{ total: number; donations: UnmatchedDonation[] }> {
  const [rows, count] = await Promise.all([
    db
      .selectFrom('supporter_donations')
      .select(['id', 'provider', 'kind', 'email', 'received_at'])
      .where('matched_user_id', 'is', null)
      .orderBy('received_at', 'desc')
      .limit(200)
      .execute(),
    db
      .selectFrom('supporter_donations')
      .select(sql<number>`count(*)::int`.as('n'))
      .where('matched_user_id', 'is', null)
      .executeTakeFirstOrThrow(),
  ])
  return {
    total: count.n,
    donations: rows.map(r => ({ id: r.id, provider: r.provider, kind: r.kind, email: r.email, receivedAt: r.received_at })),
  }
}

/** An admin hands an unmatched donation to an account (the donor used another email), with an audit row. */
export async function assignDonation(
  db: Kysely<Database>,
  adminId: string,
  donationId: string,
  userId: string,
): Promise<'ok' | 'not-found' | 'no-user'> {
  return db.transaction().execute(async trx => {
    const donation = await trx
      .selectFrom('supporter_donations')
      .select(['id', 'provider'])
      .where('id', '=', donationId)
      .where('matched_user_id', 'is', null)
      .forUpdate()
      .executeTakeFirst()
    if (!donation) return 'not-found'
    if (!(await trx.selectFrom('user').select('id').where('id', '=', userId).executeTakeFirst())) return 'no-user'
    await match(trx, donation.id, userId, new Date())
    await trx
      .insertInto('admin_audit')
      .values({
        admin_user_id: adminId,
        action: 'user.supporter.assign',
        target: userId,
        detail: JSON.stringify({ donationId: donation.id, provider: donation.provider }),
      })
      .execute()
    return 'ok'
  })
}

/**
 * A signed-in player says they donated with `email`. Only when an unmatched donation has it, a
 * claim is stored (its token hashed) and the token returned, for the link mailed to that address;
 * null otherwise, which the caller must not tell apart.
 */
export async function requestClaim(db: Kysely<Database>, userId: string, email: string, at = new Date()): Promise<string | null> {
  const donation = await db
    .selectFrom('supporter_donations')
    .select('id')
    .where('email', '=', email)
    .where('matched_user_id', 'is', null)
    .executeTakeFirst()
  if (!donation) return null
  const token = randomBytes(32).toString('base64url')
  await db
    .insertInto('supporter_claims')
    .values({ token_hash: hash(token), user_id: userId, email, expires_at: new Date(at.getTime() + CLAIM_TTL_MS), created_at: at })
    .execute()
  return token
}

/**
 * Opens a claim link: the signed-in account that asked for it gets every unmatched donation made
 * with that email, and the badge. Once only; 'invalid' for an unknown, used, expired or someone
 * else's link, or when nothing is left to claim.
 */
export async function confirmClaim(db: Kysely<Database>, userId: string, token: string, at = new Date()): Promise<'ok' | 'invalid'> {
  return db.transaction().execute(async trx => {
    const claim = await trx
      .deleteFrom('supporter_claims')
      .where('token_hash', '=', hash(token))
      .where('user_id', '=', userId)
      .where('expires_at', '>', at)
      .returning('email')
      .executeTakeFirst()
    if (!claim) return 'invalid'
    const donations = await trx
      .selectFrom('supporter_donations')
      .select('id')
      .where('email', '=', claim.email)
      .where('matched_user_id', 'is', null)
      .forUpdate()
      .execute()
    for (const d of donations) await match(trx, d.id, userId, at)
    // Its other links for that address are spent too
    await trx.deleteFrom('supporter_claims').where('user_id', '=', userId).where('email', '=', claim.email).execute()
    return donations.length > 0 ? 'ok' : 'invalid'
  })
}

/** The sweep: unmatched donations past their year and expired claim links go. */
export async function pruneSupporters(db: Kysely<Database>, now = new Date()): Promise<void> {
  const cutoff = new Date(now.getTime() - UNMATCHED_KEEP_DAYS * 86_400_000)
  await db.deleteFrom('supporter_donations').where('matched_user_id', 'is', null).where('received_at', '<', cutoff).execute()
  await db.deleteFrom('supporter_claims').where('expires_at', '<', now).execute()
}
