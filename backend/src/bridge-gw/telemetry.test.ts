import { describe, expect, it, vi } from 'vitest'
import { log } from '../log.js'
import { bridgeAckLag, bridgeFrames, bridgeLogs, bridgeTakeoutDuration } from '../telemetry/metrics.js'
import { emitTelemetry, MAX_LOGS_PER_BATCH, type BridgeTelemetry } from './telemetry.js'

const batch = (over: Partial<BridgeTelemetry> = {}): BridgeTelemetry => ({
  sent_at: '2026-12-04T09:00:00Z',
  window_s: 60,
  counters: { bm_connects: 1, bm_disconnects: 0, ws_frames: 40, poll_frames: 12, darts: 6, refused_frames: 0, takeouts: 2 },
  takeout_ms: [1500, 2500],
  outbox: 3,
  ack_lag_ms: 800,
  logs: [{ at: '2026-12-04T08:59:30Z', level: 'warn', msg: 'BM poll failed err=timeout' }],
  logs_dropped: 0,
  ...over,
})
const src = { boardId: 'board-7', bridgeVersion: '0.20.0', bmVersion: '2.2.0', os: 'windows', bmFlavour: 'desktop' as const }

describe('emitTelemetry', () => {
  it('records metrics by bridge version, flavour and OS, never by board', () => {
    const frames = vi.spyOn(bridgeFrames, 'add')
    const takeouts = vi.spyOn(bridgeTakeoutDuration, 'record')
    const lag = vi.spyOn(bridgeAckLag, 'record')
    emitTelemetry(batch(), src)
    const attrs = { 'bridge.version': '0.20.0', 'bm.flavour': 'desktop', os: 'windows' }
    expect(frames).toHaveBeenCalledWith(40, { ...attrs, 'bm.path': 'ws' })
    expect(frames).toHaveBeenCalledWith(12, { ...attrs, 'bm.path': 'poll' })
    // Without an SDK the API hands out one shared no-op histogram, so this spy sees every histogram's records
    expect(takeouts).toHaveBeenCalledWith(1.5, attrs)
    expect(takeouts).toHaveBeenCalledWith(2.5, attrs)
    expect(lag).toHaveBeenCalledWith(0.8, attrs)
    for (const call of [...frames.mock.calls, ...takeouts.mock.calls]) expect(JSON.stringify(call)).not.toContain('board-7')
    vi.restoreAllMocks()
  })

  it("re-emits the bridge's warnings as the server's log lines with the board, at most 20 per batch", () => {
    const warn = vi.spyOn(log, 'warn').mockImplementation(() => undefined)
    const error = vi.spyOn(log, 'error').mockImplementation(() => undefined)
    const count = vi.spyOn(bridgeLogs, 'add')
    const logs = Array.from({ length: 30 }, (_, i) => ({
      at: '2026-12-04T08:59:30Z',
      level: i === 29 ? ('error' as const) : ('warn' as const),
      msg: `line ${i}`,
    }))
    emitTelemetry(batch({ logs, logs_dropped: 4 }), src)
    expect(warn).toHaveBeenCalledWith(
      expect.objectContaining({ boardId: 'board-7', source: 'bridge', bmFlavour: 'desktop' }),
      'bridge: line 10',
    )
    expect(warn).not.toHaveBeenCalledWith(expect.anything(), 'bridge: line 9')
    expect(error).toHaveBeenCalledWith(expect.objectContaining({ boardId: 'board-7' }), 'bridge: line 29')
    expect(warn).toHaveBeenCalledWith(expect.objectContaining({ dropped: 14 }), 'bridge: warnings left out of its telemetry')
    expect(warn.mock.calls.length + error.mock.calls.length).toBe(MAX_LOGS_PER_BATCH + 1)
    expect(count).toHaveBeenCalledWith(29, expect.objectContaining({ 'log.level': 'warn' }))
    expect(count).toHaveBeenCalledWith(14, expect.objectContaining({ 'log.level': 'dropped' }))
    vi.restoreAllMocks()
  })
})
