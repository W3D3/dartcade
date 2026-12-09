import { test, expect, type Page } from '@playwright/test'
import { VIEW, X01, api, hostLobby, joinLobby, open, openHash, shot, userId } from './helpers.js'

// The lobby's chat (Lobby-Chat board): Michael hosts, Phil and Luke join and write; the lobby's
// history (joined, ready, the game changed) sits between the lines. From 2xl up it is the page's
// right column; below that (a tablet here) it is the side panel's Chat tab.

async function lobbyChatId(page: Page, lobbyId: string): Promise<string> {
  return ((await api(page).get(`/api/chat/lobby/${lobbyId}`)) as { id: string }).id
}
const say = (page: Page, chatId: string, text: string) =>
  api(page).post(`/api/chat/${chatId}/messages`, { clientId: `${text}-${Date.now()}`, text })

test('lobby chat', async ({ browser }) => {
  test.setTimeout(240_000)
  const admin = await open(browser, 'admin', VIEW.wide)
  // From 2xl (1536) up the chat is the right column: a 1080p monitor
  const michael = await open(browser, 'michael', { width: 1920, height: 1080, scale: 1 })
  const phil = await open(browser, 'phil', VIEW.wide)
  const luke = await open(browser, 'luke', VIEW.wide)
  const ids = await Promise.all([michael, phil, luke].map(s => userId(s.page)))
  await api(admin.page).put('/api/admin/flags/chat.ingame.enabled', { mode: 'users', userIds: ids })

  const lobby = await hostLobby(michael.page, 'Friday darts', X01({ startScore: 501, firstTo: 2 }))
  await joinLobby(phil.page, lobby)
  const chatId = await lobbyChatId(phil.page, lobby.id)
  await say(phil.page, chatId, 'Can we do first to 3 tonight?')
  await api(michael.page).patch(`/api/lobbies/${lobby.id}`, { nextGame: X01({ startScore: 501, firstTo: 3 }) })
  await joinLobby(luke.page, lobby)
  await say(luke.page, chatId, 'evening all')
  await say(luke.page, chatId, 'give me 2 min to calibrate')
  await say(michael.page, chatId, 'No rush, still waiting for the others')
  await openHash(phil.page, '/lobby')
  await phil.page.getByRole('button', { name: "I'm ready" }).click()
  await say(phil.page, chatId, 'ready when you are')

  await openHash(michael.page, '/lobby')
  const column = michael.page.getByRole('region', { name: 'Lobby chat' })
  await expect(column.getByText('ready when you are')).toBeVisible()
  await expect(column.getByText(/is ready/)).toBeVisible()
  await shot(michael.page, 'chat/lobby-desktop.png')

  const tablet = await open(browser, 'phil', VIEW.tablet)
  await openHash(tablet.page, '/lobby?panel=chat')
  await expect(tablet.page.getByRole('region', { name: 'Lobby chat' }).getByText('ready when you are')).toBeVisible()
  await tablet.page.getByRole('textbox', { name: 'Message the lobby' }).scrollIntoViewIfNeeded()
  await shot(tablet.page, 'chat/lobby-tablet.png')

  for (const s of [admin, michael, phil, luke, tablet]) await s.ctx.close()
})
