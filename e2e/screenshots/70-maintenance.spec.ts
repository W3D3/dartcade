import { test, expect } from '@playwright/test'
import type { Page } from '@playwright/test'
import { BASE, VIEW, open, openHash, shot, api, hostLobby, addGuest, X01, startLobbyGame, endActiveGames } from './helpers.js'

// The maintenance notice (#/admin/maintenance), posted by the admin through the real API:
// docs/maintenance/<size>-<scene>.png. Every scene clears it again, so other scenes never show it.
const MESSAGE = 'Dartcade is moving to a bigger server. Games still running then will be ended.'
const quarter = 15 * 60_000

function window(fromNowMs: number, lengthMs: number) {
  const start = Math.ceil((Date.now() + fromNowMs) / quarter) * quarter
  return { startsAt: new Date(start).toISOString(), endsAt: new Date(start + lengthMs).toISOString() }
}

async function post(admin: Page, body: object): Promise<void> {
  await api(admin).put('/api/admin/maintenance', body)
}
async function clear(admin: Page): Promise<void> {
  const res = await admin.request.delete('/api/admin/maintenance', { headers: { Origin: BASE } })
  expect(res.status()).toBe(204)
}

const banner = (page: Page) => page.getByTestId('maintenance-banner')

test.describe.configure({ mode: 'serial' })

test('a warning with a countdown on every page, pushed live, then dismissed to the chip', async ({ browser }) => {
  const admin = await open(browser, 'admin', VIEW.wide)
  for (const [name, view] of [
    ['desktop', VIEW.wide],
    ['phone', VIEW.phone],
  ] as const) {
    const { ctx, page } = await open(browser, 'phil', view)
    await openHash(page, '/')
    await expect(page.getByRole('heading').first()).toBeVisible()
    await expect(banner(page)).toHaveCount(0)
    // Pushed over /ws/me: no reload
    await post(admin.page, { message: MESSAGE, tone: 'warning', ...window(3 * 3_600_000, 2 * 3_600_000) })
    await expect(banner(page)).toContainText(MESSAGE)
    await expect(banner(page)).toContainText(/Planned maintenance: .* \(your time\) · in \d h( \d+ min)?/)
    await shot(page, `maintenance/${name}-banner.png`)

    await page.getByRole('button', { name: 'Dismiss the maintenance notice' }).click()
    await expect(banner(page)).toHaveCount(0)
    const chip = page.getByRole('button', { name: 'Maintenance notice' })
    await chip.click()
    await expect(page.getByText(MESSAGE)).toBeVisible()
    await shot(page, `maintenance/${name}-dismissed.png`, { keepPointer: true })
    await ctx.close()
    await clear(admin.page)
  }
  await admin.ctx.close()
})

test('in progress, in the info tone', async ({ browser }) => {
  const admin = await open(browser, 'admin', VIEW.wide)
  const start = Date.now() - quarter
  await post(admin.page, {
    message: 'Upgrading the database: games may lag for a few minutes.',
    tone: 'info',
    startsAt: new Date(start).toISOString(),
    endsAt: new Date(start + 4 * quarter).toISOString(),
  })
  const { ctx, page } = await open(browser, 'phil', VIEW.wide)
  await openHash(page, '/play')
  await expect(banner(page)).toContainText('Maintenance in progress')
  await shot(page, 'maintenance/desktop-in-progress.png')
  await ctx.close()
  await clear(admin.page)
  await admin.ctx.close()
})

test('on the signed-out pages, and in the last 15 minutes without a close button', async ({ browser }) => {
  const admin = await open(browser, 'admin', VIEW.wide)
  await post(admin.page, { message: MESSAGE, tone: 'warning', ...window(10 * 60_000, 3_600_000) })
  for (const [name, view] of [
    ['desktop', VIEW.wide],
    ['phone', VIEW.phone],
  ] as const) {
    const { ctx, page } = await open(browser, null, view)
    await openHash(page, '/login')
    await expect(banner(page)).toContainText(/in \d+ min/)
    await expect(page.getByRole('button', { name: 'Dismiss the maintenance notice' })).toHaveCount(0)
    await shot(page, `maintenance/${name}-signed-out.png`)
    await ctx.close()
  }
  await clear(admin.page)
  await admin.ctx.close()
})

test('the match screen on a phone keeps its layout: a chip in the header, not the banner', async ({ browser }) => {
  const admin = await open(browser, 'admin', VIEW.wide)
  await post(admin.page, { message: MESSAGE, tone: 'warning', ...window(3 * 3_600_000, 2 * 3_600_000) })
  // Set up and ended on a desktop: the phone's header has no End button
  const desk = await open(browser, 'phil', VIEW.wide)
  const lobby = await hostLobby(desk.page, "Phil's lobby", X01())
  await addGuest(desk.page, lobby, 'Anna')
  const session = await startLobbyGame(desk.page, lobby)
  const { ctx, page } = await open(browser, 'phil', VIEW.phone)
  await openHash(page, `/session/${session}`)
  await expect(page.getByText('Anna').first()).toBeVisible()
  await expect(banner(page)).toHaveCount(0)
  await shot(page, 'maintenance/phone-match.png')
  await page.getByRole('button', { name: 'Maintenance notice' }).click()
  await expect(page.getByText(MESSAGE)).toBeVisible()
  await shot(page, 'maintenance/phone-match-open.png', { keepPointer: true })
  await ctx.close()
  await endActiveGames(desk.page)
  await desk.ctx.close()
  await clear(admin.page)
  await admin.ctx.close()
})

test('the admin page: the notice, who saved it, and the live preview', async ({ browser }) => {
  for (const [name, view] of [
    ['desktop', VIEW.wide],
    ['phone', VIEW.phoneTall],
  ] as const) {
    const { ctx, page } = await open(browser, 'admin', view)
    await post(page, { message: MESSAGE, tone: 'warning', ...window(3 * 3_600_000, 2 * 3_600_000) })
    await openHash(page, '/admin/maintenance')
    await expect(page.getByText('Shown to everyone.')).toBeVisible()
    await page.getByRole('textbox', { name: 'Message' }).fill(`${MESSAGE} Thanks for your patience!`)
    await expect(page.getByTestId('maintenance-banner').last()).toContainText('Thanks for your patience!')
    await shot(page, `maintenance/${name}-admin.png`)
    await clear(page)
    await ctx.close()
  }
})
