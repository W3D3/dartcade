import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { flushSync, mount, tick, unmount } from 'svelte'
import { defaultSettings } from '$lib/gameSettings'

const GET = vi.fn()
const DELETE = vi.fn()
vi.mock('$lib/api/client.js', () => ({ api: { GET, DELETE } }))

const Card = (await import('$lib/components/settings/WinSounds.svelte')).default
const { loadVoiceLibrary } = await import('$lib/caller/voices.js')

const sound = { bytes: 300 * 1024, updatedAt: '2026-12-14T10:00:00.000Z' }
// What the server holds: the card reads it from /api/me/win-sounds, the storage bar from /api/voice-packs
let held: Record<'leg' | 'match', typeof sound | null> = { leg: null, match: null }
const MiB = 1024 * 1024
// The caller's packs take 2 MB of the 50; the win sounds what is held
function usage() {
  const winSounds = (held.leg?.bytes ?? 0) + (held.match?.bytes ?? 0)
  return { bytes: 2 * MiB + winSounds, voices: 2 * MiB, winSounds, limitBytes: 50 * MiB }
}
GET.mockImplementation((path: string) =>
  Promise.resolve({ data: path === '/api/me/win-sounds' ? { ...held } : { packs: [], usage: usage() } }),
)

// The voice library also fetches the built-in voices' manifests: not there
const notFound = () => Promise.resolve(new Response(null, { status: 404 }))

let app: ReturnType<typeof mount> | undefined
beforeEach(() => {
  vi.stubGlobal('fetch', vi.fn(notFound))
})
afterEach(() => {
  if (app) void unmount(app)
  document.body.innerHTML = ''
  held = { leg: null, match: null }
  vi.unstubAllGlobals()
})

async function settle() {
  for (let i = 0; i < 8; i++) await tick()
  await new Promise(r => setTimeout(r))
  flushSync()
}
const row = (label: string) => [...document.querySelectorAll('div')].find(d => d.firstElementChild?.textContent.includes(label))!
const fileInput = (label: string) => row(label).querySelector('input[type="file"]') as HTMLInputElement
function choose(input: HTMLInputElement, file: File) {
  Object.defineProperty(input, 'files', { value: [file], configurable: true })
  input.dispatchEvent(new Event('change', { bubbles: true }))
}

it('shows the built-in sounds, the switch and the volume', async () => {
  app = mount(Card, { target: document.body, props: { settings: { ...defaultSettings } } })
  await settle()
  expect(row('Leg won').textContent).toContain('Built-in')
  expect(row('Match won').textContent).toContain('Built-in')
  expect(row('Leg won').textContent).toContain('Upload MP3')
  expect(document.querySelector('[aria-labelledby="pref-winSounds"]')?.getAttribute('aria-checked')).toBe('true')
  expect(document.body.textContent).toContain('Win volume')
  expect(document.querySelector('[aria-label^="Remove"]')).toBeNull()
})

it('uploads an MP3 for a kind and shows it as yours', async () => {
  const fetch = vi.fn((url: string, _init?: RequestInit) => {
    if (!url.startsWith('/api/me/win-sounds')) return notFound()
    held.leg = sound
    return Promise.resolve(new Response(JSON.stringify(sound), { status: 201 }))
  })
  vi.stubGlobal('fetch', fetch)
  app = mount(Card, { target: document.body, props: { settings: { ...defaultSettings } } })
  await settle()
  const file = new File(['mp3'], 'cheer.mp3', { type: 'audio/mpeg' })
  choose(fileInput('Leg won'), file)
  await settle()
  const uploads = fetch.mock.calls.filter(([url]) => url.startsWith('/api/me/win-sounds'))
  expect(uploads).toHaveLength(1)
  const [url, init] = uploads[0]
  expect(url).toBe('/api/me/win-sounds/leg')
  expect(init).toMatchObject({ method: 'PUT', body: file, headers: { 'content-type': 'audio/mpeg' } })
  expect(row('Leg won').textContent).toContain('Your sound · 0.3 MB')
  expect(row('Leg won').textContent).toContain('Replace')
  expect(row('Match won').textContent).toContain('Built-in')
})

it('says why the server refused an upload', async () => {
  const error = 'Storage limit reached: 49.9 of 50 MB used, this sound needs 0.3 MB'
  vi.stubGlobal('fetch', (url: string) =>
    url.startsWith('/api/me/win-sounds') ? Promise.resolve(new Response(JSON.stringify({ error }), { status: 413 })) : notFound(),
  )
  app = mount(Card, { target: document.body, props: { settings: { ...defaultSettings } } })
  await settle()
  choose(fileInput('Match won'), new File(['x'], 'big.mp3'))
  await settle()
  expect(document.body.textContent).toContain(error)
  expect(row('Match won').textContent).toContain('Built-in')
})

it('shows the storage shared with the caller, what each kind takes, and frees it on remove', async () => {
  held.match = sound
  DELETE.mockImplementation(() => {
    held.match = null
    return Promise.resolve({ response: new Response(null, { status: 204 }) })
  })
  await loadVoiceLibrary()
  app = mount(Card, { target: document.body, props: { settings: { ...defaultSettings } } })
  await settle()
  const bar = () => document.querySelector('[aria-label="Storage for your uploads"]')?.textContent ?? ''
  expect(bar()).toContain('Uploads use 2.3 of 50 MB')
  expect(bar()).toContain('Win sounds 0.3 MB · Caller voices 2 MB')
  ;(document.querySelector('[aria-label="Remove your match won sound"]') as HTMLButtonElement).click()
  await settle()
  expect(bar()).toContain('Uploads use 2 of 50 MB')
  expect(bar()).toContain('Win sounds 0 MB · Caller voices 2 MB')
})

it('removes an upload, so the built-in sound plays again', async () => {
  held.match = sound
  DELETE.mockImplementation(() => {
    held.match = null
    return Promise.resolve({ response: new Response(null, { status: 204 }) })
  })
  app = mount(Card, { target: document.body, props: { settings: { ...defaultSettings } } })
  await settle()
  ;(document.querySelector('[aria-label="Remove your match won sound"]') as HTMLButtonElement).click()
  await settle()
  expect(DELETE).toHaveBeenCalledWith('/api/me/win-sounds/{kind}', { params: { path: { kind: 'match' } } })
  expect(row('Match won').textContent).toContain('Built-in')
})
