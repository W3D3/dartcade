import { readFileSync } from 'node:fs'
import { BRIDGE_CHANNELS } from '../shared/bridgeChannels.js'
import { describe, expect, it, vi } from 'vitest'
import {
  ADBRIDGE_LEVEL,
  NO_OFFERS,
  bridgeReleases,
  bridgeUpdateFor,
  pickBridgeReleases,
  type BridgeOffers,
  type Release,
} from './bridgeRelease.js'

const asset = (name: string) => ({ name, browser_download_url: `https://example.test/${name}` })
const compatUrl = (tag: string) => `https://example.test/${tag}/bridge-compat.json`

const signed = (tag: string, extra: Partial<Release> = {}): Release => ({
  tag_name: tag,
  draft: false,
  prerelease: false,
  assets: [
    asset('dartcade-bridge_linux_arm64'),
    asset('SHA256SUMS'),
    asset('SHA256SUMS.sig'),
    ...(tag.startsWith('bridge-') ? [{ name: 'bridge-compat.json', browser_download_url: compatUrl(tag) }] : []),
  ],
  ...extra,
})

/** Answers each compat URL with the level given for its tag; anything else 404s. */
const compat = (levels: Record<string, unknown>) =>
  vi.fn((url: string) => {
    const tag = Object.keys(levels).find(t => url === compatUrl(t))
    if (!tag) return Promise.reject(new Error('404'))
    const level = levels[tag]
    return Promise.resolve(typeof level === 'number' ? { min_server_level: level } : level)
  })

it('pins ADBRIDGE_LEVEL to the schema', () => {
  const schema = JSON.parse(readFileSync(new URL('../../../schema/adbridge-v1.json', import.meta.url), 'utf8'))
  expect(ADBRIDGE_LEVEL).toBe(schema['x-adbridge-level'])
})

describe('pickBridgeReleases', () => {
  it('gives level 1 bridges the newest app release that carried the bridge, level 2 ones the newest of either', async () => {
    const releases = ['v0.18.0', 'v0.20.0', 'v0.21.0', 'bridge-v0.20.1', 'bridge-v0.20.4', 'bridge-v0.20.10'].map(t => signed(t))
    // v0.21.0 is an app release after the split: no bridge on it
    releases[2] = signed('v0.21.0', { assets: [] })
    const offers = await pickBridgeReleases(releases, compat({ 'bridge-v0.20.1': 2, 'bridge-v0.20.4': 2, 'bridge-v0.20.10': 2 }))
    expect(offers.level1).toEqual({ version: 'v0.20.0', tag: 'v0.20.0' })
    expect(offers.level2.stable).toEqual({ version: 'v0.20.10', tag: 'bridge-v0.20.10' })
  })

  it('gives level 2 bridges an app release that is newer than every bridge release', async () => {
    const offers = await pickBridgeReleases([signed('v0.20.1'), signed('bridge-v0.20.0')], compat({ 'bridge-v0.20.0': 2 }))
    expect(offers.level2.stable).toEqual({ version: 'v0.20.1', tag: 'v0.20.1' })
  })

  it('offers the newest bridge release that works with this server', async () => {
    const releases = ['v0.20.0', 'bridge-v0.21.0', 'bridge-v0.22.0', 'bridge-v0.23.0'].map(t => signed(t))
    const fetchJson = compat({ 'bridge-v0.21.0': 2, 'bridge-v0.22.0': ADBRIDGE_LEVEL, 'bridge-v0.23.0': ADBRIDGE_LEVEL + 1 })
    expect((await pickBridgeReleases(releases, fetchJson)).level2.stable).toEqual({ version: 'v0.22.0', tag: 'bridge-v0.22.0' })
    // Newest first, stopping at the first that fits
    expect(fetchJson.mock.calls.map(c => c[0])).toEqual([compatUrl('bridge-v0.23.0'), compatUrl('bridge-v0.22.0')])
  })

  it('skips drafts, prereleases, odd tags, unsigned releases and missing or malformed compat files', async () => {
    const releases = [
      signed('bridge-v0.20.1'),
      signed('bridge-v0.20.9', { draft: true }),
      signed('bridge-v0.20.8', { prerelease: true }),
      signed('bridge-v0.20.7-rc.1'),
      signed('bridge-0.20.6'),
      signed('xbridge-v0.20.5'),
      signed('bridge-v0.20.4', {
        assets: [asset('SHA256SUMS'), { name: 'bridge-compat.json', browser_download_url: compatUrl('bridge-v0.20.4') }],
      }),
      signed('bridge-v0.20.3', { assets: [asset('SHA256SUMS'), asset('SHA256SUMS.sig')] }),
      signed('bridge-v0.20.2'),
      signed('v0.19.9', { draft: true }),
      signed('v0.19.8', { assets: [asset('SHA256SUMS')] }),
      signed('v0.19.1'),
    ]
    const levels = Object.fromEntries(releases.map(r => [r.tag_name, 1]))
    const offers = await pickBridgeReleases(releases, compat({ ...levels, 'bridge-v0.20.2': { min_server_level: 'two' } }))
    expect(offers.level1).toEqual({ version: 'v0.19.1', tag: 'v0.19.1' })
    expect(offers.level2.stable).toEqual({ version: 'v0.20.1', tag: 'bridge-v0.20.1' })
  })

  it('fails rather than fall back to an older release when a compat file cannot be fetched', async () => {
    await expect(pickBridgeReleases([signed('bridge-v0.20.2'), signed('bridge-v0.20.1')], compat({ 'bridge-v0.20.1': 2 }))).rejects.toThrow(
      '404',
    )
  })

  it('offers nothing when there is nothing', async () => {
    expect(await pickBridgeReleases([], compat({}))).toEqual(NO_OFFERS)
  })
})

