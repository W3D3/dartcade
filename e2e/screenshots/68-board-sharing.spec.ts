import { test, expect } from '@playwright/test'
import type { Page } from '@playwright/test'
import { VIEW, open, shot, type View } from './helpers.js'

// Board sharing (boards.sharing.enabled, on for the admin): the owner's Shared with card on the selected
// board (two of the admin's seeded friends), and the Shared with you list a friend sees (answered here).
async function answers(page: Page) {
  // The admin's first two seeded friends: the card shows each as the Friends list does
  const { friends } = (await (await page.request.get('/api/friends')).json()) as { friends: { id: string; name: string }[] }
  const shares = friends.slice(0, 2).map(f => ({ userId: f.id, name: f.name, sharedAt: '2026-12-20T18:00:00.000Z' }))
  await page.route('**/api/boards/*/shares', route => route.fulfill({ json: { shares } }))
  await page.route('**/api/boards/shared', route =>
    route.fulfill({
      json: {
        boards: [
          { id: 'b-garage', name: 'Garage', online: true, ownerId: 'u-chris', ownerName: 'Christoph' },
          { id: 'b-club', name: 'Club room', online: false, ownerId: 'u-anna', ownerName: 'Anna' },
        ],
      },
    }),
  )
}

const scenes: { name: string; view: View; card: string }[] = [
  { name: 'owner-desktop', view: VIEW.desktop, card: 'Shared with' },
  { name: 'friend-desktop', view: VIEW.desktop, card: 'Shared with you' },
  { name: 'owner-phone', view: VIEW.phoneTall, card: 'Shared with' },
  { name: 'friend-phone', view: VIEW.phoneTall, card: 'Shared with you' },
]

for (const s of scenes) {
  test(`board sharing: ${s.name}`, async ({ browser }) => {
    const { ctx, page } = await open(browser, 'admin', s.view)
    await answers(page)
    await page.goto('/#/settings/boards')
    const card = page.getByRole('region', { name: s.card, exact: true })
    await expect(card).toBeVisible()
    if (s.card === 'Shared with') await expect(card.getByRole('listitem')).toHaveCount(2)
    await card.scrollIntoViewIfNeeded()
    await shot(page, `board-sharing/${s.name}.png`)
    await ctx.close()
  })
}
