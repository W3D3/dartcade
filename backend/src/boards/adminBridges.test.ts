import { describe, expect, it } from 'vitest'
import { bridgeRow, bridgesView, latestOf, type LiveBridge } from './adminBridges.js'
import { NO_OFFERS, type BridgeOffers } from './bridgeRelease.js'
import type { BridgeBoard } from '../db/boardDiagnostics.js'

const NOW = new Date('2026-12-22T12:00:00Z')
const DAY = 86_400_000
const ago = (days: number) => new Date(NOW.getTime() - days * DAY)

const offers: BridgeOffers = {
  level1: { version: '0.20.0', tag: 'v0.20.0' },
  level2: { stable: { version: '0.21.0', tag: 'bridge-v0.21.0' }, early: { version: '0.22.0', tag: 'bridge-v0.22.0' } },
  channelOf: new Map(),
}

const diag = (over: Partial<NonNullable<BridgeBoard['diagnostics']>> = {}): NonNullable<BridgeBoard['diagnostics']> => ({
  bridge_version: '0.21.0',
  os: 'linux',
  arch: 'arm64',
  run_mode: 'service',
  container: false,
  uptime_s: 60,
  bm_version: '0.27.4',
  bm_flavour: 'headless',
  bm_flavour_from: 'process',
  cameras: { count: 3 },
  paths: {
    ws: { frames: 1, darts: 1, refused: 0, beds_upper: 1, beds_camel: 0 },
    poll: { frames: 0, darts: 0, refused: 0, beds_upper: 0, beds_camel: 0 },
  },
  ...over,
})

const board = (id: string, over: Partial<BridgeBoard> = {}): BridgeBoard => ({
  id,
  name: id,
  createdAt: ago(100),
  ownerId: 'u1',
  ownerName: 'Lena',
  channel: 'stable',
  diagnostics: diag(),
  diagnosticsAt: ago(1),
  source: 'board-manager',
  level: 4,
  seenAt: ago(1),
  ...over,
})

const live = (over: Partial<LiveBridge> = {}): LiveBridge => ({
  version: '0.21.0',
  source: 'board-manager',
  level: 4,
  bmVersion: '0.27.5',
  updatable: true,
  camera: null,
  updateStatus: null,
  ...over,
})

describe('bridgeRow', () => {
  it('takes what a connected bridge says over what was kept', () => {
    const r = bridgeRow(board('a', { diagnostics: diag({ bridge_version: '0.20.0' }) }), live(), offers, NOW)
    expect(r).toMatchObject({
      online: true,
      seenAt: NOW.toISOString(),
      version: '0.21.0',
      bmVersion: '0.27.5',
      update: null,
      updatable: true,
    })
  })

  it('offers an offline bridge the release of its channel', () => {
    expect(bridgeRow(board('a', { diagnostics: diag({ bridge_version: '0.19.0' }) }), null, offers, NOW).update).toBe('0.21.0')
    expect(bridgeRow(board('a', { channel: 'early' }), null, offers, NOW).update).toBe('0.22.0')
  })

  it('shows an old bridge that never sent diagnostics or a stored hello as unknown', () => {
    const r = bridgeRow(board('a', { diagnostics: null, diagnosticsAt: null, source: null, level: null, seenAt: null }), null, offers, NOW)
    expect(r).toMatchObject({
      online: false,
      seenAt: null,
      version: null,
      update: null,
      os: null,
      arch: null,
      source: null,
      level: null,
      bmVersion: null,
    })
  })

  it('has no Board Manager on the cameras source', () => {
    const r = bridgeRow(board('a', { source: 'cameras' }), null, offers, NOW)
    expect(r).toMatchObject({ source: 'cameras', bmVersion: null, bmFlavour: null })
  })

  it('is last seen at the later of its disconnect and its last diagnostics', () => {
    expect(bridgeRow(board('a', { seenAt: ago(3), diagnosticsAt: ago(2) }), null, offers, NOW).seenAt).toBe(ago(2).toISOString())
    expect(bridgeRow(board('a', { seenAt: null, diagnosticsAt: ago(2) }), null, offers, NOW).seenAt).toBe(ago(2).toISOString())
  })
})

