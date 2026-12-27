import { describe, it, expect, vi, afterEach } from 'vitest'
import { mount, unmount, flushSync } from 'svelte'
import { writable } from 'svelte/store'
import type { Board, PanelBoard, SharedBoard } from '$lib/api'

const api = vi.hoisted(() => ({ fetchBoardStatus: vi.fn(), runBoardAction: vi.fn(), api: { POST: vi.fn() } }))
vi.mock('$lib/api', () => api)
const visionOn = writable(true)
const bigScreenOn = writable(false)
vi.mock('$lib/flags', async () => {
  const { readable } = await import('svelte/store')
  return {
    flag: (key: string) => (key === 'boards.vision.enabled' ? visionOn : key === 'bigscreen.enabled' ? bigScreenOn : readable(false)),
  }
})
const { default: BoardStatusPanel } = await import('../components/BoardStatusPanel.svelte')

const board = (detectionSource: Board['detectionSource']) =>
  ({
    id: 'b1',
    name: 'Pi cameras',
    online: true,
    bmReachable: null,
    detectionSource,
    bigScreen: { mode: 'off', running: false, helper: false },
  }) as Board

let app: ReturnType<typeof mount> | undefined
afterEach(() => {
  if (app) void unmount(app)
  app = undefined
  document.body.innerHTML = ''
  location.hash = ''
  visionOn.set(true)
  bigScreenOn.set(false)
  vi.clearAllMocks()
})

async function open(b: PanelBoard) {
  app = mount(BoardStatusPanel, { target: document.body, props: { board: b } })
  flushSync()
  ;(document.querySelector('button') as HTMLButtonElement).click()
  flushSync()
  await vi.waitFor(() => expect(api.fetchBoardStatus).toHaveBeenCalledWith('b1'))
}
const button = (label: string) => [...document.querySelectorAll('button')].find(b => b.textContent.trim() === label)

describe('BoardStatusPanel on a camera board', () => {
  it("shows the cameras' own status, never Board Manager's", async () => {
    api.fetchBoardStatus.mockResolvedValue({ status: 'Takeout in progress', running: true, event: null })
    await open(board('cameras'))
    await vi.waitFor(() => expect(document.body.textContent).toContain('Takeout in progress'))
    expect(document.body.textContent).not.toContain('Board Manager')
  })

  it('stops the cameras as it stops a Board Manager', async () => {
    api.fetchBoardStatus.mockResolvedValue({ status: 'Running', running: true, event: null })
    api.runBoardAction.mockResolvedValue(null)
    await open(board('cameras'))
    await vi.waitFor(() => expect(button('Stop')?.disabled).toBe(false))
    button('Stop')!.click()
    await vi.waitFor(() => expect(api.runBoardAction).toHaveBeenCalledWith(expect.objectContaining({ id: 'b1' }), 'stop'))
  })

  it("opens the board's calibration for Calibrate instead of a command", async () => {
    api.fetchBoardStatus.mockResolvedValue({ status: 'Running', running: true, event: null })
    await open(board('cameras'))
    button('Calibrate')!.click()
    expect(location.hash).toBe('#/settings/boards?board=b1&calibrate')
    expect(api.runBoardAction).not.toHaveBeenCalled()
  })

  it('has no Calibrate without the Calibration tab (boards.vision.enabled)', async () => {
    visionOn.set(false)
    api.fetchBoardStatus.mockResolvedValue({ status: 'Running', running: true, event: null })
    await open(board('cameras'))
    expect(button('Calibrate')).toBeUndefined()
    expect(button('Reset')).toBeDefined()
  })

  it("keeps Board Manager's Calibrate a command", async () => {
    api.fetchBoardStatus.mockResolvedValue({ status: 'Throw', running: true, event: null })
    api.runBoardAction.mockResolvedValue(null)
    await open(board('board-manager'))
    button('Calibrate')!.click()
    await vi.waitFor(() => expect(api.runBoardAction).toHaveBeenCalledWith(expect.objectContaining({ id: 'b1' }), 'calibrate'))
  })
})

describe('BoardStatusPanel on a board a friend shared', () => {
  const sharedBoard = (detectionSource: SharedBoard['detectionSource']): SharedBoard => ({
    id: 'b1',
    name: 'Garage',
    online: true,
    bmReachable: true,
    detectionSource,
    ownerId: 'chris',
    ownerName: 'Chris',
  })

  it("runs the board's commands like the owner, says whose it is and leaves out the big screen", async () => {
    bigScreenOn.set(true)
    api.fetchBoardStatus.mockResolvedValue({ status: 'Throw', running: true, event: null })
    api.runBoardAction.mockResolvedValue(null)
    await open(sharedBoard('board-manager'))
    expect(document.body.textContent).toContain('Shared by Chris')
    for (const label of ['Start', 'Stop', 'Reset', 'Calibrate']) expect(button(label)).toBeDefined()
    expect(document.body.textContent).not.toMatch(/big screen/i)
    button('Calibrate')!.click()
    await vi.waitFor(() => expect(api.runBoardAction).toHaveBeenCalledWith(expect.objectContaining({ id: 'b1' }), 'calibrate'))
  })

  it("has no Calibrate on a camera board: its calibration is the owner's", async () => {
    api.fetchBoardStatus.mockResolvedValue({ status: 'Running', running: true, event: null })
    await open(sharedBoard('cameras'))
    expect(button('Calibrate')).toBeUndefined()
    expect(button('Reset')).toBeDefined()
  })

  it('says plainly when the server no longer lets them', async () => {
    api.fetchBoardStatus.mockResolvedValue({ status: 'Throw', running: true, event: null })
    api.runBoardAction.mockResolvedValue(
      "You can't run this board any more: its owner stopped sharing it, or you're no longer playing at it.",
    )
    await open(sharedBoard('board-manager'))
    button('Reset')!.click()
    await vi.waitFor(() => expect(document.body.textContent).toContain('its owner stopped sharing it'))
  })
})
