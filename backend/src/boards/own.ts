import type { Kysely } from 'kysely'
import type { Database } from '../db/schema.js'
import { getBoardById } from '../db/queries.js'
import { usableShares } from '../db/boardShares.js'
import { flagEnabled, loadFlagUser } from '../flags/index.js'

export type BoardRow = NonNullable<Awaited<ReturnType<typeof getBoardById>>>

/** The board if it exists and the user owns it; otherwise why not (each caller answers in its own words). */
export async function findOwnBoard(
  db: Kysely<Database>,
  boardId: string,
  userId: string,
): Promise<{ board: BoardRow } | { problem: 'not_found' | 'not_owner' }> {
  const board = await getBoardById(db, boardId)
  if (!board) return { problem: 'not_found' }
  if (board.owner_user_id !== userId) return { problem: 'not_owner' }
  return { board }
}

/**
 * The board if the user may play on it: they own it, or (with boards.sharing.enabled) its owner
 * shared it with them (`usableShares`). Only for picking a board for a game; managing a board stays
 * `findOwnBoard`'s.
 */
export async function findUsableBoard(
  db: Kysely<Database>,
  boardId: string,
  userId: string,
): Promise<{ board: BoardRow } | { problem: 'not_found' | 'not_owner' }> {
  const board = await getBoardById(db, boardId)
  if (!board) return { problem: 'not_found' }
  if (board.owner_user_id === userId) return { board }
  if (!(await flagEnabled('boards.sharing.enabled', await loadFlagUser(db, userId)))) return { problem: 'not_owner' }
  return (await usableShares(db, userId, boardId)).length > 0 ? { board } : { problem: 'not_owner' }
}

/** Whether the user plays at the board right now: a seat at it in its running game or in an open lobby. */
export type PlaysAt = (boardId: string, userId: string) => Promise<boolean>

/**
 * The board if the user may run its day-to-day commands (its status, start, stop, reset, calibrate):
 * they own it, or they may use it (`findUsableBoard`) and play at it right now (`playsAt`). A share
 * alone is not enough, and ending the share ends this at once.
 */
export async function findControllableBoard(
  db: Kysely<Database>,
  boardId: string,
  userId: string,
  playsAt: PlaysAt,
): Promise<{ board: BoardRow } | { problem: 'not_found' | 'not_owner' }> {
  const usable = await findUsableBoard(db, boardId, userId)
  if (!('board' in usable) || usable.board.owner_user_id === userId) return usable
  return (await playsAt(boardId, userId)) ? usable : { problem: 'not_owner' }
}
