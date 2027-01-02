import { test, expect } from '@playwright/test'
import type { Page } from '@playwright/test'
import { VIEW, open, openHash, shot } from './helpers.js'

// Settings › Webhooks (webhooks.enabled, admins by default): empty, the list, the editor's tabs and
// a test send; docs/webhooks/<scene>-<size>.png. The webhook answers are mocked, so nothing is sent.
const now = Date.now()
const ago = (min: number) => new Date(now - min * 60_000).toISOString()

const base = {
  enabled: true,
  conditions: { player: 'me', modes: null, myBoard: false, value: null },
  target: 'remote',
  boardId: null,
  method: 'POST',
  headers: [],
  bodyType: 'json',
  timeoutMs: 5000,
  retries: 0,
  cooldownS: 0,
  signing: false,
  othersNames: false,
  createdAt: ago(5000),
  state: { paused: null, failures: 0, lastAt: null, lastOk: null, lastStatus: null, lastError: null },
}

const WEBHOOKS = [
  {
    ...base,
    id: 'w1',
    name: 'Flash the lights on 140+',
    event: 'visit.finished',
    conditions: { ...base.conditions, value: { field: 'score', op: '>=', value: 140 } },
    url: 'https://ha.example.com/api/webhook/dartcade-140',
    body: '{\n  "player": "{{player}}",\n  "score": {{score}}\n}',
    state: { ...base.state, lastAt: ago(3), lastOk: true, lastStatus: 200 },
  },
  {
    ...base,
    id: 'w2',
    name: 'Post my wins to the club chat',
    event: 'game.finished',
    url: 'https://chat.example.com/hooks/abc',
    body: '{ "content": "{{winner}} won {{modeName}}" }',
    signing: true,
    state: { ...base.state, lastAt: ago(240), lastOk: false, lastStatus: 401, lastError: 'HTTP 401' },
  },
  {
    ...base,
    id: 'w3',
    name: 'Every dart to my logger',
    enabled: false,
    event: 'dart.thrown',
    conditions: { ...base.conditions, player: 'any' },
    url: 'https://logs.example.com/darts',
    body: '{{payload}}',
    cooldownS: 1,
    state: { ...base.state, paused: 'failing', failures: 20, lastAt: ago(1440), lastOk: false, lastError: 'Timed out after 5 s' },
  },
]

const LOCAL = {
  ...base,
  id: 'w4',
  name: 'Garage lights on a bull',
  event: 'dart.bull',
  target: 'local',
  boardId: 'b-garage',
  timeoutMs: 3000,
  url: 'http://192.168.0.123:8123/api/webhook/dartcade-bull',
  body: '{ "player": "{{player}}" }',
}
const BOARDS = [
  { id: 'b-living', name: 'Living room', online: true, canSendWebhooks: true },
  { id: 'b-garage', name: 'Garage', online: true, canSendWebhooks: false },
]

const DELIVERIES = [
  {
    id: '5',
    at: ago(3),
    event: 'visit.finished',
    test: false,
    via: 'remote',
    ok: true,
    status: 200,
    durationMs: 84,
    error: null,
    excerpt: null,
  },
  {
    id: '4',
    at: ago(28),
    event: 'visit.finished',
    test: false,
    via: 'remote',
    ok: true,
    status: 200,
    durationMs: 91,
    error: null,
    excerpt: null,
  },
  {
    id: '3',
    at: ago(61),
    event: 'visit.finished',
    test: false,
    via: 'remote',
    ok: false,
    status: null,
    durationMs: 5003,
    error: 'Timed out after 5 s',
    excerpt: null,
  },
  {
    id: '2',
    at: ago(62),
    event: 'visit.finished',
    test: true,
    via: 'remote',
    ok: false,
    status: 404,
    durationMs: 40,
    error: 'HTTP 404',
    excerpt: '{"message": "Webhook ••• not found"}',
  },
]

async function mock(page: Page, webhooks: object[]): Promise<void> {
  // Only the fields the webhooks section reads; the boards page isn't opened here
  await page.route('**/api/boards', route => route.fulfill({ json: { boards: BOARDS } }))
  await page.route('**/api/webhooks', route => route.fulfill({ json: { webhooks, limit: 20 } }))
  await page.route('**/api/webhooks/*/deliveries', route => route.fulfill({ json: { deliveries: DELIVERIES } }))
  await page.route('**/api/webhooks/test', route =>
    route.fulfill({ json: { ok: true, status: 200, durationMs: 87, error: null, excerpt: null } }),
  )
}

for (const [size, view] of [
  ['desktop', VIEW.wide],
  ['phone', VIEW.phone],
] as const) {
  test(`webhooks at ${size}`, async ({ browser }) => {
    const { ctx, page } = await open(browser, 'admin', view)
    await mock(page, [])
    await openHash(page, '/settings/webhooks')
    await expect(page.getByTestId('webhooks-empty')).toBeVisible()
    await shot(page, `webhooks/empty-${size}.png`)

    await page.unroute('**/api/webhooks')
    await mock(page, [...WEBHOOKS, LOCAL])
    await openHash(page, '/settings/webhooks')
    await expect(page.getByText('Flash the lights on 140+')).toBeVisible()
    await shot(page, `webhooks/list-${size}.png`)

    await page.getByText('Flash the lights on 140+').click()
    await expect(page.getByRole('dialog')).toBeVisible()
    await shot(page, `webhooks/trigger-${size}.png`)
    await page.getByTestId('webhook-others').scrollIntoViewIfNeeded()
    await shot(page, `webhooks/others-names-${size}.png`)

    await page.getByRole('tab', { name: 'Request' }).click()
    await page.getByRole('button', { name: 'Send test' }).click()
    await expect(page.getByTestId('webhook-test-result')).toContainText('Sent · 200')
    await shot(page, `webhooks/request-${size}.png`)

    await page.getByRole('tab', { name: 'Log' }).click()
    await expect(page.getByTestId('webhook-log')).toBeVisible()
    await shot(page, `webhooks/log-${size}.png`)

    await page.keyboard.press('Escape')
    await page.getByText('Garage lights on a bull').click()
    await page.getByRole('tab', { name: 'Request' }).click()
    await expect(page.getByTestId('webhook-bridge-old')).toBeVisible()
    await shot(page, `webhooks/local-bridge-old-${size}.png`)
    await ctx.close()
  })
}
