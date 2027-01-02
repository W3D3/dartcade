import { describe, it, expect, vi, afterEach } from 'vitest'
import { mount, unmount, flushSync } from 'svelte'
import PairWledDialog from '../components/lights/PairWledDialog.svelte'
import BoardLightNote from '../components/lights/BoardLightNote.svelte'
import type { WledDevice } from '$lib/api'

const patch = vi.hoisted(() => vi.fn((_path: string, _init: { body: unknown }) => Promise.resolve({ data: {}, error: undefined })))
vi.mock('$lib/api', () => ({ api: { PATCH: patch, POST: vi.fn() } }))

let app: ReturnType<typeof mount> | undefined
afterEach(() => {
  if (app) void unmount(app)
  app = undefined
  document.body.innerHTML = ''
  patch.mockClear()
})

const device: WledDevice = {
  id: 'd1',
  mac: 'aa',
  name: 'Ring',
  host: '192.168.1.80',
  leds: 120,
  version: '0.15.0',
  segments: 1,
  segmentMode: 'whole',
  maxBri: 178,
  role: 'board',
  reachable: true,
}

const button = (text: string) => [...document.querySelectorAll('button')].find(b => b.textContent.trim() === text)!

describe('the pair/edit dialog’s light role', () => {
  it('says why a board light stays steady, and saves Ambient when picked', async () => {
    app = mount(PairWledDialog, {
      target: document.body,
      props: { boardId: 'b1', boards: [], found: [], device, onclose: () => {}, onsaved: () => {} },
    })
    flushSync()
    expect(document.body.textContent).toContain('Cameras need steady light')
    const ambient = [...document.querySelectorAll('[role="radio"]')].find(r => r.textContent.trim() === 'Ambient') as HTMLElement
    ambient.click()
    flushSync()
    expect(document.body.textContent).toContain('Every effect plays on it')
    button('Save').click()
    await vi.waitFor(() => expect(patch).toHaveBeenCalled())
    expect(patch.mock.calls[0][1].body).toMatchObject({ role: 'ambient' })
  })
})

describe('the board light note over the effects', () => {
  const note = () => document.querySelector('[role="note"]')?.textContent ?? null

  it('is not there when every light is ambient', () => {
    app = mount(BoardLightNote, { target: document.body, props: { devices: [{ role: 'ambient' }] } })
    expect(note()).toBeNull()
  })

  it('with only board lights, says just the win plays', () => {
    app = mount(BoardLightNote, { target: document.body, props: { devices: [{ role: 'board' }] } })
    expect(note()).toContain('only the win plays')
  })

  it('with an ambient light too, says the effects play there', () => {
    app = mount(BoardLightNote, { target: document.body, props: { devices: [{ role: 'board' }, { role: 'ambient' }] } })
    expect(note()).toContain('play on your ambient lights')
  })
})
