import { ulid } from 'ulid'
import { db } from '../db/index.js'
import { auth } from './index.js'
import { hashBoardToken } from '../boards/token.js'
import { seedDevAccounts } from './devAccounts.js'

export async function seedDev(): Promise<void> {
  if (process.env.NODE_ENV !== 'development') return

  const adminId = await seedDevAccounts(db, auth)

  const tokenHash = hashBoardToken('dev-bridge-token')
  await db
    .insertInto('boards')
    .values({ id: ulid(), owner_user_id: adminId, name: 'Dev Board', token_hash: tokenHash })
    .onConflict(oc => oc.column('token_hash').doNothing())
    .execute()
}
