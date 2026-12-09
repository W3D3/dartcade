import { test, expect, type Page } from '@playwright/test'
import { VIEW, X01, api, hostLobby, joinLobby, open, openHash, shot, startLobbyGame, userId } from './helpers.js'

// Chat during a match (Match-Chat, Match-Chat-Phone boards): Michael and Phil play from one lobby.
// Closed, a new line peeks under the header and counts on the Chat button; open, the panel sits
// over the player cards, not the board; on a phone a new line is a strip at the bottom.

const say = (page: Page, chatId: string, text: string) =>
  api(page).post(`/api/chat/${chatId}/messages`, { clientId: `${text}-${Date.now()}`, text })

test('match chat', async ({ browser }) => {
  test.setTimeout(240_000)
  const admin = await open(browser, 'admin', VIEW.wide)
  const michael = await open(browser, 'michael', VIEW.wide)
  const phil = await open(browser, 'phil', VIEW.phone)
  const ids = await Promise.all([michael, phil].map(s => userId(s.page)))
  await api(admin.page).put('/api/admin/flags/chat.ingame.enabled', { mode: 'users', userIds: ids })

  const lobby = await hostLobby(michael.page, 'Friday darts', X01({ startScore: 501, firstTo: 2 }))
  await joinLobby(phil.page, lobby)
  const sessionId = await startLobbyGame(michael.page, lobby)
  const chatId = ((await api(phil.page).get(`/api/chat/game/${sessionId}`)) as { id: string }).id
  await openHash(phil.page, `/session/${sessionId}`)
  await openHash(michael.page, `/session/${sessionId}`)
  await expect(michael.page.getByRole('button', { name: /^Match chat/ })).toBeVisible()
  // Pushes are not stored: /ws/me has to be up after the reload
  await michael.page.waitForTimeout(3000)

  await say(phil.page, chatId, 'that 140 though')
  await expect(michael.page.getByRole('button', { name: 'Match chat: 1 new' })).toBeVisible()
  await expect(michael.page.getByRole('status').filter({ hasText: 'that 140 though' })).toBeVisible()
  await shot(michael.page, 'chat/match-peek-desktop.png', { keepToasts: true })

  await michael.page.getByRole('button', { name: /^Match chat/ }).click()
  await expect(michael.page.getByRole('dialog', { name: 'Match chat' })).toBeVisible()
  await shot(michael.page, 'chat/match-open-desktop.png', { keepToasts: true })

  await phil.page.waitForTimeout(1000)
  await michael.page.getByRole('dialog', { name: 'Match chat' }).getByRole('button', { name: 'Unlucky' }).click()
  await expect(phil.page.getByRole('status').filter({ hasText: 'Unlucky' })).toBeVisible()
  await shot(phil.page, 'chat/match-phone.png', { keepToasts: true })

  for (const s of [admin, michael, phil]) await s.ctx.close()
})
