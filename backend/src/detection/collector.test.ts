import { describe, it, expect, vi } from 'vitest'
import { SampleCollector, collectFlagsOn, maxSampleBytes } from './collector.js'
import type { DetectionSource } from '../bridge-gw/connections.js'
import { visionPart } from '../test/visionSamples.js'

const jpeg = Buffer.from('x')

/** Feeds the takeout's round (seq 10) and a dart's (seq 14) to board b1. */
async function throwOne(c: SampleCollector, data: unknown = { source_seq: 14 }, source: DetectionSource = 'board-manager') {
  for (const cam of [0, 1, 2]) c.still('b1', { cam, source_seq: 10 }, jpeg)
  c.event('b1', 'dart.detected', data, 'ev14', { source, bmVersion: source === 'board-manager' ? '2.1.0' : null })
  for (const cam of [0, 1, 2]) c.still('b1', { cam, source_seq: 14, previous_seq: 10 }, jpeg)
  await new Promise(r => setTimeout(r, 0))
}

describe('SampleCollector', () => {
  it('stores a complete sample when the board shares', async () => {
    const save = vi.fn(() => Promise.resolve())
    await throwOne(new SampleCollector({ tell: vi.fn(), shares: () => Promise.resolve(true), save, warn: vi.fn() }))
    expect(save).toHaveBeenCalledOnce()
    expect(save).toHaveBeenCalledWith(expect.objectContaining({ boardId: 'b1', bridgeEventId: 'ev14', bmVersion: '2.1.0' }))
  })

  it("keeps nothing from a board that doesn't share", async () => {
    const save = vi.fn(() => Promise.resolve())
    await throwOne(new SampleCollector({ tell: vi.fn(), shares: () => Promise.resolve(false), save, warn: vi.fn() }))
    expect(save).not.toHaveBeenCalled()
  })

  it('ignores the combined still, stills after no event and darts without a source_seq', async () => {
    const save = vi.fn(() => Promise.resolve())
    const c = new SampleCollector({ tell: vi.fn(), shares: () => Promise.resolve(true), save, warn: vi.fn() })
    c.still('b1', { cam: 3, source_seq: 14, previous_seq: 10 }, jpeg)
    c.still('b1', { cam: 0 }, jpeg)
    await throwOne(c, {})
    expect(save).not.toHaveBeenCalled()
  })

  it("keeps no warped stills of a camera board's dart", async () => {
    const save = vi.fn(() => Promise.resolve())
    await throwOne(new SampleCollector({ tell: vi.fn(), shares: () => Promise.resolve(true), save, warn: vi.fn() }), undefined, 'cameras')
    expect(save).not.toHaveBeenCalled()
  })

  it("keeps a camera board's dart from its frames, asking with the board's source", async () => {
    const save = vi.fn(() => Promise.resolve())
    const shares = vi.fn(() => Promise.resolve(true))
    const c = new SampleCollector({ tell: vi.fn(), shares, save, warn: vi.fn() })
    c.event('b1', 'dart.detected', { source_seq: 14 }, 'ev14', { source: 'cameras', bmVersion: null })
    c.visionPart('b1', visionPart(14, 0, 1))
    await new Promise(r => setTimeout(r, 0))
    expect(shares).toHaveBeenCalledWith('b1', 'cameras')
    expect(save).toHaveBeenCalledWith(expect.objectContaining({ bridgeEventId: 'ev14', vision: expect.objectContaining({ index: 0 }) }))
  })

  it("tells the board's bridge whether to send its frames", async () => {
    const tell = vi.fn()
    const shares = vi.fn((_: string, source: DetectionSource) => Promise.resolve(source === 'cameras'))
    new SampleCollector({ tell, shares, save: vi.fn(), warn: vi.fn() }).announce('b1')
    await new Promise(r => setTimeout(r, 0))
    expect(tell).toHaveBeenCalledWith('b1', true)
  })

  it('logs a failed save instead of throwing', async () => {
    const warn = vi.fn()
    await throwOne(
      new SampleCollector({ tell: vi.fn(), shares: () => Promise.resolve(true), save: () => Promise.reject(new Error('disk full')), warn }),
    )
    expect(warn).toHaveBeenCalledWith(
      'dart sample not stored',
      expect.objectContaining({ bridgeEventId: 'ev14', err: new Error('disk full') }),
    )
  })
})

describe('maxSampleBytes', () => {
  it('defaults to 20 GB, and 0 or garbage turns collection off', () => {
    expect(maxSampleBytes({})).toBe(20 * 1024 ** 3)
    expect(maxSampleBytes({ DART_SAMPLES_MAX_GB: '0.5' })).toBe(512 * 1024 ** 2)
    expect(maxSampleBytes({ DART_SAMPLES_MAX_GB: '0' })).toBe(0)
    expect(maxSampleBytes({ DART_SAMPLES_MAX_GB: 'lots' })).toBe(0)
  })
})

describe('collectFlagsOn', () => {
  const on =
    (...keys: string[]) =>
    (key: string) =>
      Promise.resolve(keys.includes(key))

  it('keeps a Board Manager board only with its own flag, a camera board with the vision flag', async () => {
    const global = 'detection.collect.enabled'
    expect(await collectFlagsOn('board-manager', on(global))).toBe(false)
    expect(await collectFlagsOn('board-manager', on(global, 'detection.collect.boardmanager.enabled'))).toBe(true)
    expect(await collectFlagsOn('cameras', on(global, 'boards.vision.enabled'))).toBe(true)
    expect(await collectFlagsOn('cameras', on(global, 'detection.collect.boardmanager.enabled'))).toBe(false)
    expect(await collectFlagsOn('cameras', on('boards.vision.enabled'))).toBe(false)
  })
})
