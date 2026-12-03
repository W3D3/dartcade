import { describe, expect, it } from 'vitest'
import { ARTIFACTS } from '$shared/dungeon/content/artifacts'
import { CLASSES } from '$shared/dungeon/content/classes'
import { loadoutOf } from '$lib/dungeon/loadout'
import { hero } from './dungeonFixtures'

describe('loadoutOf', () => {
  it('reads the class passive and each artifact from the live content', () => {
    const l = loadoutOf(hero(0, { artifacts: ['pinCushion', 'tinderbox'], block: 5 }), 'Lena')
    expect(l.passive?.description).toBe(CLASSES.brawler.description)
    expect(l.artifacts.map(a => [a.id, a.description, a.trigger])).toEqual([
      ['pinCushion', ARTIFACTS.pinCushion.description, 'On each dart'],
      ['tinderbox', ARTIFACTS.tinderbox.description, 'On a treble'],
    ])
    expect(l).toMatchObject({ hp: 70, maxHp: 80, block: 5, dead: false })
  })
  it('marks a downed hero and tolerates no class and no artifacts', () => {
    const l = loadoutOf(hero(1, { hp: 0, classId: null }), 'Max')
    expect(l).toMatchObject({ dead: true, passive: null, artifacts: [] })
  })
  it('skips an artifact id the content no longer has', () => {
    expect(loadoutOf(hero(0, { artifacts: ['gone' as never, 'pinCushion'] }), 'Lena').artifacts).toHaveLength(1)
  })
})