describe('pickBridgeReleases by channel', () => {
  it('offers every channel of the list, each by its own rule', async () => {
    const releases = [signed('bridge-v0.20.0'), signed('bridge-v0.21.0', { prerelease: true })]
    const offers = await pickBridgeReleases(releases, compat({ 'bridge-v0.20.0': 2, 'bridge-v0.21.0': 2 }))
    for (const channel of BRIDGE_CHANNELS) {
      expect(offers.level2[channel.id]?.version).toBe(channel.prereleases ? 'v0.21.0' : 'v0.20.0')
    }
  })

  const pick = (releases: Release[], levels: Record<string, number> = {}) =>
    pickBridgeReleases(releases, compat({ ...Object.fromEntries(releases.map(r => [r.tag_name, 2])), ...levels }))

  it('never offers stable a pre-release, and early access the newest of both', async () => {
    const offers = await pick([signed('bridge-v0.20.0'), signed('bridge-v0.21.0', { prerelease: true })])
    expect(offers.level2).toEqual({
      stable: { version: 'v0.20.0', tag: 'bridge-v0.20.0' },
      early: { version: 'v0.21.0', tag: 'bridge-v0.21.0' },
    })
    expect(offers.channelOf).toEqual(
      new Map([
        ['v0.20.0', 'stable'],
        ['v0.21.0', 'early'],
      ]),
    )
  })

  it('offers early access a stable release newer than every pre-release', async () => {
    const offers = await pick([signed('bridge-v0.21.0', { prerelease: true }), signed('bridge-v0.21.1')])
    expect(offers.level2.early).toEqual({ version: 'v0.21.1', tag: 'bridge-v0.21.1' })
  })

  it('skips draft, unsigned and too new pre-releases, and app pre-releases', async () => {
    const offers = await pick(
      [
        signed('bridge-v0.20.0'),
        signed('bridge-v0.24.0', { prerelease: true, draft: true }),
        signed('bridge-v0.23.0', { prerelease: true, assets: [asset('SHA256SUMS')] }),
        signed('bridge-v0.22.0', { prerelease: true }),
        signed('v0.30.0', { prerelease: true }),
        signed('bridge-v0.21.0', { prerelease: true }),
      ],
      { 'bridge-v0.22.0': ADBRIDGE_LEVEL + 1 },
    )
    expect(offers.level2.early).toEqual({ version: 'v0.21.0', tag: 'bridge-v0.21.0' })
    expect(offers.level2.stable).toEqual({ version: 'v0.20.0', tag: 'bridge-v0.20.0' })
    expect(offers.level1).toBeNull()
  })

  it('stops calling a release early access once it is promoted', async () => {
    const offers = await pick([signed('bridge-v0.21.0')])
    expect(offers.level2.stable).toEqual(offers.level2.early)
    expect(offers.channelOf.get('v0.21.0')).toBe('stable')
  })
})

