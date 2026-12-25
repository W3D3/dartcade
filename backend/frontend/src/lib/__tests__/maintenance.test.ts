import { describe, it, expect } from 'vitest'
import { bannerState, untilText, windowLine, type Notice } from '../maintenance'

const local = (d: number, h: number, m = 0) => new Date(2026, 11, d, h, m).toISOString()
const notice = (over: Partial<Notice> = {}): Notice => ({ message: 'Server upgrade', tone: 'warning', updatedAt: 'v1', ...over })
const min = 60_000

describe('untilText', () => {
  it.each([
    [30_000, '1 min'],
    [45 * min, '45 min'],
    [60 * min, '1 h'],
    [200 * min, '3 h 20 min'],
    [52 * 60 * min, '2 d 4 h'],
    [48 * 60 * min, '2 d'],
  ])('%i ms reads %s', (ms, text) => expect(untilText(ms)).toBe(text))
})

describe('windowLine', () => {
  it('names the day once when the window starts and ends on it, in the viewer’s time', () => {
    expect(windowLine(notice({ startsAt: local(26, 2), endsAt: local(26, 4) }))).toBe(
      'Planned maintenance: Sat 26 Dec, 02:00 to 04:00 (your time)',
    )
  })
  it('names both days across midnight, and reads a lone start or end', () => {
    expect(windowLine(notice({ startsAt: local(26, 23), endsAt: local(27, 1) }))).toBe(
      'Planned maintenance: Sat 26 Dec, 23:00 to Sun 27 Dec, 01:00 (your time)',
    )
    expect(windowLine(notice({ startsAt: local(26, 2) }))).toBe('Planned maintenance: Sat 26 Dec, 02:00 (your time)')
    expect(windowLine(notice({ endsAt: local(26, 4) }))).toBe('Until Sat 26 Dec, 04:00 (your time)')
    expect(windowLine(notice())).toBeNull()
  })
})

describe('bannerState', () => {
  const start = Date.parse(local(26, 2))
  const windowed = notice({ startsAt: local(26, 2), endsAt: local(26, 4) })

  it('is nothing without a notice or once its end has passed', () => {
    expect(bannerState(null, start)).toBeNull()
    expect(bannerState(windowed, Date.parse(local(26, 4)))).toBeNull()
  })
  it('counts down, cannot be dismissed in the last 15 minutes, then says it is in progress', () => {
    expect(bannerState(windowed, start - 200 * min)).toMatchObject({ phase: 'upcoming', status: 'in 3 h 20 min', dismissible: true })
    expect(bannerState(windowed, start - 15 * min)).toMatchObject({ phase: 'soon', status: 'in 15 min', dismissible: false })
    expect(bannerState(windowed, start)).toMatchObject({ phase: 'live', status: 'Maintenance in progress', dismissible: true })
  })
  it('without a start is a plain notice with no countdown', () => {
    expect(bannerState(notice(), start)).toMatchObject({ phase: 'notice', status: null, window: null, dismissible: true })
  })
})
