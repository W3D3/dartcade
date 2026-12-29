import { test, expect } from '@playwright/test'
import { BASE, VIEW, open, openHash, shot, userId } from './helpers.js'

// Seasons (Progress, Mobile-Progress, Rewards boards): Progress and Rewards before the flag, and with
// progression.seasons.enabled turned on for the admin through #/admin/flags' API
const KEY = 'progression.seasons.enabled'

test('seasons: Progress and Rewards before and with seasons', async ({ browser }) => {
  test.setTimeout(300_000)
  const admin = await open(browser, 'admin', VIEW.wide)
  const phone = await open(browser, 'admin', VIEW.phone)
  const headers = { Origin: BASE }
  const set = (body: object) => admin.page.request.put(`${BASE}/api/admin/flags/${KEY}`, { data: body, headers })
  const pages = async (state: 'before' | 'after') => {
    for (const [s, name] of [
      [admin, 'desktop'],
      [phone, 'phone'],
    ] as const) {
      await openHash(s.page, '/progress')
      // The flag is read at load
      await s.page.reload()
      await expect(s.page.getByRole('region', { name: 'Level' })).toBeVisible()
      if (state === 'after') await expect(s.page.getByRole('region', { name: /^Season 1 · ends / })).toBeVisible()
      await shot(s.page, `seasons/progress-${state}-${name}.png`, { settle: 1500 })
      await openHash(s.page, '/progress/rewards')
      await expect(s.page.getByRole('region', { name: 'Your level' })).toBeVisible()
      await shot(s.page, `seasons/rewards-${state}-${name}.png`, { settle: 1500 })
    }
  }
  try {
    await set({ mode: 'off' })
    await pages('before')
    await set({ mode: 'users', userIds: [await userId(admin.page)] })
    await pages('after')
  } finally {
    await admin.page.request.delete(`${BASE}/api/admin/flags/${KEY}`, { headers })
    await phone.ctx.close()
    await admin.ctx.close()
  }
})
