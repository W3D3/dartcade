import { test, expect } from '../fixtures/auth.js'
import { E2E_ORIGIN } from '../fixtures/origin.js'

const headers = { Origin: E2E_ORIGIN }
const key = 'progression.seasons.enabled'

// Seasons for one account, turned on at #/admin/flags (its API), never FLAGS_ON: Progress and
// Rewards look as before while it is off, and name the season once it is on.
test('seasons: Progress and Rewards name the season only with the flag on', async ({ adminPage: page }) => {
  const me = (await (await page.request.get(`${E2E_ORIGIN}/api/me`)).json()) as { id: string }
  const set = (body: object) => page.request.put(`${E2E_ORIGIN}/api/admin/flags/${key}`, { data: body, headers })
  try {
    expect((await set({ mode: 'off' })).ok()).toBeTruthy()
    await page.goto('/#/progress')
    const level = page.getByRole('region', { name: 'Level' })
    await expect(level).toContainText('XP total')
    await expect(page.getByRole('region', { name: /^Season 1 · ends / })).toHaveCount(0)

    expect((await set({ mode: 'users', userIds: [me.id] })).ok()).toBeTruthy()
    await page.reload()
    const strip = page.getByRole('region', { name: /^Season 1 · ends / })
    await expect(strip).toBeVisible({ timeout: 20_000 })
    await expect(strip).toContainText('Opening season')
    await expect(strip).toContainText('Everything you unlocked stays yours.')
    await expect(level).toContainText('Season level')
    await expect(level).toContainText('XP this season')

    await page.goto('/#/progress/rewards')
    await expect(page.getByRole('heading', { name: 'Season 1 rewards' })).toBeVisible()
    await expect(page.getByRole('region', { name: /^Season 1 · ends / })).toBeVisible()
    await expect(page.getByText(/Season level · \d+ of 50 unlocked/)).toBeVisible()
  } finally {
    await page.request.delete(`${E2E_ORIGIN}/api/admin/flags/${key}`, { headers })
  }
})
