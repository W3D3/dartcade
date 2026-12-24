import type { Kysely } from 'kysely'
import type { Database } from './schema.js'
import { friendsWith } from './friends.js'

/** A friend a board is shared with, as its owner sees them. */
export type BoardShare = { userId: string; name: string; sharedAt: Date }

/** A board someone else shared with the user, which they may play on now. */
export type SharedBoardRow = { id: string; name: string; owner_user_id: string; owner_name: string }

/** Shares the board with the user; sharing twice changes nothing. */
export async function shareBoard(db: Kysely<Database>, boardId: string, userId: string): Promise<void> {
  await db
    .insertInto('board_shares')
    .values({ board_id: boardId, user_id: userId })
    .onConflict(oc => oc.columns(['board_id', 'user_id']).doNothing())
    .execute()
}

/** False when the board wasn't shared with the user. */
export async function unshareBoard(db: Kysely<Database>, boardId: string, userId: string): Promise<boolean> {
  const row = await db
    .deleteFrom('board_shares')
    .where('board_id', '=', boardId)
    .where('user_id', '=', userId)
    .returning('user_id')
    .executeTakeFirst()
  return row !== undefined
}

/** Every friend the board is shared with, oldest share first. */
export async function sharesOfBoard(db: Kysely<Database>, boardId: string): Promise<BoardShare[]> {
  const rows = await db
    .selectFrom('board_shares as s')
    .innerJoin('user as u', 'u.id', 's.user_id')
    .select(['s.user_id', 'u.name', 's.created_at'])
    .where('s.board_id', '=', boardId)
    .orderBy('s.created_at')
    .orderBy('s.user_id')
    .execute()
  return rows.map(r => ({ userId: r.user_id, name: r.name, sharedAt: r.created_at }))
}

/**
 * The boards shared with the user that they may use now (one board with `boardId`): the share is
 * there, its owner is still their friend and neither has blocked the other in chat.
 */
export function usableShares(db: Kysely<Database>, userId: string, boardId?: string): Promise<SharedBoardRow[]> {
  let q = db
    .selectFrom('board_shares as s')
    .innerJoin('boards as b', 'b.id', 's.board_id')
    .innerJoin('user as o', 'o.id', 'b.owner_user_id')
    .select(['b.id', 'b.name', 'b.owner_user_id', 'o.name as owner_name'])
    .where('s.user_id', '=', userId)
    .where(friendsWith(userId, 'b.owner_user_id'))
    .where(eb =>
      eb.not(
        eb.exists(
          eb
            .selectFrom('chat_blocks as k')
            .select('k.user_id')
            .where(k =>
              k.or([
                k.and([k('k.user_id', '=', k.ref('b.owner_user_id')), k('k.blocked_user_id', '=', userId)]),
                k.and([k('k.blocked_user_id', '=', k.ref('b.owner_user_id')), k('k.user_id', '=', userId)]),
              ]),
            ),
        ),
      ),
    )
  if (boardId !== undefined) q = q.where('b.id', '=', boardId)
  return q.orderBy('o.name').orderBy('b.name').execute()
}

/** Ends every share between two users, either way round (they are no longer friends). */
export async function deleteSharesBetween(db: Kysely<Database>, a: string, b: string): Promise<void> {
  await db
    .deleteFrom('board_shares')
    .where(eb =>
      eb.or([
        eb.and([eb('user_id', '=', b), eb('board_id', 'in', eb.selectFrom('boards').select('id').where('owner_user_id', '=', a))]),
        eb.and([eb('user_id', '=', a), eb('board_id', 'in', eb.selectFrom('boards').select('id').where('owner_user_id', '=', b))]),
      ]),
    )
    .execute()
}
