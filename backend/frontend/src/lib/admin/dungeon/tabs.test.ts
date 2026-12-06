import { describe, expect, it } from 'vitest'
import { DEFAULT_TAB, DUNGEON_TABS, findTab, legacyTarget, tabHref } from './tabs'
import tabsSource from './tabs.ts?raw'

// Every page under routes/ and every tab component, as paths
const pages = Object.keys(import.meta.glob('../../../routes/AdminDungeon*.svelte'))
const tabFiles = Object.keys(import.meta.glob('../../components/dungeon/admin/*Tab.svelte'))

describe('the Dungeons & Darts admin tabs', () => {
  it('have unique ids, titles and a first Overview', () => {
    expect(new Set(DUNGEON_TABS.map(t => t.id)).size).toBe(DUNGEON_TABS.length)
    expect(new Set(DUNGEON_TABS.map(t => t.title)).size).toBe(DUNGEON_TABS.length)
    expect(DUNGEON_TABS[0].id).toBe(DEFAULT_TAB)
    expect(DEFAULT_TAB).toBe('overview')
  })

  it('leave no orphan page: the route is the one page, and every tab component is in the table', () => {
    expect(pages.map(p => p.split('/').pop())).toEqual(['AdminDungeon.svelte'])
    for (const f of tabFiles) expect(tabsSource, f).toContain(`/${f.split('/').pop()}`)
  })

  it('every tab loads a component', async () => {
    for (const t of DUNGEON_TABS) expect(typeof (await t.load()).default, t.id).toBe('function')
  }, 60_000)

  it('find a tab by id and give its address', () => {
    expect(findTab('enemies')?.title).toBe('Enemies')
    expect(findTab('nope')).toBeUndefined()
    expect(tabHref('sounds')).toBe('/admin/dungeon/sounds')
  })
})

describe('addresses from before the tabs', () => {
  it('send the lab links to their tab, keeping the lab state', () => {
    expect(legacyTarget(undefined, 'tab=animations&s=abc')).toBe('/admin/dungeon/animations?s=abc')
    expect(legacyTarget(undefined, 'tab=sounds')).toBe('/admin/dungeon/sounds')
  })

  it('leave a tab and the bare page alone, and send an unknown tab to the Overview', () => {
    expect(legacyTarget('enemies', '')).toBeNull()
    expect(legacyTarget(undefined, '')).toBeNull()
    expect(legacyTarget('gone', '')).toBe('/admin/dungeon/overview')
  })
})
