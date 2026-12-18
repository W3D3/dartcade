// The bridge release channels a board can be on: the one list the release picker, the API's check,
// the Boards page's dropdown and the install scripts' --channel follow (a test holds the scripts to it).
// A channel is a rule over GitHub's releases, never a version suffix: the bridges refuse a -suffix.
// Design: docs/superpowers/specs/2026-12-16-bridge-channels.md

export type BridgeChannelInfo = {
  id: string
  label: string
  /** The line under the dropdown. */
  description: string
  /** Shown while the board is on this channel or runs a build only it offers; null for none. */
  warning: string | null
  /** Which published GitHub releases it offers: also those marked pre-release, or only the others. */
  prereleases: boolean
}

/** Most cautious first: a release belongs to the first channel that offers it. The first is the default. */
export const BRIDGE_CHANNELS = [
  {
    id: 'stable',
    label: 'Stable',
    description: 'Bridge versions everybody gets.',
    warning: null,
    prereleases: false,
  },
  {
    id: 'early',
    label: 'Early access',
    description: 'Get new bridge versions before everybody else.',
    warning:
      'Early access versions may break dart detection. You can switch back to Stable at any time: your bridge then keeps its version until Stable catches up, or run the install command again for the newest Stable now.',
    prereleases: true,
  },
] as const satisfies readonly BridgeChannelInfo[]

export type BridgeChannel = (typeof BRIDGE_CHANNELS)[number]['id']

export const BRIDGE_CHANNEL_IDS: [BridgeChannel, ...BridgeChannel[]] = [BRIDGE_CHANNELS[0].id, ...BRIDGE_CHANNELS.slice(1).map(c => c.id)]

export const DEFAULT_BRIDGE_CHANNEL: BridgeChannel = BRIDGE_CHANNELS[0].id

/** A stored or sent channel id read back: one no longer in the list is the default. */
export function bridgeChannel(id: string | null | undefined): (typeof BRIDGE_CHANNELS)[number] {
  return BRIDGE_CHANNELS.find(c => c.id === id) ?? BRIDGE_CHANNELS[0]
}

/** The first channel, most cautious first, that offers a published release. */
export function channelOfRelease(release: { prerelease: boolean }): BridgeChannel {
  return (BRIDGE_CHANNELS.find(c => c.prereleases || !release.prerelease) ?? BRIDGE_CHANNELS[0]).id
}
