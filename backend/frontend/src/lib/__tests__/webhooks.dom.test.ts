import { afterEach, expect, it, vi } from 'vitest'
import { flushSync, mount, tick, unmount } from 'svelte'
import type { Webhook } from '$lib/webhooks/model'

const GET = vi.fn()
const POST = vi.fn()
const PUT = vi.fn()
const PATCH = vi.fn()
const DELETE = vi.fn()
vi.mock('$lib/api/client.js', () => ({ api: { GET, POST, PUT, PATCH, DELETE } }))

const Section = (await import('$lib/components/settings/webhooks/WebhooksSection.svelte')).default
const { summary, stateLine, draftProblems, blankDraft, preview } = await import('$lib/webhooks/model')

const saved: Webhook = {
  id: 'w1',
  name: 'Flash on 140+',
  enabled: true,
  event: 'visit.finished',
  conditions: { player: 'me', modes: null, myBoard: false, value: { field: 'score', op: '>=', value: 140 } },
  target: 'remote',
  boardId: null,
  method: 'POST',
  url: 'https://ha.example.com/api/webhook/x',
  headers: [{ name: 'Authorization', set: true }],
  bodyType: 'json',
  body: '{"score": {{score}}}',
  timeoutMs: 5000,
  retries: 0,
  cooldownS: 0,
  signing: false,
  othersNames: false,
  createdAt: '2026-12-26T10:00:00.000Z',
  state: { paused: null, failures: 0, lastAt: null, lastOk: null, lastStatus: null, lastError: null },
}

let app: ReturnType<typeof mount> | undefined
afterEach(() => {
  if (app) void unmount(app)
  document.body.innerHTML = ''
  vi.clearAllMocks()
})

async function settle() {
  for (let i = 0; i < 8; i++) await tick()
  await new Promise(r => setTimeout(r))
  flushSync()
}
const button = (text: string) =>
  [...document.querySelectorAll('button')].find(b => b.textContent.trim().includes(text)) as HTMLButtonElement
const BOARDS = [
  { id: 'b-new', name: 'Living room', online: true, canSendWebhooks: true },
  { id: 'b-old', name: 'Garage', online: false, canSendWebhooks: false },
]
const list = (webhooks: Webhook[]) =>
  GET.mockImplementation((path: string) => Promise.resolve({ data: path === '/api/boards' ? { boards: BOARDS } : { webhooks, limit: 20 } }))

it('explains webhooks when there are none and opens the editor with the 140 example', async () => {
  list([])
  app = mount(Section, { target: document.body })
  await settle()
  expect(document.querySelector('[data-testid="webhooks-empty"]')?.textContent).toContain('Home Assistant')
  button('New webhook').click()
  await settle()
  expect(document.body.textContent).toContain('New webhook')
  expect((document.getElementById('wh-value') as HTMLInputElement).value).toBe('140')
})

it('lists a webhook with its trigger in words and its state', async () => {
  list([{ ...saved, state: { ...saved.state, paused: 'failing', failures: 20 }, enabled: false }])
  app = mount(Section, { target: document.body })
  await settle()
  expect(document.body.textContent).toContain('A visit is finished, score 140 or more · only you')
  expect(document.querySelector('[data-testid="webhook-state"]')?.textContent).toBe('Paused after 20 failures in a row')
})

it('previews the body with a sample event, refuses a broken one and sends a test', async () => {
  list([saved])
  POST.mockResolvedValue({ data: { ok: true, status: 200, durationMs: 42, error: null, excerpt: 'ok' } })
  app = mount(Section, { target: document.body })
  await settle()
  button('Flash on 140+').click()
  await settle()
  ;[...document.querySelectorAll('[role="tab"]')]
    .find(t => t.textContent === 'Request')
    ?.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))
  ;([...document.querySelectorAll('[role="tab"]')].find(t => t.textContent === 'Request') as HTMLElement).click()
  await settle()
  expect(document.querySelector('[data-testid="webhook-preview"]')?.textContent).toBe('{\n  "score": 140\n}')
  // A saved header's value is never shown, only that one is set
  expect((document.querySelector('[aria-label="Header 1 value"]') as HTMLInputElement).placeholder).toBe('Saved · type to replace')
  button('Send test').click()
  await settle()
  expect(POST).toHaveBeenCalledWith('/api/webhooks/test', {
    body: { id: 'w1', webhook: expect.objectContaining({ headers: [{ name: 'Authorization' }] }) },
  })
  expect(document.querySelector('[data-testid="webhook-test-result"]')?.textContent).toContain('Sent · 200')

  const body = document.querySelector('textarea') as HTMLTextAreaElement
  body.value = '{"who": {{player}}}'
  body.dispatchEvent(new Event('input', { bubbles: true }))
  await settle()
  expect(document.body.textContent).toContain('Not valid JSON once filled in')
  button('Save').click()
  await settle()
  expect(PUT).not.toHaveBeenCalled()
})

it('sends a local webhook from a board, and says when its bridge is too old', async () => {
  list([{ ...saved, id: 'w2', name: 'Garage lights', target: 'local', boardId: 'b-old', timeoutMs: 3000 }])
  app = mount(Section, { target: document.body })
  await settle()
  expect(document.querySelector('[data-testid="webhook-state"]')?.textContent).toBe('Update the board’s bridge to send it')
  expect(document.body.textContent).toContain('Local · Garage')
  button('Garage lights').click()
  await settle()
  ;([...document.querySelectorAll('[role="tab"]')].find(t => t.textContent === 'Request') as HTMLElement).click()
  await settle()
  expect(document.querySelector('[role="radio"][data-state="checked"]')?.textContent).toContain('Local')
  expect(document.querySelector('[data-testid="webhook-bridge-old"]')?.textContent).toContain('Update this board’s bridge')
})

it('words triggers, states and checks the way the list and editor show them', () => {
  expect(summary({ event: 'dart.thrown', conditions: { player: { seat: 2 }, modes: ['cricket'], myBoard: true, value: null } })).toBe(
    'A dart is thrown · seat 2 · Cricket · on your boards',
  )
  const now = Date.parse('2026-12-26T10:10:00.000Z')
  expect(
    stateLine(
      { ...saved, state: { ...saved.state, lastAt: '2026-12-26T10:05:00.000Z', lastOk: false, lastStatus: 401, lastError: 'HTTP 401' } },
      null,
      now,
    ),
  ).toEqual({
    text: 'Failed 5 min ago · HTTP 401',
    tone: 'bad',
  })
  expect(draftProblems({ ...blankDraft(), name: 'x', url: 'https://x.test/' }).size).toBe(0)
  expect(draftProblems({ ...blankDraft(), name: 'x', url: '' }).get('url')).toBe('Not a web address')
  expect(preview({ ...blankDraft(), url: 'https://x.test/?p={{player}}' }, 'url')).toBe('https://x.test/?p=Lena')
})
