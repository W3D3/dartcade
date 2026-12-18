import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { BRIDGE_CHANNELS, bridgeChannel, channelOfRelease, DEFAULT_BRIDGE_CHANNEL } from './bridgeChannels.js'

const script = (name: string) => readFileSync(new URL(`../../../scripts/${name}`, import.meta.url), 'utf8')
const fromList = Object.fromEntries(BRIDGE_CHANNELS.map(c => [c.id, c.prereleases]))

describe('the bridge channel list', () => {
  it('starts with the default, which takes no pre-release', () => {
    expect(DEFAULT_BRIDGE_CHANNEL).toBe('stable')
    expect(BRIDGE_CHANNELS[0].prereleases).toBe(false)
  })

  it('reads an id no longer in the list as the default', () => {
    expect(bridgeChannel('early').id).toBe('early')
    expect(bridgeChannel('retired').id).toBe(DEFAULT_BRIDGE_CHANNEL)
    expect(bridgeChannel(null).id).toBe(DEFAULT_BRIDGE_CHANNEL)
  })

  it('puts a release in the most cautious channel that offers it', () => {
    expect(channelOfRelease({ prerelease: false })).toBe('stable')
    expect(channelOfRelease({ prerelease: true })).toBe('early')
  })

  it('is the channel table of install-bridge.sh', () => {
    const table = [...script('install-bridge.sh').matchAll(/^ {2}(\w+)\) prereleases=([01]) ;;$/gm)]
    expect(Object.fromEntries(table.map(([, id, pre]) => [id, pre === '1']))).toEqual(fromList)
  })

  it('is the channel table of install-bridge.ps1', () => {
    const table = /^\$channels = @\{ (.*) \}$/m.exec(script('install-bridge.ps1'))?.[1] ?? ''
    const pairs = table.split('; ').map(pair => pair.split(' = '))
    expect(Object.fromEntries(pairs.map(([id, pre]) => [id, pre === '$true']))).toEqual(fromList)
  })
})
