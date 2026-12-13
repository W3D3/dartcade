import { test, expect } from '@playwright/test'
import {
  VIEW,
  X01,
  addGuest,
  api,
  closeToasts,
  dart,
  entryMode,
  hostLobby,
  open,
  openHash,
  shot,
  startLobbyGame,
  userId,
} from './helpers.js'

// Sharing a game (the Share buttons and the picker): Michael finishes a game against a guest, the
// win screen offers Share; on its details page Share opens the picker with his friend Phil, and the
// leg picked there has its own Share leg.

test('share a game and a leg', async ({ browser }) => {
  test.setTimeout(240_000)
  const admin = await open(browser, 'admin', VIEW.wide)
  const michael = await open(browser, 'michael', VIEW.wide)
  const phil = await open(browser, 'phil', VIEW.wide)
  const ids = [await userId(michael.page), await userId(phil.page)]
  await api(admin.page).put('/api/admin/flags/chat.friends.enabled', { mode: 'users', userIds: ids })
  await api(michael.page).tryPost('/api/friends/requests', { name: 'phil' })
  await api(phil.page).tryPost('/api/friends/requests', { name: 'michael' })

  const lobby = await hostLobby(michael.page, 'Friday darts', X01({ startScore: 32, firstTo: 1 }))
  await addGuest(michael.page, lobby, 'Pia')
  const gameId = await startLobbyGame(michael.page, lobby)
  await entryMode(michael.page, 'Enter')
  await dart(michael.page, 'D16')
  await michael.page.getByRole('button', { name: 'Finish game' }).click()
  await expect(michael.page.getByRole('button', { name: 'Share' })).toBeVisible()
  await shot(michael.page, 'chat/share-win-desktop.png')

  await openHash(michael.page, `/stats/history/${gameId}`)
  await closeToasts(michael.page)
  await michael.page.getByRole('button', { name: 'Share', exact: true }).click()
  await expect(michael.page.getByRole('dialog', { name: 'Share match' }).getByRole('button', { name: 'Share with phil' })).toBeVisible()
  await shot(michael.page, 'chat/share-picker-desktop.png', { keepToasts: true })
  await michael.page.getByRole('dialog').getByRole('button', { name: 'Share with phil' }).click()
  await expect(michael.page.getByText('Shared with phil.')).toBeVisible()
  await michael.page.keyboard.press('Escape')

  await michael.page.getByRole('group', { name: 'Leg' }).getByRole('button', { name: 'Leg 1' }).click()
  await expect(michael.page.getByRole('button', { name: 'Share leg 1' })).toBeVisible()
  await shot(michael.page, 'chat/share-leg-desktop.png')

  // From a History row: the picker sits in a cell that lets clicks through, it must still take them
  await openHash(michael.page, '/stats/history')
  await michael.page.getByRole('button', { name: 'Share this game' }).first().click()
  const picker = michael.page.getByRole('dialog', { name: 'Share match' })
  await picker.getByRole('searchbox', { name: 'Search groups and friends' }).click()
  await michael.page.keyboard.type('phi')
  await expect(picker.getByRole('button', { name: 'Share with phil' })).toBeVisible()
  await expect(michael.page).toHaveURL(/\/stats\/history$/)
  // Its backdrop takes clicks too, or a click beside the picker opens the row under it
  await expect(picker.locator('xpath=ancestor::*[@data-screenshot-omit]')).toHaveCSS('pointer-events', 'auto')

  for (const s of [admin, michael, phil]) await s.ctx.close()
})
