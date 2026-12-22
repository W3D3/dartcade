import { test, expect, type Page } from '@playwright/test'
import {
  VIEW,
  X01,
  addGuest,
  api,
  dart,
  entryMode,
  hostLobby,
  leaveLobby,
  open,
  openHash,
  shot,
  startLobbyGame,
  userId,
} from './helpers.js'

// Chat between friends (Chat, Chat-Phone, Chat-Drawer, Chat-Drawer-Open boards): Michael and Phil
// write, Michael shares a game and its leg and invites Phil to his lobby, Phil types and reads; the Chats page,
// the Friends drawer (chat's home: each friend's chat button, a chat opened from it, the Chats tab and
// an open thread in it), the drawer as a phone sheet, the phone list and thread, a toast, and the
// moderators' Chat reports. Also the smoke test that two browsers exchange messages live.

async function playedGame(page: Page): Promise<string> {
  const lobby = await hostLobby(page, "Michael's lobby", X01({ startScore: 32, firstTo: 1 }))
  await addGuest(page, lobby, 'Pia')
  const sessionId = await startLobbyGame(page, lobby)
  await entryMode(page, 'Enter')
  await dart(page, 'D16')
  await page.getByRole('button', { name: 'Finish game' }).click()
  await expect(
    page
      .getByRole('heading', { name: /wins/i })
      .or(page.getByRole('region', { name: /wins/i }))
      .first(),
  ).toBeVisible()
  await leaveLobby(page)
  return sessionId
}

const log = (page: Page) => page.getByRole('log', { name: 'Messages' })
const say = (page: Page, chatId: string, text: string) =>
  api(page).post(`/api/chat/${chatId}/messages`, { clientId: `${text}-${Date.now()}`, text })

