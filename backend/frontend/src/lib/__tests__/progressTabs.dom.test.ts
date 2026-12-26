import { describe, it, expect, afterEach, vi } from 'vitest'
import { flushSync, mount, unmount } from 'svelte'
import { readable } from 'svelte/store'

vi.mock('$lib/flags', () => ({ flag: () => readable(true) }))
vi.mock('$lib/achievements/store', () => ({ achievements: readable({ unseen: 0 }) }))
vi.mock('svelte-spa-router', async () => {
  const { writable } = await import('svelte/store')
  const location = writable('/progress')
  return { location, push: (p: string) => location.set(p) }
})
import { location } from 'svelte-spa-router'
import ProgressTabs from '../components/achievements/ProgressTabs.svelte'

let app: ReturnType<typeof mount> | undefined
afterEach(() => {
  if (app) void unmount(app)
  app = undefined
  document.body.innerHTML = ''
})

describe('ProgressTabs', () => {
  it.each([
    ['/progress', 'Overview'],
    ['/progress/rewards', 'Rewards'],
    ['/progress/achievements', 'Achievements'],
  ])('marks only the tab of %s as current, and every tab has an icon', (path, name) => {
    ;(location as unknown as { set(v: string): void }).set(path)
    app = mount(ProgressTabs, { target: document.body })
    flushSync()
    const current = [...document.querySelectorAll('a[aria-current="page"]')].map(a => a.textContent.trim())
    expect(current).toEqual([name])
    expect(document.querySelectorAll('nav a svg')).toHaveLength(3)
  })
})
