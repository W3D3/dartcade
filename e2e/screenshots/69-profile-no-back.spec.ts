import { test, expect } from '@playwright/test'
import { VIEW, open, shot, openHash, userId } from './helpers.js'

// The profile page without a Back button; docs/profile-no-back/<size>-<own|other>.png.
// PROFILE_SHOTS=before takes the same shots on the old code (prefix `before-`).

const prefix = process.env.PROFILE_SHOTS === 'before' ? 'before-' : ''
const SIZES = { desktop: VIEW.wide, phone: VIEW.phone } as const

for (const [size, view] of Object.entries(SIZES)) {
  test(`profile, ${size}`, async ({ browser }) => {
    const luke = await open(browser, 'luke', VIEW.wide)
    const lukeId = await userId(luke.page)
    await luke.ctx.close()

    const { ctx, page } = await open(browser, 'admin', view)
    await openHash(page, `/profile/${lukeId}`)
    await expect(page.getByRole('region', { name: "Luke's card" })).toBeVisible()
    await shot(page, `profile-no-back/${prefix}${size}-other.png`, { settle: 1000 })
    await openHash(page, '/profile')
    await expect(page.getByRole('region', { name: "Admin's card" })).toBeVisible()
    await shot(page, `profile-no-back/${prefix}${size}-own.png`, { settle: 1000 })
    await ctx.close()
  })
}
