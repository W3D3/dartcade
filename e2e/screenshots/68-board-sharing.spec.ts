import { test, expect } from '@playwright/test'
import type { Page } from '@playwright/test'
import { VIEW, open, shot, hostLobby, startLobbyGame, endGame, X01, type View } from './helpers.js'

// Board sharing (boards.sharing.enabled, on for the admin): the owner's Shared with card on the selected
// board (two of the admin's seeded friends), and a friend's board shared with the admin (answered here):
// a chip beside the admin's own, its panel with the owner-only controls off and the Rename tooltip open.
async function answers(page: Page) {
  // Each scene starts with no default board (the Make default board scene sets one)
  await page.request.put('/api/me/preferences', { data: { defaultBoard: null } })
  // The admin's first two seeded friends: the card shows each as the Friends list does
  const { friends } = (await (await page.request.get('/api/friends')).json()) as { friends: { id: string; name: string }[] }
  const shares = friends.slice(0, 2).map(f => ({ userId: f.id, name: f.name, sharedAt: '2026-12-20T18:00:00.000Z' }))
  await page.route('**/api/boards/*/shares', route => route.fulfill({ json: { shares } }))
  const shared = { bmReachable: true, detectionSource: 'board-manager' }
  await page.route('**/api/boards/shared', route =>
    route.fulfill({
      json: {
        boards: [
          { ...shared, id: 'b-garage', name: 'Garage', online: true, ownerId: 'u-chris', ownerName: 'Christoph' },
          { ...shared, id: 'b-club', name: 'Club room', online: false, detectionSource: null, ownerId: 'u-anna', ownerName: 'Anna' },
        ],
      },
    }),
  )
  // Not playing at it: the server refuses its commands
  await page.route('**/api/boards/b-garage/status', route => route.fulfill({ status: 403, json: { error: 'forbidden' } }))
  // The seed's lobby invite toast sits over the board chips on a phone
  await page.addInitScript(() => {
    document.addEventListener('DOMContentLoaded', () => {
      const style = document.createElement('style')
      style.textContent = '[aria-labelledby="invite-toast-title"] { display: none !important }'
      document.head.append(style)
    })
  })
}

for (const [name, view] of [
  ['desktop', VIEW.desktop],
  ['phone', VIEW.phoneTall],
] as const) {
  test(`board sharing: owner, ${name}`, async ({ browser }) => {
    const { ctx, page } = await open(browser, 'admin', view)
    await answers(page)
    await page.goto('/#/settings/boards')
    const card = page.getByRole('region', { name: 'Shared with', exact: true })
    await expect(card.getByRole('listitem')).toHaveCount(2)
    await card.scrollIntoViewIfNeeded()
    await shot(page, `board-sharing/owner-${name}.png`)
    await ctx.close()
  })

  test(`board sharing: a friend's board selected, ${name}`, async ({ browser }) => {
    const { ctx, page } = await open(browser, 'admin', name === 'phone' ? VIEW.phone : view)
    await answers(page)
    await page.goto('/#/settings/boards')
    await page.getByRole('button', { name: /Garage.*Christoph/ }).click()
    await expect(page.getByText('Shared by Christoph')).toBeVisible()
    await page.getByRole('button', { name: 'Rename board' }).hover()
    await expect(page.getByText('Only Christoph can rename this board.')).toBeVisible()
    await shot(page, `board-sharing/friend-${name}.png`, { keepPointer: true })
    await ctx.close()
  })

  test(`board sharing: make default board, ${name}`, async ({ browser }) => {
    const { ctx, page } = await open(browser, 'admin', name === 'phone' ? VIEW.phone : view)
    await answers(page)
    await page.goto('/#/settings/boards')
    await page.getByRole('button', { name: 'Make default board' }).click()
    await expect(page.getByText('is your default board.')).toBeVisible()
    await shot(page, `board-sharing/default-board-${name}.png`, { keepToasts: true })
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
