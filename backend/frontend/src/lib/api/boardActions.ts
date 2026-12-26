import { api } from './client'
import type { Board, BoardStatus } from './index'
import { commandError, polledStatus } from '$lib/boardStatus'

/** The board commands (Board Manager's, or the camera source's), one spec operation each. */
export const BOARD_ACTION_PATHS = {
  start: '/api/boards/{id}/start',
  stop: '/api/boards/{id}/stop',
  reset: '/api/boards/{id}/reset',
  calibrate: '/api/boards/{id}/calibrate',
} as const
export type BoardAction = keyof typeof BOARD_ACTION_PATHS

/** Runs a board command: null when it worked, else what to tell the player (commandError). */
export async function runBoardAction(board: Pick<Board, 'id' | 'detectionSource'>, action: BoardAction): Promise<string | null> {
  try {
    const { error, response } = await api.POST(BOARD_ACTION_PATHS[action], { params: { path: { id: board.id } } })
    return error ? commandError(board, response.status, error.error) : null
  } catch {
    return commandError(board, undefined)
  }
}

/** The board's status as its poll answered (polledStatus); null when nothing is known. */
export async function fetchBoardStatus(boardId: string): Promise<BoardStatus | null> {
  try {
    const { data, response } = await api.GET('/api/boards/{id}/status', { params: { path: { id: boardId } } })
    return polledStatus(data, response.status)
  } catch {
    return null
  }
}
