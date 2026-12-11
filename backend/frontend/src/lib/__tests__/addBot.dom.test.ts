import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { mount, unmount, flushSync } from 'svelte'
import AddBot from '../components/lobby/AddBot.svelte'
import { SETTINGS_KEY, loadSettings } from '../gameSettings.js'

// bits-ui's portalled popover content doesn't render in jsdom; the panel's children are what matter here
vi.mock('../components/lobby/PopoverPanel.svelte', () => ({
  default: ($$anchor: Comment, props: { children: (a: Comment) => void }) => props.children($$anchor),
}))

let app: ReturnType<typeof mount> | undefined
beforeEach(() => localStorage.clear())
afterEach(() => {
  if (app) void unmount(app)
  app = undefined
  document.body.innerHTML = ''
})

async function open(onbot = vi.fn(() => Promise.resolve(true))) {
  app = mount(AddBot, { target: document.body, props: { onbot } })
  flushSync()
  await vi.waitFor(() => expect(document.body.textContent).toMatch(/Add Level \d+/))
  return onbot
}
const addButton = () => [...document.querySelectorAll('button')].find(b => /^Add Level/.test(b.textContent))!
const speedOption = (name: string) =>
  [...document.querySelectorAll<HTMLElement>('[role="radio"]')].find(b => b.textContent.trim() === name)!

describe('AddBot', () => {
  it('starts at the middle level when none was remembered', async () => {
    await open()
    expect(addButton().textContent).toContain('Add Level 10')
  })

  it('preselects the remembered level', async () => {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify({ botLevel: 17 }))
    await open()
    expect(addButton().textContent).toContain('Add Level 17')
  })

  it('ignores a remembered level outside the scale', async () => {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify({ botLevel: 99 }))
    await open()
    expect(addButton().textContent).toContain('Add Level 10')
  })

  it('adds at normal speed unless another was remembered or picked', async () => {
    const onbot = await open()
    addButton().click()
    await vi.waitFor(() => expect(onbot).toHaveBeenCalledWith(10, 'normal'))
  })

  it('adds at the speed picked, and remembers the level and speed once the bot was added', async () => {
    const onbot = await open()
    speedOption('Slow').click()
    flushSync()
    addButton().click()

    await vi.waitFor(() => expect(loadSettings(localStorage)).toMatchObject({ botLevel: 10, botSpeed: 'slow' }))
    expect(onbot).toHaveBeenCalledWith(10, 'slow')
  })

  it('preselects the remembered speed', async () => {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify({ botLevel: 4, botSpeed: 'fast' }))
    const onbot = await open()
    addButton().click()
    await vi.waitFor(() => expect(onbot).toHaveBeenCalledWith(4, 'fast'))
  })

  it('remembers nothing when adding failed', async () => {
    await open(vi.fn(() => Promise.resolve(false)))
    addButton().click()
    await new Promise(r => setTimeout(r, 20))
    expect(loadSettings(localStorage).botLevel).toBeNull()
  })
})
