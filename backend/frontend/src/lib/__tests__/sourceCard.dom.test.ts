import { describe, it, expect, vi, afterEach } from 'vitest'
import { mount, unmount, flushSync } from 'svelte'
import SourceCard from '../components/boards/SourceCard.svelte'
import type { Board } from '$lib/api'
import { sourceCardProps } from './sourceCard.svelte'

const api = vi.hoisted(() => ({ GET: vi.fn(), PUT: vi.fn() }))
vi.mock('$lib/api', () => ({ api }))

const board = (detectionSource: Board['detectionSource'], boardManagerControl: Board['boardManagerControl'] = 'managed') =>
  ({ id: 'b1', detectionSource, boardManagerControl }) as Board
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
  const props = sourceCardProps(b, onchanged, oncalibrate)
  app = mount(SourceCard, { target: document.body, props })
  flushSync()
  return { onchanged, props }
}
const option = (label: string) => [...document.querySelectorAll<HTMLElement>('[role="radio"]')].find(b => b.textContent.includes(label))!
const button = (label: string) => [...document.querySelectorAll<HTMLElement>('button')].find(b => b.textContent.trim() === label)!
const dialog = () => document.querySelector('[role="dialog"]')

describe('SourceCard', () => {
  it('says what happens to Autodarts, switches once confirmed, then waits for the board to reconnect', async () => {
    api.PUT.mockResolvedValue({ response: { status: 204 } })
    const { onchanged, props } = show(board('board-manager'))
    expect(option('Board Manager').getAttribute('aria-checked')).toBe('true')
    expect(option('Board Manager').textContent).toContain('In use')
    option('Dartcade Vision').click()
    flushSync()
    expect(dialog()?.textContent).toContain(
      'Stops Autodarts on this machine and starts Dartcade Vision. Switching back starts Autodarts again.',
    )
    expect(api.PUT).not.toHaveBeenCalled()
    button('Switch to Dartcade Vision').click()
    await vi.waitFor(() =>
      expect(document.querySelector('[role="status"]')?.textContent).toContain('Stopping Autodarts and starting Dartcade Vision'),
    )
    expect(api.PUT).toHaveBeenCalledWith('/api/boards/{id}/source', { params: { path: { id: 'b1' } }, body: { source: 'cameras' } })
    expect(onchanged).toHaveBeenCalled()
    expect(option('Dartcade Vision').getAttribute('aria-checked')).toBe('true')
    expect(option('Dartcade Vision').textContent).toContain('Starting…')
    expect(option('Board Manager').textContent).toContain('Stopping…')

    api.GET.mockResolvedValue({ data: { calibrating: false, rings: null, cameras: [camera(true)] } })
    props.board = board('cameras')
    flushSync()
    expect(document.querySelector('[role="status"]')).toBeNull()
    expect(option('Dartcade Vision').textContent).toContain('In use')
  })

  it('changes nothing when the switch is cancelled', () => {
    show(board('board-manager'))
    option('Dartcade Vision').click()
    flushSync()
    button('Cancel').click()
    flushSync()
    expect(dialog()).toBeNull()
    expect(api.PUT).not.toHaveBeenCalled()
    expect(option('Board Manager').getAttribute('aria-checked')).toBe('true')
  })

  it("says why the bridge refused, keeps the board's source, and tries again on Retry", async () => {
    api.PUT.mockResolvedValue({ response: { status: 409 }, error: { error: "Autodarts (autodarts.service) didn't stop" } })
    show(board('board-manager'))
    option('Dartcade Vision').click()
    flushSync()
    button('Switch to Dartcade Vision').click()
    await vi.waitFor(() => expect(document.querySelector('[role="alert"]')?.textContent).toBe("Autodarts (autodarts.service) didn't stop"))
    expect(option('Board Manager').getAttribute('aria-checked')).toBe('true')
    api.PUT.mockResolvedValue({ response: { status: 204 } })
    button('Retry').click()
    await vi.waitFor(() => expect(api.PUT).toHaveBeenCalledTimes(2))
    expect(document.querySelector('[role="alert"]')).toBeNull()
  })

  it('tells the owner to stop Autodarts first when the bridge leaves it to them', () => {
    show(board('board-manager', 'manual'))
    expect(document.body.textContent).toContain('Stop and start Autodarts yourself when you switch')
    option('Dartcade Vision').click()
    flushSync()
    expect(dialog()?.textContent).toContain('sudo systemctl stop autodarts')
  })

  it('asks an older bridge to be updated, and still switches', () => {
    show(board('cameras', null))
    expect(document.body.textContent).toContain('Update the bridge to stop and start Autodarts with the switch.')
    option('Board Manager').click()
    flushSync()
    expect(dialog()?.textContent).toContain('After the switch, restart it')
  })

  it('says a camera board scores nothing until its cameras are calibrated, and leads there', async () => {
    api.GET.mockResolvedValue({ data: { calibrating: false, rings: null, cameras: [camera(true), camera(false)] } })
    const oncalibrate = vi.fn()
    show(board('cameras'), oncalibrate)
    await vi.waitFor(() => expect(document.body.textContent).toContain("The cameras aren't calibrated yet"))
    expect(api.GET).toHaveBeenCalledWith('/api/boards/{id}/vision', { params: { path: { id: 'b1' } } })
    expect(oncalibrate).not.toHaveBeenCalled() // only a switch the owner just made leads there by itself
    button('Calibrate').click()
    expect(oncalibrate).toHaveBeenCalled()
  })
})
