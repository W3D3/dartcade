// A friend's board shared with you on the Boards page: a chip beside your own, and a panel whose
// owner-only controls stay in place but disabled, saying why on hover and in a visible line.
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { flushSync, mount, tick, unmount } from 'svelte'
import type { Board, SharedBoard } from '$lib/api'

const state = vi.hoisted(() => ({ statusCode: 403, calls: [] as string[] }))
vi.mock('$lib/api', () => ({
  api: {
    GET: () =>
      Promise.resolve(
        state.statusCode === 200
          ? { data: { status: 'Stopped', running: false }, response: { status: 200 } }
          : { data: undefined, response: { status: state.statusCode } },
      ),
    DELETE: (_: string, o: { params: { path: { id: string; userId: string } } }) => {
      state.calls.push(`DELETE ${o.params.path.id} ${o.params.path.userId}`)
      return Promise.resolve({ response: { ok: true } })
    },
  },
  runBoardAction: (b: { id: string }, action: string) => {
    state.calls.push(`${action} ${b.id}`)
    return Promise.resolve(null)
  },
}))
vi.mock('$lib/auth', async () => {
  const { writable } = await import('svelte/store')
  return { currentUser: writable({ id: 'max' }) }
})
vi.mock('svelte-spa-router', () => ({ push: vi.fn() }))

const SharedBoardPanel = (await import('$lib/components/boards/SharedBoardPanel.svelte')).default
const BoardChips = (await import('$lib/components/boards/BoardChips.svelte')).default

const garage = (over: Partial<SharedBoard> = {}): SharedBoard => ({
  id: 'garage',
  name: 'Garage',
  online: true,
  bmReachable: true,
  detectionSource: 'board-manager',
  ownerId: 'chris',
  ownerName: 'Christoph',
  ...over,
})

let app: ReturnType<typeof mount> | undefined
beforeEach(() => {
  state.statusCode = 403
  state.calls = []
})
afterEach(() => {
  if (app) void unmount(app)
  document.body.innerHTML = ''
})

async function settle() {
  for (let i = 0; i < 5; i++) await tick()
  flushSync()
}
const button = (name: string) =>
  [...document.querySelectorAll<HTMLButtonElement>('button')].find(
    b => b.textContent.trim() === name || b.getAttribute('aria-label') === name,
  )!
// Off: natively disabled (a command that can't run now) or aria-disabled (one the server refuses you)
const off = (name: string) => button(name).disabled || button(name).getAttribute('aria-disabled') === 'true'

it('lists a shared board among your own, marked with its owner', () => {
  app = mount(BoardChips, {
    target: document.body,
    props: {
      boards: [{ id: 'home', name: 'Home', online: true } as Board],
      shared: [garage()],
      selectedId: 'garage',
      justPairedId: null,
      onselect: () => {},
      onpair: () => {},
    },
  })
  const chips = [...document.querySelectorAll('[aria-label="Your boards"] button[aria-pressed]')].map(b =>
    b.textContent.replace(/\s+/g, ' ').trim(),
  )
  expect(chips).toEqual(['Home Online', 'Garage Shared byChristoph, online'])
})

it('disables what only the owner may do and says why, while you are not playing at it', async () => {
  app = mount(SharedBoardPanel, { target: document.body, props: { board: garage(), onleft: () => {} } })
  await settle()
  expect(document.body.textContent).toContain('Shared by Christoph')
  for (const name of ['Rename board', 'Start', 'Stop', 'Reset', 'Calibrate']) expect(off(name)).toBe(true)
  button('Reset').click()
  await settle()
  expect(state.calls).toEqual([])
  expect(document.body.textContent).toContain("Start, Stop, Reset and Calibrate work while you play at Christoph's board.")

  button('Rename board').focus()
  await new Promise(r => setTimeout(r, 300))
  await settle()
  expect(document.querySelector('[data-tooltip-content]')?.textContent).toContain('Only Christoph can rename this board.')
})

it('runs the commands once the server lets you, while you play at it', async () => {
  state.statusCode = 200
  app = mount(SharedBoardPanel, { target: document.body, props: { board: garage(), onleft: () => {} } })
  await settle()
  expect(off('Start')).toBe(false)
  expect(off('Stop')).toBe(true) // not running
  expect(document.body.textContent).not.toContain('work while you play')
  button('Reset').click()
  await settle()
  expect(state.calls).toEqual(['reset garage'])
})

it("keeps a camera board's calibration the owner's even while you play at it", async () => {
  state.statusCode = 200
  app = mount(SharedBoardPanel, { target: document.body, props: { board: garage({ detectionSource: 'cameras' }), onleft: () => {} } })
  await settle()
  expect(off('Reset')).toBe(false)
  expect(off('Calibrate')).toBe(true)
})

it('leaves the share', async () => {
  const onleft = vi.fn()
  app = mount(SharedBoardPanel, { target: document.body, props: { board: garage({ online: false }), onleft } })
  await settle()
  expect(document.body.textContent).toContain("Christoph's bridge is not connected.")
  button('Leave').click()
  await settle()
  expect(state.calls).toEqual(['DELETE garage max'])
  expect(onleft).toHaveBeenCalledOnce()
})
