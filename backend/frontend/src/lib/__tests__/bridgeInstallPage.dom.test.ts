import { describe, it, expect, vi, afterEach } from 'vitest'
import { mount, unmount, flushSync } from 'svelte'
import BridgeInstall from '../components/boards/BridgeInstall.svelte'

const api = vi.hoisted(() => ({ GET: vi.fn(), POST: vi.fn(), PATCH: vi.fn() }))
vi.mock('$lib/api', () => ({ api }))

let app: ReturnType<typeof mount> | undefined
afterEach(() => {
  if (app) void unmount(app)
  app = undefined
  document.body.innerHTML = ''
  vi.clearAllMocks()
  vi.unstubAllGlobals()
})

function show(detection: 'vision' | 'autodarts', userAgent = 'Mozilla/5.0 (X11; Linux x86_64)') {
  vi.stubGlobal('navigator', { userAgent })
  api.GET.mockResolvedValue({ data: { boards: [] } })
  api.POST.mockResolvedValue({ data: { token: 'TOK' } })
  const onpaired = vi.fn()
  app = mount(BridgeInstall, { target: document.body, props: { detection, onpaired, onpaircode: vi.fn() } })
  flushSync()
  return onpaired
}
const command = () => document.querySelector('pre')?.textContent ?? ''
const radio = (label: string) => [...document.querySelectorAll<HTMLElement>('[role="radio"]')].find(r => r.textContent.includes(label))!

describe('Install the bridge', () => {
  it('installs Dartcade Vision on Linux with ffmpeg for the cameras, and Autodarts without', async () => {
    show('vision')
    await vi.waitFor(() => expect(command()).toContain('TOK'))
    expect(command()).toContain('--cameras')
    radio('Autodarts').click()
    flushSync()
    expect(command()).not.toContain('--cameras')
  })

  it('installs Dartcade Vision on Windows in the login session, with -Cameras', async () => {
    show('autodarts', 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)')
    expect(radio('Autodarts').getAttribute('aria-checked')).toBe('true')
    await vi.waitFor(() => expect(command()).toContain('-InstallToken TOK'))
    expect(command()).not.toContain('-Cameras')
    radio('Dartcade Vision').click()
    flushSync()
    expect(command()).toContain('-Cameras')
    expect(document.body.textContent).toContain('login session')
  })

  it('offers Autodarts where Vision does not run yet', async () => {
    show('vision', 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)')
    await vi.waitFor(() => expect(document.body.textContent).toContain('Dartcade Vision runs on Linux and Windows for now'))
    expect(document.querySelector('pre')).toBeNull()
  })
})
