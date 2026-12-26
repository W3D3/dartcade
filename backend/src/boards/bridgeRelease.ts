// Which bridge release this backend offers each board (the Boards page's Update bridge button).
// Design: docs/superpowers/specs/2026-12-04-bridge-releases-design.md
import { warn } from '../log.js'
import semver from 'semver'
import { z } from 'zod'
import { BRIDGE_CHANNELS, channelOfRelease, type BridgeChannel, type BridgeChannelInfo } from '../shared/bridgeChannels.js'

/** The adbridge level this server implements: x-adbridge-level in schema/adbridge-v1.json (pinned by a test). */
export const ADBRIDGE_LEVEL = 5

/** The repo the bridge downloads its releases from (bridge/internal/update builds the same URLs). */
const RELEASES_URL = 'https://api.github.com/repos/W3D3/dartcade/releases?per_page=100'

// A release the bridge can verify publishes these (.github/workflows/release.yml)
const SIGNED_ASSETS = ['SHA256SUMS', 'SHA256SUMS.sig']
// A bridge release says which servers it works with: { "min_server_level": n } (bridge/compat.json)
const COMPAT_ASSET = 'bridge-compat.json'

// Up to the split every app release (vX.Y.Z) carried the bridge; since then bridge-vX.Y.Z does
const LEGACY_TAG = /^v(\d+\.\d+\.\d+)$/
const ANY_TAG = /^(?:bridge-)?v(\d+\.\d+\.\d+)$/
const BRIDGE_TAG = /^bridge-v(\d+\.\d+\.\d+)$/

const ReleasesSchema = z.array(
  z.object({
    tag_name: z.string(),
    draft: z.boolean(),
    prerelease: z.boolean(),
    assets: z.array(z.object({ name: z.string(), browser_download_url: z.string() })),
  }),
)
export type Release = z.output<typeof ReleasesSchema>[number]

const CompatSchema = z.object({ min_server_level: z.number().int().min(1) })

/** A release a bridge can update to: the version it then reports, and the tag it downloads from. */
export type BridgeOffer = { version: string; tag: string }

/**
 * What the boards are offered, by the adbridge level of their bridge. A level 1 bridge downloads
 * only from vX.Y.Z tags, so it gets the newest app release that carried the bridge (that one is
 * level 2), never a pre-release. A level 2 bridge gets the newest release of either kind that
 * works with this server, per channel (shared/bridgeChannels.ts). `channelOf` says which channel
 * each bridge version is out on, for the Boards page.
 */
export type BridgeOffers = {
  level1: BridgeOffer | null
  /** A channel without an entry has nothing to offer. */
  level2: Partial<Record<BridgeChannel, BridgeOffer>>
  channelOf: ReadonlyMap<string, BridgeChannel>
}

export const NO_OFFERS: BridgeOffers = {
  level1: null,
  level2: {},
  channelOf: new Map(),
}

/**
 * The signed, published releases whose tag matches and that `offers` takes, newest first. Only
 * bridge releases are ever offered as a pre-release.
 */
function candidates(
  releases: readonly Release[],
  tag: RegExp,
  offers: (release: Release) => boolean = release => !release.prerelease,
): { offer: BridgeOffer; release: Release }[] {
  return releases
    .flatMap(release => {
      const version = tag.exec(release.tag_name)?.[1]
      if (!version || release.draft || !offers(release)) return []
      if (release.prerelease && !BRIDGE_TAG.test(release.tag_name)) return []
      if (!SIGNED_ASSETS.every(name => release.assets.some(a => a.name === name))) return []
      return [{ offer: { version: `v${version}`, tag: release.tag_name }, release }]
    })
    .sort((a, b) => semver.rcompare(a.offer.version, b.offer.version))
}

/**
 * A bridge release works with this server when its bridge-compat.json asks for no higher level
 * than ADBRIDGE_LEVEL. A missing or malformed file means it doesn't; a failed fetch throws, so a
 * GitHub hiccup keeps the last offers instead of falling back to an older release.
 */
async function fitsThisServer(release: Release, fetchJson: (url: string) => Promise<unknown>): Promise<boolean> {
  const url = release.assets.find(a => a.name === COMPAT_ASSET)?.browser_download_url
  if (!url) return false
  const compat = CompatSchema.safeParse(await fetchJson(url))
  return compat.success && compat.data.min_server_level <= ADBRIDGE_LEVEL
}

