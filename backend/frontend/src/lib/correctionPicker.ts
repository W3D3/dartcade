// Where the dart correction picker floats (DartSlots). It never covers the dartboard, so a dart can
// still be moved on the board while it is open, and it never takes room, so the board never moves:
// it lies over the dart slots like a sheet, reaching away from the board (down when the board is
// above the slots, up when it is below them), and scrolls inside itself when that room runs out.

export type Box = { top: number; bottom: number; left: number; width: number }

export type PickerPlace = {
  /** bits-ui's side, with the offset that lays the picker over the slots instead of beside them. */
  side: 'top' | 'bottom'
  sideOffset: number
  /** From the slots' left edge (align start), keeping the picker on screen. */
  alignOffset: number
  width: number
  maxHeight: number
}

const EDGE = 8
const WIDTH = 440

export function pickerPlace(slots: Box, board: Box | null, viewport: { width: number; height: number }): PickerPlace {
  const width = Math.min(Math.max(slots.width, WIDTH), viewport.width - 2 * EDGE)
  const left = Math.max(EDGE, Math.min(slots.left + (slots.width - width) / 2, viewport.width - EDGE - width))
  const over = -(slots.bottom - slots.top)
  const boardBelow = board !== null && board.top >= slots.bottom - 1
  return boardBelow
    ? { side: 'top', sideOffset: over, alignOffset: left - slots.left, width, maxHeight: slots.bottom - EDGE }
    : { side: 'bottom', sideOffset: over, alignOffset: left - slots.left, width, maxHeight: viewport.height - slots.top - EDGE }
}
