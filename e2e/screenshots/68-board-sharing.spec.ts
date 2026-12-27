import { test, expect } from '@playwright/test'
import type { Page } from '@playwright/test'
import { VIEW, open, shot, hostLobby, startLobbyGame, endGame, X01, type View } from './helpers.js'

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

// A friend playing at a shared board: the admin's own board is answered as Christoph's, shared with them,
// so the match screen's board menu is the friend's (Shared by, the commands, no big screen); then the
// server refuses a Reset (the share ended) and the toast says why
for (const [name, view] of [
  ['desktop', VIEW.desktop],
  ['phone', VIEW.phone],
] as const) {
  test(`board sharing: friend's board menu on the match screen, ${name}`, async ({ browser }) => {
    const { ctx, page } = await open(browser, 'admin', view)
    const { boards } = (await (await page.request.get('/api/boards')).json()) as { boards: { id: string; name: string }[] }
    const board = boards[0]
    await page.route('**/api/boards', route => route.fulfill({ json: { boards: [] } }))
    await page.route('**/api/boards/shared', route =>
      route.fulfill({
        json: {
          boards: [
            { ...board, online: true, bmReachable: true, detectionSource: 'board-manager', ownerId: 'u-chris', ownerName: 'Christoph' },
          ],
        },
      }),
    )
    await page.route('**/api/boards/*/status', route => route.fulfill({ json: { status: 'Throw', running: true, event: null } }))
    await page.routeWebSocket(/\/ws\?/, ws => {
      const server = ws.connectToServer()
      ws.onMessage(m => server.send(m))
      server.onMessage(m => {
        try {
          const msg = JSON.parse(String(m))
          if (msg.type === 'snapshot') for (const seat of msg.seats) seat.boardOnline = true
          ws.send(JSON.stringify(msg))
        } catch {
          ws.send(m)
        }
      })
    })
    const lobby = await hostLobby(page, 'Shared board lobby', X01())
    await startLobbyGame(page, lobby)
    const menu = page.getByRole('button', { name: new RegExp(board.name) }).first()
    await expect(menu).toBeVisible()
    await menu.click()
    await expect(page.getByText('Shared by Christoph')).toBeVisible()
    await page.waitForTimeout(500)
    await shot(page, `board-sharing/match-controls-${name}.png`)
    await page.route('**/api/boards/*/reset', route => route.fulfill({ status: 403, json: { error: 'forbidden' } }))
    await page.getByRole('button', { name: 'Reset', exact: true }).click()
    await expect(page.getByText('its owner stopped sharing it')).toBeVisible()
    await shot(page, `board-sharing/match-access-ended-${name}.png`)
    await page.setViewportSize({ width: VIEW.desktop.width, height: VIEW.desktop.height })
    await page.keyboard.press('Escape')
    await endGame(page)
    await ctx.close()
  })
}
