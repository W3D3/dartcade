import { describe, it, expect, vi, afterEach } from 'vitest'
import { mount, unmount, flushSync } from 'svelte'
import SourceCard from '../components/boards/SourceCard.svelte'
import type { Board } from '$lib/api'

const api = vi.hoisted(() => ({ GET: vi.fn(), PUT: vi.fn() }))
vi.mock('$lib/api', () => ({ api }))

const board = (detectionSource: Board['detectionSource']) => ({ id: 'b1', detectionSource }) as Board
const camera = (calibrated: boolean) => ({
  input: 'cam',
  width: 1280,
  height: 720,
  calibrated,
  errorPx: null,
  errorMm: null,
  edges: null,
  wires: [],
})

let app: ReturnType<typeof mount> | undefined
afterEach(() => {
  if (app) void unmount(app)
  app = undefined
  document.body.innerHTML = ''
  vi.clearAllMocks()
})

function show(b: Board, oncalibrate?: () => void) {
  const onchanged = vi.fn()
  app = mount(SourceCard, { target: document.body, props: { board: b, onchanged, oncalibrate } })
  flushSync()
  return onchanged
}
const option = (label: string) => [...document.querySelectorAll<HTMLElement>('[role="radio"]')].find(b => b.textContent.includes(label))!

describe('SourceCard', () => {
  it('asks the bridge to switch, then waits for the board to reconnect on the new source', async () => {
    api.PUT.mockResolvedValue({ response: { status: 204 } })
    const onchanged = show(board('board-manager'))
    expect(option('Board Manager').getAttribute('aria-checked')).toBe('true')
    option('Bridge cameras').click()
    await vi.waitFor(() => expect(document.body.textContent).toContain('the board reconnects in a few seconds'))
    expect(api.PUT).toHaveBeenCalledWith('/api/boards/{id}/source', { params: { path: { id: 'b1' } }, body: { source: 'cameras' } })
    expect(onchanged).toHaveBeenCalled()
    expect(option('Bridge cameras').getAttribute('aria-checked')).toBe('true')
  })

  it("says why the bridge refused, and keeps the board's source", async () => {
    api.PUT.mockResolvedValue({ response: { status: 409 }, error: { error: 'no cameras found' } })
    show(board('board-manager'))
    option('Bridge cameras').click()
    await vi.waitFor(() => expect(document.querySelector('[role="alert"]')?.textContent).toBe('no cameras found'))
    expect(option('Board Manager').getAttribute('aria-checked')).toBe('true')
  })

  it('says a camera board scores nothing until its cameras are calibrated, and leads there', async () => {
    api.GET.mockResolvedValue({ data: { calibrating: false, rings: null, cameras: [camera(true), camera(false)] } })
    const oncalibrate = vi.fn()
    show(board('cameras'), oncalibrate)
    await vi.waitFor(() => expect(document.body.textContent).toContain("The cameras aren't calibrated yet"))
    expect(api.GET).toHaveBeenCalledWith('/api/boards/{id}/vision', { params: { path: { id: 'b1' } } })
    expect(oncalibrate).not.toHaveBeenCalled() // only a switch the owner just made leads there by itself
    ;[...document.querySelectorAll('button')].find(b => b.textContent === 'Calibrate')!.click()
    expect(oncalibrate).toHaveBeenCalled()
  })
})
