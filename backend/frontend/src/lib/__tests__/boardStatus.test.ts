import { describe, it, expect } from 'vitest'
import { BRIDGE_DISCONNECTED } from '$shared/boardErrors.js'
import {
  BRIDGE_NOT_ANSWERING,
  NOT_REACHABLE,
  RINGED,
  SPINNING,
  bmDotColor,
  bmShortLabel,
  bmStatusLabel,
  boardStatusOf,
  calibrateHref,
  commandError,
  polledStatus,
} from '../boardStatus.js'

describe('bmDotColor', () => {
  it('is gray while the board is offline, whatever its last status', () => {
    expect(bmDotColor('Running', false)).toBe('gray')
  })

  it('colours the Board Manager states', () => {
    expect(['Running', 'Throw', 'Starting'].map(s => bmDotColor(s, true))).toEqual(['green', 'green', 'green'])
    expect(['Takeout', 'Takeout in progress', 'Stopping'].map(s => bmDotColor(s, true))).toEqual(['yellow', 'yellow', 'yellow'])
    expect(['Calibrating', 'Setup'].map(s => bmDotColor(s, true))).toEqual(['purple', 'purple'])
    expect(['Stopped', 'Error', 'Offline'].map(s => bmDotColor(s, true))).toEqual(['red', 'red', 'red'])
  })

  it('is gray for no status or one it does not know', () => {
    expect(bmDotColor(null, true)).toBe('gray')
    expect(bmDotColor('Something new', true)).toBe('gray')
  })
})

describe('bmStatusLabel', () => {
  it('is the status, a dash while an online board has none, Offline for an offline one', () => {
    expect(bmStatusLabel('Takeout', true)).toBe('Takeout')
    expect(bmStatusLabel(null, true)).toBe('—')
    expect(bmStatusLabel(null, false)).toBe('Offline')
  })
})

describe('busy states', () => {
  it('rings the dot while taking out or calibrating, and spins only while starting or stopping', () => {
    expect([...RINGED].sort()).toEqual(['Calibrating', 'Takeout in progress'])
    expect([...SPINNING].sort()).toEqual(['Starting', 'Stopping'])
    expect([...RINGED].filter(s => SPINNING.has(s))).toEqual([])
  })
})

describe('bmShortLabel', () => {
  it('drops "in progress" and leaves the other labels', () => {
    expect(bmShortLabel('Takeout in progress', true)).toBe('Takeout')
    expect(bmShortLabel('Calibrating', true)).toBe('Calibrating')
    expect(bmShortLabel(null, false)).toBe('Offline')
  })
})

describe('polledStatus', () => {
  const running = { status: 'Throw', running: true, event: null }

  it("is Board Manager's status when it answered", () => {
    expect(polledStatus(running, 200)).toBe(running)
  })

  it('says the Board Manager is not reachable when the bridge could not reach it or did not answer, with a red dot', () => {
    for (const code of [502, 503]) {
      const s = polledStatus(undefined, code)
      expect(s).toEqual({ status: NOT_REACHABLE, running: false, event: null })
      expect(bmDotColor(s!.status, true)).toBe('red')
      expect(bmStatusLabel(s!.status, true)).toBe('Board Manager not reachable')
    }
  })

  it('knows nothing on any other failure', () => {
    expect(polledStatus(undefined, 500)).toBeNull()
  })
})

describe('boardStatusOf', () => {
  const running = { status: 'Throw', running: true, event: null }
  const autodarts = (bmReachable: boolean | null) => ({ detectionSource: 'board-manager' as const, bmReachable })
  const cameras = { detectionSource: 'cameras' as const, bmReachable: null }

  it('is not reachable once the bridge says it lost its Board Manager, whatever the last poll said', () => {
    expect(boardStatusOf(autodarts(false), running)?.status).toBe(NOT_REACHABLE)
  })

  it('is the poll otherwise, also for a bridge that does not say (null)', () => {
    expect(boardStatusOf(autodarts(true), running)).toBe(running)
    expect(boardStatusOf(autodarts(null), running)).toBe(running)
    expect(boardStatusOf(autodarts(null), null)).toBeNull()
  })

  it("is a camera board's own answer, never Board Manager's link", () => {
    const stopped = { status: 'Stopped', running: false, event: null }
    expect(boardStatusOf({ ...cameras, bmReachable: false }, stopped)).toBe(stopped)
  })

  it("blames a camera board's bridge, not a Board Manager, when the poll failed, with a red dot", () => {
    const s = boardStatusOf(cameras, polledStatus(undefined, 502))
    expect(s?.status).toBe(BRIDGE_NOT_ANSWERING)
    expect(bmDotColor(s!.status, true)).toBe('red')
  })
})

describe('calibrateHref', () => {
  it("opens a camera board's calibration on the Boards page; a Board Manager board calibrates by command", () => {
    expect(calibrateHref({ id: 'b1', detectionSource: 'cameras' })).toBe('#/settings/boards?board=b1&calibrate')
    expect(calibrateHref({ id: 'b1', detectionSource: 'board-manager' })).toBeNull()
  })
})

describe('commandError', () => {
  const autodarts = { detectionSource: 'board-manager' as const }

  it('names what did not answer', () => {
    expect(commandError(autodarts, 502)).toMatch(/Board Manager/)
    expect(commandError(autodarts, 503)).toMatch(/bridge/)
    expect(commandError(autodarts, undefined)).toMatch(/try again/i)
  })

  it("tells a friend on a shared board that it isn't theirs to run any more (403)", () => {
    expect(commandError(autodarts, 403)).toMatch(/owner stopped sharing it/)
  })

  it("says the bridge disconnected when the server says so, not that it didn't answer", () => {
    expect(commandError(autodarts, 503, BRIDGE_DISCONNECTED)).toBe(BRIDGE_DISCONNECTED)
    expect(commandError(autodarts, 503, 'board did not answer (update its bridge)')).toMatch(/did not answer/)
  })

  it('never names a Board Manager on a camera board', () => {
    expect(commandError({ detectionSource: 'cameras' }, 502)).not.toMatch(/Board Manager/)
  })
})