/** The offers from GitHub's release list; `fetchJson` reads the bridge releases' compat files. */
export async function pickBridgeReleases(
  releases: readonly Release[],
  fetchJson: (url: string) => Promise<unknown>,
): Promise<BridgeOffers> {
  // The channels ask about the same newest releases: one fetch each
  const fits = new Map<Release, Promise<boolean>>()
  function fitting(release: Release): Promise<boolean> {
    const known = fits.get(release)
    if (known) return known
    const fit = fitsThisServer(release, fetchJson)
    fits.set(release, fit)
    return fit
  }
  async function newest(channel: BridgeChannelInfo): Promise<BridgeOffer | null> {
    for (const { offer, release } of candidates(releases, ANY_TAG, r => channel.prereleases || !r.prerelease)) {
      // An app release's bridge predates the compat files and works with every server
      if (LEGACY_TAG.test(offer.tag) || (await fitting(release))) return offer
    }
    return null
  }
  const level2: BridgeOffers['level2'] = {}
  for (const channel of BRIDGE_CHANNELS) {
    const offer = await newest(channel)
    if (offer) level2[channel.id] = offer
  }
  return {
    level1: candidates(releases, LEGACY_TAG).at(0)?.offer ?? null,
    level2,
    channelOf: new Map(candidates(releases, BRIDGE_TAG, () => true).map(c => [c.offer.version, channelOfRelease(c.release)])),
  }
}

/** What bridge.update carries: the version, and to a level 2 bridge the tag to download it from. */
export type BridgeUpdate = { version: string; tag?: string }

/**
 * The update for a connected bridge on the board's channel, or null when it's current, ahead, a dev
 * build or unknown. Never older than what runs: a board moved back to stable waits for stable to
 * pass its early access build.
 */
export function bridgeUpdateFor(
  bridge: { bridgeVersion?: string | null; bridgeLevel?: number } | undefined,
  offers: BridgeOffers,
  channel: BridgeChannel,
): BridgeUpdate | null {
  const own = semver.parse(bridge?.bridgeVersion)
  const knowsTags = (bridge?.bridgeLevel ?? 1) >= 2
  const offer = knowsTags ? offers.level2[channel] : offers.level1
  if (!own || !offer || !semver.lt(own, offer.version)) return null
  return knowsTags ? offer : { version: offer.version }
}

const FRESH_MS = 60 * 60 * 1000
const RETRY_MS = 5 * 60 * 1000

/**
 * The offers, from GitHub's releases (cached for an hour, retried after 5 minutes on a failure).
 * `offers()` never waits: it answers from the cache and refreshes it in the background.
 */
export function bridgeReleases(backendVersion: string, fetchJson: (url: string) => Promise<unknown> = defaultFetch) {
  let cached = NO_OFFERS
  let nextAt = 0
  let inFlight: Promise<void> | null = null

  function refresh(): Promise<void> {
    // A dev backend offers nothing: no need to ask GitHub
    if (!semver.valid(backendVersion)) return Promise.resolve()
    inFlight ??= fetchJson(RELEASES_URL)
      .then(body => pickBridgeReleases(ReleasesSchema.parse(body), fetchJson))
      .then(offers => {
        cached = offers
        nextAt = Date.now() + FRESH_MS
      })
      .catch((err: unknown) => {
        warn('Could not fetch the bridge releases from GitHub', { err })
        nextAt = Date.now() + RETRY_MS
      })
      .finally(() => {
        inFlight = null
      })
    return inFlight
  }

  return {
    offers(): BridgeOffers {
      if (Date.now() >= nextAt) void refresh()
      return cached
    },
    refresh,
  }
}
export type BridgeReleases = ReturnType<typeof bridgeReleases>

async function defaultFetch(url: string): Promise<unknown> {
  const res = await fetch(url, {
    headers: { accept: 'application/vnd.github+json', 'user-agent': 'dartcade' },
    signal: AbortSignal.timeout(10_000),
  })
  if (!res.ok) throw new Error(`GitHub answered ${res.status}`)
  return res.json()
}
