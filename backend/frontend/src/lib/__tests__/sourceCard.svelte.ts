import type { Board } from '$lib/api'

// Props for SourceCard whose board the test replaces, as the Boards page does when the board reconnects.
export function sourceCardProps(board: Board, onchanged: () => void, oncalibrate?: () => void) {
  const props = $state({ board, onchanged, oncalibrate })
  return props
}
