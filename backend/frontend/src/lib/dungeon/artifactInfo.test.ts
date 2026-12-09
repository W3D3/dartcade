import { describe, expect, it } from 'vitest'
import { ARTIFACTS } from '$shared/dungeon/content/artifacts'
import { artifactInfo, learnArtifacts } from './artifactInfo.svelte'
import { contentName } from './battle'
import { artifactEntry } from './glossary'

describe('the live artifacts', () => {
  it('reads the code’s artifacts until a snapshot says otherwise', () => {
    expect(artifactInfo('pinCushion')).toMatchObject({ name: 'Pin Cushion', description: ARTIFACTS.pinCushion.text })
    expect(artifactInfo('nope')).toBeNull()
  })

  it("shows an admin's edit and new artifact in the glossary, the log and wherever the screen names it", () => {
    learnArtifacts({
      tinderbox: { name: 'Firestarter', rarity: 'rare', trigger: 'On a treble', description: 'Trebles burn for 20.', sprite: 'tinderbox' },
      luckyCharm: {
        name: 'Lucky Charm',
        rarity: 'common',
        trigger: 'On each dart',
        description: 'Your first dart deals +20.',
        sprite: 'pinCushion',
      },
    })
    expect(artifactEntry('tinderbox')).toMatchObject({ title: 'Firestarter', text: 'Trebles burn for 20.' })
    expect(artifactEntry('luckyCharm', 'Lena')).toMatchObject({ title: 'Lucky Charm', kicker: 'Common · Lena · On each dart' })
    expect(contentName('luckyCharm')).toBe('Lucky Charm')
  })
})
