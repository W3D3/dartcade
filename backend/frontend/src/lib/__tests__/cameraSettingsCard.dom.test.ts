import { afterEach, expect, it, vi } from 'vitest'
import { flushSync, mount, tick, unmount } from 'svelte'
import type { Board } from '$lib/api'

const GET = vi.fn()
const PUT = vi.fn()
vi.mock('$lib/api', () => ({ api: { GET, PUT } }))

const Card = (await import('$lib/components/boards/CameraSettingsCard.svelte')).default

const report = {
  devices: [
    { input: 'a', name: 'Left', calibrated: true },
    { input: 'w', name: 'Webcam', calibrated: false },
  ],
  cameras: ['a'],
  fps: 30,
  lock: true,
  size: '1280x720',
  locks: [],
  error: null,
  pending: false,
}
const board = { id: 'board-1', online: true } as Board

let app: ReturnType<typeof mount> | undefined
afterEach(() => {
  if (app) void unmount(app)
  document.body.innerHTML = ''
  vi.clearAllMocks()
})

async function settle() {
  for (let i = 0; i < 5; i++) await tick()
  flushSync()
}

it('shows nothing for a board that is not on its own cameras', async () => {
  GET.mockResolvedValue({ data: { cameras: null } })
  app = mount(Card, { target: document.body, props: { board } })
  await settle()
  expect(document.querySelector('section')).toBeNull()
})

it("lists the bridge's cameras, says which aren't calibrated and sends the change", async () => {
  GET.mockResolvedValue({ data: { cameras: report } })
  PUT.mockResolvedValue({ data: { cameras: { ...report, pending: true } } })
  app = mount(Card, { target: document.body, props: { board } })
  await settle()
  const boxes = [...document.querySelectorAll('button[role="checkbox"]')] as HTMLButtonElement[]
  expect(boxes.map(b => b.getAttribute('aria-checked'))).toEqual(['true', 'false'])
  expect(document.body.textContent).toContain('Not calibrated')

  const save = [...document.querySelectorAll('button')].find(b => b.textContent.trim() === 'Save')!
  expect(save.disabled).toBe(true)
  ;(document.querySelector('[aria-labelledby="board-camera-lock"]') as HTMLButtonElement).click()
  flushSync()
  expect(save.disabled).toBe(false)
  save.click()
  await settle()
  expect(PUT).toHaveBeenCalledWith('/api/boards/{id}/cameras', {
    params: { path: { id: 'board-1' } },
    body: { cameras: ['a'], fps: 30, lock: false, size: '1280x720' },
  })
  expect(document.body.textContent).toContain('Applying…')
})

it('needs one camera to save', async () => {
  GET.mockResolvedValue({ data: { cameras: report } })
  app = mount(Card, { target: document.body, props: { board } })
  await settle()
  ;(document.querySelector('button[role="checkbox"]') as HTMLButtonElement).click()
  flushSync()
  const save = [...document.querySelectorAll('button')].find(b => b.textContent.trim() === 'Save')!
  expect(save.disabled).toBe(true)
  expect(document.body.textContent).toContain('Choose at least one camera.')
})

it("shows why the bridge didn't take the last change", async () => {
  GET.mockResolvedValue({ data: { cameras: { ...report, error: 'camera "a" has no calibration at this frame size: calibrate it first' } } })
  app = mount(Card, { target: document.body, props: { board } })
  await settle()
  expect(document.querySelector('[role="alert"]')?.textContent).toContain('has no calibration at this frame size')
})