describe('bridgesView', () => {
  const rows = [
    bridgeRow(board('online'), live(), offers, NOW),
    bridgeRow(
      board('old', {
        diagnostics: diag({ bridge_version: '0.19.2', os: 'windows', arch: 'amd64' }),
        seenAt: ago(3),
        diagnosticsAt: ago(3),
      }),
      null,
      offers,
      NOW,
    ),
    bridgeRow(
      board('stale', { diagnostics: diag({ bridge_version: '0.9.0' }), seenAt: ago(10), diagnosticsAt: ago(10) }),
      null,
      offers,
      NOW,
    ),
    bridgeRow(
      board('early', {
        channel: 'early',
        source: 'cameras',
        diagnostics: diag({ bridge_version: '0.22.0' }),
        seenAt: ago(0.5),
        diagnosticsAt: ago(0.5),
      }),
      null,
      offers,
      NOW,
    ),
    bridgeRow(board('never', { diagnostics: null, diagnosticsAt: null, source: null, level: null, seenAt: null }), null, offers, NOW),
    bridgeRow(board('dev', { diagnostics: diag({ bridge_version: 'dev' }), seenAt: ago(40), diagnosticsAt: ago(40) }), null, offers, NOW),
  ]
  const v = bridgesView(rows, latestOf(offers), [], NOW)

  it('counts the totals', () => {
    // stale: offline for more than 7 days; on latest: 0.21.0 or newer
    expect(v.totals).toEqual({ total: 5, online: 1, stale: 2, onLatest: 2, early: 1, cameras: 1 })
  })

  it('lists versions newest first, unknown and dev builds last, each against the latest release', () => {
    expect(v.versions.map(c => [c.key, c.state])).toEqual([
      ['0.22.0', 'ahead'],
      ['0.21.0', 'latest'],
      ['0.19.2', 'outdated'],
      ['0.9.0', 'outdated'],
      ['dev', 'unknown'],
    ])
  })

  it('counts OS, detection, Board Manager versions, levels, channels and last seen', () => {
    expect(v.os).toEqual([
      { key: 'linux/arm64', count: 4 },
      { key: 'windows/amd64', count: 1 },
    ])
    expect(v.sources).toEqual([
      { key: 'board-manager', count: 4 },
      { key: 'cameras', count: 1 },
    ])
    expect(v.bmVersions).toEqual([
      { key: '0.27.4', count: 3 },
      { key: '0.27.5', count: 1 },
    ])
    expect(v.levels).toEqual([{ key: '4', count: 5 }])
    expect(v.channels).toEqual([
      { key: 'stable', count: 4 },
      { key: 'early', count: 1 },
    ])
    expect(v.lastSeen).toEqual([
      { key: 'online', count: 1 },
      { key: 'day', count: 1 },
      { key: 'week', count: 1 },
      { key: 'month', count: 1 },
      { key: 'older', count: 1 },
    ])
  })

  it('sorts the table online first, then by last seen', () => {
    expect(v.bridges.map(r => r.id)).toEqual(['online', 'early', 'old', 'stale', 'dev'])
  })

  it('leaves a board whose bridge never connected out of the rows and every count', () => {
    expect(v.bridges.map(r => r.id)).not.toContain('never')
    expect(v.totals.total).toBe(v.bridges.length)
  })

  it('keeps an old bridge that connected once but reported nothing, as an unknown OS', () => {
    const old = bridgeRow(
      board('old', { diagnostics: null, diagnosticsAt: null, source: null, level: null, seenAt: ago(2) }),
      null,
      offers,
      NOW,
    )
    const w = bridgesView([old], latestOf(offers), [], NOW)
    expect(w.bridges).toHaveLength(1)
    expect(w.os).toEqual([{ key: 'unknown', count: 1 }])
  })

  it('has no latest and no on-latest count without a release (a dev server)', () => {
    const dev = bridgesView(rows, latestOf(NO_OFFERS), [], NOW)
    expect(dev.latest).toBeNull()
    expect(dev.totals.onLatest).toBeNull()
    expect(dev.versions.every(c => c.state === 'unknown')).toBe(true)
  })
})
