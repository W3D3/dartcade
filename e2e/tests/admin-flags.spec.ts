import { test, expect } from '@playwright/test'
import type { Page } from '@playwright/test'
import { makeAdmin } from '../fixtures/auth.js'
import { E2E_ORIGIN } from '../fixtures/origin.js'

// Two concurrent identities (admin + a non-admin player) need two browser contexts: the
// fixtures/auth.ts `adminPage`/`authedPage` fixtures both key off the single `page` fixture, so
// requesting both in one test would sign them in on the same cookie jar.
//
// This flips FLAG_KEY for everyone on the shared e2e backend while it runs (cleared after): other
// specs running in parallel mustn't assert what Settings looks like by default for a non-admin.
const FLAG_KEY = 'lights.enabled'

async function signIn(page: Page, email: string, name: string, password = 'TestPass1!'): Promise<void> {
  const headers = { Origin: E2E_ORIGIN }
  // The admin account may already exist from an earlier run/worker: only the sign-in must succeed
  await page.request.post(`${E2E_ORIGIN}/api/auth/sign-up/email`, { data: { name, email, password, acceptTerms: true }, headers })
  const res = await page.request.post(`${E2E_ORIGIN}/api/auth/sign-in/email`, { data: { email, password }, headers })
  expect(res.ok(), `sign-in failed for ${email}: ${res.status()} ${await res.text()}`).toBeTruthy()
}

async function clearOverride(admin: Page): Promise<void> {
  await admin.request.delete(`${E2E_ORIGIN}/api/admin/flags/${FLAG_KEY}`, { headers: { Origin: E2E_ORIGIN } })
}

let admin: Page

test.beforeEach(async ({ browser }, testInfo) => {
  const ctx = await browser.newContext()
  admin = await ctx.newPage()
  // One admin per worker, as fixtures/auth.ts's adminPage; the role is read per request, so setting it after sign-in counts
  const email = `e2e-admin-${testInfo.parallelIndex}@test.local`
  await signIn(admin, email, `e2eadmin${testInfo.parallelIndex}`)
  makeAdmin(email)
  await clearOverride(admin)
})

test.afterEach(async () => {
  // However the test ended, don't leave 121 turned on for everyone else
  await clearOverride(admin)
  await admin.context().close()
})

test('an admin turns Lights on for everyone at runtime, and a player sees it with no restart', async ({ browser }, testInfo) => {
  // Five cold page loads from the Vite dev server (about 4000 modules each): 5 to 7 s apiece on a busy CI runner, so the default 30 s is no margin
  test.slow()
  const playerCtx = await browser.newContext()
  const player = await playerCtx.newPage()
  const ts = Date.now()
  // Short enough for the name rules (2-20 chars): fixtures/auth.ts's authedPage follows the same shape
  await signIn(player, `e2e-fp-${testInfo.workerIndex}-${ts}@test.local`, `e2efp${testInfo.workerIndex}-${ts.toString(36)}`)

  const card = player.getByRole('link', { name: 'Lights', exact: true })

  // Before: Lights is admins-only, so a plain player's Settings has no Lights section
  await player.goto('/#/settings')
  await expect(card).toHaveCount(0)

  // The admin opens the flag's row, which opens its details card beside the table, and turns it on for everyone
  await admin.goto('/#/admin/flags')
  const flagRow = admin.getByRole('row', { name: `Open details for ${FLAG_KEY}` })
  await expect(flagRow).toBeVisible()
  await flagRow.click()
  await expect(flagRow).toHaveAttribute('aria-current', 'true')
  await expect(admin).toHaveURL(new RegExp(`\\?flag=${FLAG_KEY.replaceAll('.', '\\.')}$`))
  const panel = admin.getByRole('region', { name: FLAG_KEY })
  await expect(panel.getByRole('heading', { name: FLAG_KEY })).toBeVisible()
  await panel.getByRole('radio', { name: 'Everyone', exact: true }).click()
  await panel.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(panel.getByText('Live now', { exact: false })).toBeVisible()

  // After: the same player, reloading, now sees the Lights section
  await player.reload()
  await expect(card).toBeVisible()

  // The admin sets it back to its default (admins-only)
  await panel.getByRole('radio', { name: /^Default/ }).click()
  await panel.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(panel.getByText('Live now', { exact: false })).toBeVisible()

  await player.reload()
  await expect(card).toHaveCount(0)

  await playerCtx.close()
})