describe('bridgeUpdateFor', () => {
  const offers: BridgeOffers = {
    level1: { version: 'v0.20.0', tag: 'v0.20.0' },
    level2: { stable: { version: 'v0.20.3', tag: 'bridge-v0.20.3' }, early: { version: 'v0.21.0', tag: 'bridge-v0.21.0' } },
    channelOf: new Map([
      ['v0.20.3', 'stable'],
      ['v0.21.0', 'early'],
    ]),
  }

  it('gives a level 1 bridge its offer without a tag it would not understand, whatever its channel', () => {
    expect(bridgeUpdateFor({ bridgeVersion: 'v0.19.1' }, offers, 'stable')).toEqual({ version: 'v0.20.0' })
    expect(bridgeUpdateFor({ bridgeVersion: 'v0.19.1', bridgeLevel: 1 }, offers, 'early')).toEqual({ version: 'v0.20.0' })
    expect(bridgeUpdateFor({ bridgeVersion: 'v0.20.0' }, offers, 'stable')).toBeNull()
  })

  it("gives a level 2 bridge its channel's offer with the tag", () => {
    const bridge = { bridgeVersion: 'v0.20.0', bridgeLevel: 2 }
    expect(bridgeUpdateFor(bridge, offers, 'stable')).toEqual({ version: 'v0.20.3', tag: 'bridge-v0.20.3' })
    expect(bridgeUpdateFor(bridge, offers, 'early')).toEqual({ version: 'v0.21.0', tag: 'bridge-v0.21.0' })
    expect(bridgeUpdateFor({ bridgeVersion: 'v0.19.1', bridgeLevel: 2 }, NO_OFFERS, 'stable')).toBeNull()
  })

  it('offers only an update newer than the bridge, so stable never downgrades an early access build', () => {
    expect(bridgeUpdateFor({ bridgeVersion: 'v0.20.3', bridgeLevel: 2 }, offers, 'stable')).toBeNull()
    expect(bridgeUpdateFor({ bridgeVersion: 'v0.21.0', bridgeLevel: 2 }, offers, 'stable')).toBeNull()
    expect(bridgeUpdateFor({ bridgeVersion: 'dev+b503493', bridgeLevel: 2 }, offers, 'early')).toBeNull()
    expect(bridgeUpdateFor({ bridgeVersion: null }, offers, 'stable')).toBeNull()
    expect(bridgeUpdateFor(undefined, offers, 'stable')).toBeNull()
  })
})

describe('bridgeReleases', () => {
  const github = (releases: Release[], levels: Record<string, number> = {}) => {
    const compatFetch = compat(levels)
    return vi.fn((url: string) => (url.startsWith('https://api.github.com/') ? Promise.resolve(releases) : compatFetch(url)))
  }
  const none = NO_OFFERS

  it('answers from the cache, fetching once in the background', async () => {
    const fetchJson = github([signed('v0.9.2'), signed('bridge-v0.9.3')], { 'bridge-v0.9.3': 2 })
    const releases = bridgeReleases('v0.9.0', fetchJson)
    expect(releases.offers()).toEqual(none)
    expect(releases.offers()).toEqual(none)
    await releases.refresh()
    expect(releases.offers().level2.stable).toEqual({ version: 'v0.9.3', tag: 'bridge-v0.9.3' })
    expect(fetchJson).toHaveBeenCalledTimes(2)
  })

  it('never asks GitHub from a dev backend', () => {
    const fetchJson = github([])
    expect(bridgeReleases('dev', fetchJson).offers()).toEqual(none)
    expect(fetchJson).not.toHaveBeenCalled()
  })

  it('keeps the last answer when GitHub fails', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    let fail = false
    const ok = github([signed('v0.9.1')])
    const releases = bridgeReleases('v0.9.0', url => (fail ? Promise.reject(new Error('down')) : ok(url)))
    await releases.refresh()
    fail = true
    await releases.refresh()
    expect(releases.offers().level1).toEqual({ version: 'v0.9.1', tag: 'v0.9.1' })
  })
})
