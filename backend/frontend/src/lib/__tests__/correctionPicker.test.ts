import { describe, it, expect } from 'vitest'
import { pickerPlace, type Box } from '../correctionPicker.js'

const box = (top: number, bottom: number, left: number, width: number): Box => ({ top, bottom, left, width })
// Where the picker ends up, given bits-ui's side, offset and the slots it is anchored to
function rect(slots: Box, place: ReturnType<typeof pickerPlace>, height: number) {
  const h = Math.min(height, place.maxHeight)
  const top = place.side === 'bottom' ? slots.bottom + place.sideOffset : slots.top - place.sideOffset - h
  return { top, bottom: top + h, left: slots.left + place.alignOffset, right: slots.left + place.alignOffset + place.width }
}

describe('the correction picker', () => {
  it('lies over the slots and reaches down when the board is above them (desktop, phone)', () => {
    const slots = box(688, 812, 441, 560)
    const place = pickerPlace(slots, box(88, 560, 485, 472), { width: 1440, height: 900 })
    const r = rect(slots, place, 110)
    expect(r.top).toBe(688)
    expect(r.top).toBeGreaterThanOrEqual(560)
    expect(place.maxHeight).toBe(900 - 688 - 8)
  })

  it('lies over the slots and reaches up when the board is below them (portrait)', () => {
    const slots = box(450, 574, 240, 560)
    const place = pickerPlace(slots, box(640, 1150, 160, 500), { width: 820, height: 1180 })
    const r = rect(slots, place, 260)
    expect(r.bottom).toBe(574)
    expect(r.bottom).toBeLessThanOrEqual(640)
  })

  it('never reaches the board: a tall picker scrolls in the room it has', () => {
    const slots = box(300, 358, 20, 270)
    const board = box(60, 290, 470, 230)
    const place = pickerPlace(slots, board, { width: 844, height: 390 })
    const r = rect(slots, place, 400)
    expect(r.top).toBeGreaterThanOrEqual(board.bottom)
    expect(r.bottom).toBeLessThanOrEqual(390 - 8)
  })

  it('is at least 440 wide where it fits, centred on the slots and kept on screen', () => {
    const narrow = pickerPlace(box(700, 758, 16, 268), null, { width: 390, height: 844 })
    expect(narrow.width).toBe(374)
    expect(16 + narrow.alignOffset).toBe(8)
    const wide = pickerPlace(box(700, 800, 500, 300), null, { width: 1440, height: 900 })
    expect(wide.width).toBe(440)
    expect(500 + wide.alignOffset).toBe(430)
  })
})
