import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushSync, mount, unmount } from 'svelte'

// Each tab's code is a stub that counts its loads, so what a tab brings is only fetched when it opens
const { loaded, stub } = vi.hoisted(() => {
  const loaded: string[] = []
  const stub = (name: string) => () => {
    loaded.push(name)
    return {
      default: function Stub(anchor: Comment) {
        anchor.before(document.createTextNode(`tab:${name}`))
      },
    }
  }
  return { loaded, stub }
})
vi.mock('$lib/components/dungeon/admin/OverviewTab.svelte', stub('overview'))
vi.mock('$lib/components/dungeon/admin/EnemiesTab.svelte', stub('enemies'))
vi.mock('$lib/components/dungeon/admin/ArtifactsTab.svelte', stub('artifacts'))
vi.mock('$lib/components/dungeon/admin/SegmentsTab.svelte', stub('segments'))
vi.mock('$lib/components/dungeon/admin/ArtTab.svelte', stub('art'))
vi.mock('$lib/components/dungeon/admin/PlaygroundTab.svelte', stub('playground'))
vi.mock('$lib/components/dungeon/admin/SimulateTab.svelte', stub('simulate'))
vi.mock('$lib/components/dungeon/lab/AnimationLab.svelte', stub('animations'))
vi.mock('$lib/components/dungeon/audio/SoundLab.svelte', stub('sounds'))

const Layout = (await import('$lib/components/dungeon/admin/DungeonAdminLayout.svelte')).default
const { guardUnsaved } = await import('$lib/admin/dungeon/guard.svelte')
const { DUNGEON_TABS } = await import('$lib/admin/dungeon/tabs')

describe('the Dungeons & Darts admin page', () => {
  let target: HTMLElement
  let app: ReturnType<typeof mount>
  const open = async (tab?: string) => {
    app = mount(Layout, { target, props: { tab } })
    flushSync()
    await vi.waitFor(() => expect(target.textContent).toMatch(/tab:/))
  }
  const tabButton = (title: string) => [...target.querySelectorAll<HTMLElement>('[role="tab"]')].find(b => b.textContent.trim() === title)!
  const click = (el: HTMLElement) => {
    el.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true, button: 0 }))
    el.click()
    flushSync()
  }

  beforeEach(() => {
    history.replaceState(null, '', '#/admin/dungeon')
    target = document.createElement('div')
    document.body.append(target)
  })
  afterEach(() => {
    void unmount(app)
    target.remove()
    vi.restoreAllMocks()
  })

  // First: a module loads once per file, so only the first mount sees what a tab brings
  it('loads only the open tab: the labs stay unfetched', async () => {
    await open('overview')
    expect(loaded).toEqual(['overview'])
  })

  it('shows a tablist with every tab, the open one selected', async () => {
    await open('enemies')
    expect(target.querySelector('[role="tablist"]')).not.toBeNull()
    expect(target.querySelectorAll('[role="tab"]').length).toBe(DUNGEON_TABS.length)
    expect(tabButton('Enemies').getAttribute('aria-selected')).toBe('true')
    expect(tabButton('Overview').getAttribute('aria-selected')).toBe('false')
    expect(target.textContent).toContain('tab:enemies')
  })

  it('opens the Overview on the bare address', async () => {
    await open()
    expect(target.textContent).toContain('tab:overview')
  })

  it('goes to the tab you click, in the address', async () => {
    await open('overview')
    click(tabButton('Sounds'))
    await vi.waitFor(() => expect(location.hash).toBe('#/admin/dungeon/sounds'), 3000)
  })

  it('asks before leaving a tab with unsaved changes, and stays when declined', async () => {
    await open('enemies')
    const off = guardUnsaved(() => true)
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false)
    click(tabButton('Segment items'))
    expect(confirm).toHaveBeenCalledOnce()
    await new Promise(r => setTimeout(r, 50))
    expect(location.hash).toBe('#/admin/dungeon')
    confirm.mockReturnValue(true)
    click(tabButton('Segment items'))
    await vi.waitFor(() => expect(location.hash).toBe('#/admin/dungeon/segments'), 3000)
    off()
  })

  it('does not ask when nothing is unsaved', async () => {
    await open('enemies')
    const off = guardUnsaved(() => false)
    const confirm = vi.spyOn(window, 'confirm')
    click(tabButton('Art library'))
    expect(confirm).not.toHaveBeenCalled()
    await vi.waitFor(() => expect(location.hash).toBe('#/admin/dungeon/art'), 3000)
    off()
  })

  it('sends an address from before the tabs to its tab', async () => {
    history.replaceState(null, '', '#/admin/dungeon?tab=sounds&s=x')
    app = mount(Layout, { target, props: {} })
    await vi.waitFor(() => expect(location.hash).toBe('#/admin/dungeon/sounds?s=x'))
  })
})