test('chat between friends', async ({ browser }) => {
  test.setTimeout(420_000)
  const admin = await open(browser, 'admin', VIEW.wide)
  const michael = await open(browser, 'michael', VIEW.wide)
  const phil = await open(browser, 'phil', VIEW.wide)
  const [michaelId, philId] = [await userId(michael.page), await userId(phil.page)]
  await api(admin.page).put('/api/admin/flags/chat.friends.enabled', { mode: 'users', userIds: [michaelId, philId] })
  await api(michael.page).tryPost('/api/friends/requests', { name: 'phil' })
  await api(phil.page).tryPost('/api/friends/requests', { name: 'michael' })

  const gameId = await playedGame(michael.page)
  const dm = (await api(michael.page).put(`/api/chat/dm/${philId}`, {})) as { id: string }
  await api(michael.page).post(`/api/chat/${dm.id}/messages`, { clientId: `share-${Date.now()}`, gameId })
  await api(michael.page).post(`/api/chat/${dm.id}/messages`, { clientId: `share-leg-${Date.now()}`, gameId, leg: 0 })
  await say(phil.page, dm.id, 'Rematch tomorrow? I want my leg back')
  await say(michael.page, dm.id, 'Deal. Same time?')

  // Live: Michael's lobby invite shows in the thread Phil has open, then Phil writes back
  await openHash(phil.page, `/chat/${dm.id}`)
  await expect(log(phil.page).getByText('Deal. Same time?')).toBeVisible()
  const lobby = await hostLobby(michael.page, 'Friday darts', X01({ startScore: 501, firstTo: 3 }))
  await api(michael.page).post(`/api/lobbies/${lobby.id}/invites`, { userId: philId })
  await expect(phil.page.getByText('Lobby invite', { exact: true }).last()).toBeVisible()
  await phil.page.getByRole('textbox', { name: 'Message michael' }).fill('omw, at the board in 2')
  await phil.page.keyboard.press('Enter')
  await openHash(michael.page, `/chat/${dm.id}`)
  await expect(log(michael.page).getByText('omw, at the board in 2')).toBeVisible()
  await phil.page.getByRole('textbox', { name: 'Message michael' }).fill('can we do first to 3 tonight?')
  await phil.page.keyboard.press('Enter')
  await expect(log(michael.page).getByText('can we do first to 3 tonight?')).toBeVisible()
  await michael.page.getByRole('textbox', { name: 'Message phil' }).fill('Sure, changing it now')
  await michael.page.keyboard.press('Enter')
  await expect(log(phil.page).getByText('Sure, changing it now')).toBeVisible()
  await expect(michael.page.getByText('· Seen')).toBeVisible()

  // Phil is typing while Michael looks
  // A typing push goes out at most every 2 s: wait past the last one
  await phil.page.waitForTimeout(2500)
  await phil.page.getByRole('textbox', { name: 'Message michael' }).pressSequentially('see')
  await expect(michael.page.getByLabel(/is typing/)).toBeVisible()
  await shot(michael.page, 'chat/thread-desktop.png')
  await michael.page.getByRole('button', { name: 'More' }).click()
  await shot(michael.page, 'chat/menu-desktop.png')
  await michael.page.keyboard.press('Escape')

  // The drawer: each friend's chat button with its unread count, a chat opened from it, then the
  // Chats tab and a thread in it
  await openHash(michael.page, '/play')
  await say(phil.page, dm.id, 'see you there')
  await michael.page.getByRole('button', { name: /^Friends:.*1 unread chat/ }).click()
  await expect(michael.page.getByRole('button', { name: 'Chat with phil, 1 unread' })).toBeVisible()
  await shot(michael.page, 'chat/drawer-friends-desktop.png')
  await michael.page.getByRole('button', { name: /^Chat with phil/i }).click()
  await expect(michael.page.getByRole('textbox', { name: 'Message phil' })).toBeFocused()
  await shot(michael.page, 'chat/drawer-friend-open-desktop.png')
  await michael.page.getByRole('button', { name: 'Back to friends' }).click()
  await expect(michael.page.getByRole('button', { name: 'Chat with phil' })).toBeFocused()
  await michael.page.getByRole('tab', { name: /Chats/ }).click()
  await shot(michael.page, 'chat/drawer-desktop.png', { keepToasts: true })
  await michael.page.getByRole('link', { name: /^phil/i }).click()
  await expect(michael.page.getByRole('button', { name: 'Back to chats' })).toBeVisible()
  await shot(michael.page, 'chat/drawer-open-desktop.png')
  await michael.page.keyboard.press('Escape')

  // A toast for a new line while the chat isn't open
  await openHash(michael.page, '/play')
  // Pushes are not stored: /ws/me has to be up again after the reload
  await michael.page.waitForTimeout(3000)
  await say(phil.page, dm.id, 'bringing my new darts')
  await expect(michael.page.getByRole('status').filter({ hasText: 'bringing my new darts' })).toBeVisible()
  await shot(michael.page, 'chat/toast-desktop.png', { keepToasts: true })

  // Phones: the Friends drawer as a full-height sheet from the account menu, a chat filling it;
  // then the Chats page's list and its thread full screen
  const phone = await open(browser, 'michael', VIEW.phone)
  await openHash(phone.page, '/play')
  await phone.page.getByRole('button', { name: /^Account/ }).click()
  await phone.page.getByRole('menuitem', { name: /^Friends/ }).click()
  await phone.page.getByRole('button', { name: /^Chat with phil/i }).click()
  await expect(phone.page.getByRole('textbox', { name: 'Message phil' })).toBeVisible()
  await shot(phone.page, 'chat/drawer-thread-phone.png', { keepToasts: true })
  await phone.page.getByRole('button', { name: 'Back to friends' }).click()
  await shot(phone.page, 'chat/drawer-friends-phone.png', { keepToasts: true })
  await openHash(phone.page, '/chat')
  await expect(phone.page.getByRole('link', { name: /^phil/i })).toBeVisible()
  await shot(phone.page, 'chat/list-phone.png')
  await openHash(phone.page, `/chat/${dm.id}`)
  await expect(phone.page.getByRole('textbox', { name: 'Message phil' })).toBeVisible()
  await shot(phone.page, 'chat/thread-phone.png')

  // A report reaches the moderators
  await phil.page.getByRole('button', { name: 'More' }).click()
  await phil.page.getByRole('menuitem', { name: 'Report', exact: true }).click()
  await phil.page.getByRole('textbox').last().fill('Testing the report flow')
  await phil.page.getByRole('dialog').getByRole('button', { name: 'Report', exact: true }).click()
  await openHash(admin.page, '/admin/chat')
  await expect(admin.page.getByText('Testing the report flow')).toBeVisible()
  await shot(admin.page, 'chat/reports-desktop.png')

  for (const s of [admin, michael, phil, phone]) await s.ctx.close()
})
