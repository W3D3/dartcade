// The Boards page's Make default board: it saves the default, shows it as such, clears it on a
// second click, and its toast says what changed with Undo.
import { afterEach, expect, it, vi } from 'vitest'
import { flushSync, mount, tick, unmount } from 'svelte'

const store = vi.hoisted(() => ({ value: null as string | null }))
vi.mock('$lib/defaultBoard', async () => {
  const { writable } = await import('svelte/store')
  const defaultBoard = writable(store.value)
  return {
    defaultBoard,
    setDefaultBoard: (id: string | null) => {
      store.value = id
      defaultBoard.set(id)
    },
  }
})

const DefaultBoardButton = (await import('$lib/components/boards/DefaultBoardButton.svelte')).default

let app: ReturnType<typeof mount> | undefined
afterEach(() => {
  if (app) void unmount(app)
  document.body.innerHTML = ''
})

async function settle() {
  for (let i = 0; i < 3; i++) await tick()
  flushSync()
}
const main = () => document.querySelector<HTMLButtonElement>('button[aria-pressed]')!
const byText = (text: string) => [...document.querySelectorAll<HTMLButtonElement>('button')].find(b => b.textContent.trim() === text)!

it('makes the board the default, clears it again, and undoes a change', async () => {
  app = mount(DefaultBoardButton, { target: document.body, props: { boardId: 'garage', boardName: 'Garage' } })
  await settle()
  expect(main().textContent.trim()).toBe('Make default board')
  expect(main().getAttribute('aria-pressed')).toBe('false')

  main().click()
  await settle()
  expect(store.value).toBe('garage')
  expect(main().textContent.trim()).toBe('Default board')
  expect(main().getAttribute('aria-pressed')).toBe('true')
  expect(document.body.textContent).toContain("Garage is your default board. New lobbies seat you at it while it's online.")

  main().click()
  await settle()
  expect(store.value).toBeNull()
  expect(document.body.textContent).toContain('Garage is no longer your default board.')

  byText('Undo').click()
  await settle()
  expect(store.value).toBe('garage')
  expect(main().textContent.trim()).toBe('Default board')
})
