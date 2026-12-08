import { describe, expect, it } from 'vitest'
import { BoardResetter, resetBlocker, type ResetDeps } from './reset.js'

function setup(over: Partial<ResetDeps> = {}) {
  const timers: { ms: number; fn: () => void }[] = []
  const resets: string[] = []
  const outcomes: string[] = []
  const logs: string[] = []
  let dartsOpen = false
  const r = new BoardResetter({
    enabled: () => Promise.resolve(true),
    online: () => true,
    dartsOpen: () => dartsOpen,
    reset: b => {
      resets.push(b)
      return Promise.resolve({ ok: true })
    },
    later: (ms, fn) => void timers.push({ ms, fn }),
    info: message => void logs.push(message),
    warn: message => void logs.push(message),
    count: o => void outcomes.push(o),
    ...over,
  })
  // Runs the timers due so far, then lets the reset's awaits settle
  const elapse = async () => {
    for (const t of timers.splice(0)) t.fn()
    await new Promise(res => setTimeout(res, 0))
  }
  return { r, timers, resets, outcomes, logs, elapse, openDarts: (on: boolean) => (dartsOpen = on) }
}

describe('resetting the board after a light effect', () => {
  it('resets a clear board once the light settled', async () => {
    const { r, timers, resets, outcomes, logs, elapse } = setup()
    r.schedule('b1', 1500, 'turn')
    expect(timers.map(t => t.ms)).toEqual([1500])
    expect(resets).toEqual([])
    await elapse()
    expect(resets).toEqual(['b1'])
    expect(outcomes).toEqual(['sent'])
    expect(logs).toEqual(['board reset after lights'])
  })

  it('a dart during the settle time cancels it, and says why', async () => {
    const { r, resets, outcomes, logs, elapse } = setup()
    r.schedule('b1', 1500, 'turn')
    r.onBoardEvent('b1', 'dart.detected')
    await elapse()
    expect(resets).toEqual([])
    expect(outcomes).toEqual(['dart in visit'])
    expect(logs).toEqual(['board reset skipped: dart in visit'])
  })

  it('never resets while darts of the visit are on the board, until the takeout finished', async () => {
    const { r, resets, outcomes, elapse } = setup()
    r.onBoardEvent('b1', 'visit.opened')
    r.schedule('b1', 1500, 'turn')
    await elapse()
    r.onBoardEvent('b1', 'takeout.started')
    r.schedule('b1', 1500, 'turn')
    await elapse()
    expect(resets).toEqual([])
    expect(outcomes).toEqual(['dart in visit', 'takeout in progress'])
    r.onBoardEvent('b1', 'takeout.finished')
    r.schedule('b1', 1500, 'turn')
    await elapse()
    expect(resets).toEqual(['b1'])
  })

  it('a takeout starting during the settle time cancels it', async () => {
    const { r, resets, outcomes, elapse } = setup()
    r.schedule('b1', 1500, 'turn')
    r.onBoardEvent('b1', 'takeout.started')
    await elapse()
    expect(resets).toEqual([])
    expect(outcomes).toEqual(['takeout in progress'])
  })

  it('a newer light change replaces the reset due: one reset per settle window', async () => {
    const { r, resets, elapse } = setup()
    r.schedule('b1', 1500, 'turn')
    r.schedule('b1', 1500, 'turn')
    await elapse()
    expect(resets).toEqual(['b1'])
  })

  it('resets at most once between two takeouts, so a reset never sets off another', async () => {
    const { r, resets, outcomes, elapse } = setup()
    r.schedule('b1', 1500, 'turn')
    await elapse()
    r.onBoardEvent('b1', 'visit.cleared')
    r.schedule('b1', 1500, 'lobby')
    await elapse()
    expect(resets).toEqual(['b1'])
    expect(outcomes).toEqual(['sent', 'already reset'])
    r.onBoardEvent('b1', 'takeout.finished')
    r.schedule('b1', 1500, 'turn')
    await elapse()
    expect(resets).toEqual(['b1', 'b1'])
  })

  it('skips a board switched off, offline or with an open dart in its game', async () => {
    for (const [over, open, why] of [
      [{ enabled: () => Promise.resolve(false) }, false, 'switched off'],
      [{ online: () => false }, false, 'offline'],
      [{}, true, 'darts in game'],
    ] as const) {
      const { r, resets, outcomes, elapse, openDarts } = setup(over)
      openDarts(open)
      r.schedule('b1', 1500, 'turn')
      await elapse()
      expect(resets).toEqual([])
      expect(outcomes).toEqual([why])
    }
  })

  it('a reset Board Manager refuses is counted and warned', async () => {
    const { r, outcomes, logs, elapse } = setup({ reset: () => Promise.resolve({ ok: false, error: 'board offline' }) })
    r.schedule('b1', 1500, 'turn')
    await elapse()
    expect(outcomes).toEqual(['failed'])
    expect(logs).toEqual(['board reset after lights failed'])
  })

  it('each board goes its own way', async () => {
    const { r, resets, elapse } = setup()
    r.schedule('b1', 1500, 'turn')
    r.schedule('b2', 1500, 'turn')
    r.onBoardEvent('b2', 'dart.detected')
    await elapse()
    expect(resets).toEqual(['b1'])
  })
})

describe('resetBlocker', () => {
  const clear = { enabled: true, online: true, dartInVisit: false, takeout: false, dartsOpen: false, resetSinceTakeout: false }
  it('lets a clear board reset and names the first thing in the way otherwise', () => {
    expect(resetBlocker(clear)).toBeNull()
    expect(resetBlocker({ ...clear, takeout: true, dartInVisit: true })).toBe('takeout in progress')
    expect(resetBlocker({ ...clear, enabled: false, online: false })).toBe('switched off')
  })
})
