import { test, expect, type Page } from '@playwright/test'
import { VIEW, X01, api, hostLobby, joinLobby, open, openHash, shot, userId } from './helpers.js'

// The lobby's chat (Lobby-Chat board): Michael hosts, Phil and Luke join and write; the lobby's
// history (joined, ready, the game changed) sits between the lines. From lg up it is a dock at the
// bottom right over the lobby, opened by a click or a chat toast; below lg the side panel's Chat tab.

async function lobbyChatId(page: Page, lobbyId: string): Promise<string> {
  return ((await api(page).get(`/api/chat/lobby/${lobbyId}`)) as { id: string }).id
}
const say = (page: Page, chatId: string, text: string) =>
  api(page).post(`/api/chat/${chatId}/messages`, { clientId: `${text}-${Date.now()}`, text })

test('lobby chat', async ({ browser }) => {
  test.setTimeout(240_000)
  const admin = await open(browser, 'admin', VIEW.wide)
  const michael = await open(browser, 'michael', VIEW.wide)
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

  // From lg up the chat is a dock at the bottom right: closed, its button counts the unread lines
  await openHash(michael.page, '/lobby')
  const bubble = michael.page.getByRole('button', { name: /lobby chat/ })
  await expect(bubble).toHaveAccessibleName(/unread/)
  await shot(michael.page, 'lobby-chat/desktop-1440-closed.png')
  await bubble.click()
  const dock = michael.page.getByRole('region', { name: 'Lobby chat' })
  await expect(dock.getByText('ready when you are')).toBeVisible()
  await expect(dock.getByText(/is ready/)).toBeVisible()
  await shot(michael.page, 'lobby-chat/desktop-1440-open.png')

  const laptop = await open(browser, 'michael', { width: 1280, height: 800, scale: 1 })
  await openHash(laptop.page, '/lobby')
  await expect(laptop.page.getByRole('button', { name: /lobby chat/ })).toBeVisible()
  await shot(laptop.page, 'lobby-chat/desktop-1280-closed.png')
  await laptop.page.getByRole('button', { name: /lobby chat/ }).click()
  await expect(laptop.page.getByRole('region', { name: 'Lobby chat' }).getByText('ready when you are')).toBeVisible()
  await shot(laptop.page, 'lobby-chat/desktop-1280-open.png')

  const tablet = await open(browser, 'luke', VIEW.tablet)
  await say(phil.page, chatId, 'luke you there?')
  await openHash(tablet.page, '/lobby')
  await expect(tablet.page.getByRole('button', { name: /lobby chat, \d+ unread/ })).toBeVisible()
  await shot(tablet.page, 'lobby-chat/tablet-closed.png')
  await tablet.page.getByRole('button', { name: /lobby chat/ }).click()
  await expect(tablet.page.getByRole('region', { name: 'Lobby chat' }).getByText('luke you there?')).toBeVisible()
  await shot(tablet.page, 'lobby-chat/tablet-open.png')

  // Below lg it stays the side panel's Chat tab
  const portrait = await open(browser, 'phil', VIEW.tabletPortrait)
  await openHash(portrait.page, '/lobby?panel=chat')
  await expect(portrait.page.getByRole('region', { name: 'Lobby chat' }).getByText('ready when you are')).toBeVisible()
  await portrait.page.getByRole('textbox', { name: 'Message the lobby' }).scrollIntoViewIfNeeded()
  await shot(portrait.page, 'lobby-chat/tablet-portrait.png')

  const phone = await open(browser, 'phil', VIEW.phone)
  await openHash(phone.page, '/lobby?panel=chat')
  await expect(phone.page.getByRole('region', { name: 'Lobby chat' }).getByText('ready when you are')).toBeVisible()
  await phone.page.getByRole('textbox', { name: 'Message the lobby' }).scrollIntoViewIfNeeded()
  await shot(phone.page, 'lobby-chat/phone.png')

  for (const s of [admin, michael, laptop, phil, luke, tablet, portrait, phone]) await s.ctx.close()
})
