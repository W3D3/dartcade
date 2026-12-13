import { test, expect, type Page } from '@playwright/test'
import { VIEW, api, closeToasts, open, openHash, shot, userId } from './helpers.js'

// Group chats (Chat-Group-New, Chat-Group boards): Michael starts "Tuesday crew" with Phil and
// Luke from New group, they answer, Michael adds Gerwyn from Members; the dialog, the thread,
// Members and the phone thread.

const say = (page: Page, chatId: string, text: string) =>
  api(page).post(`/api/chat/${chatId}/messages`, { clientId: `${text}-${Date.now()}`, text })

test('group chats', async ({ browser }) => {
  test.setTimeout(240_000)
  const admin = await open(browser, 'admin', VIEW.wide)
  const michael = await open(browser, 'michael', VIEW.wide)
  const phil = await open(browser, 'phil', VIEW.wide)
  const luke = await open(browser, 'luke', VIEW.wide)
  const gerwyn = await open(browser, 'gerwyn', VIEW.wide)
  const ids = await Promise.all([michael, phil, luke, gerwyn].map(s => userId(s.page)))
  await api(admin.page).put('/api/admin/flags/chat.friends.enabled', { mode: 'users', userIds: ids })
  for (const [friend, name] of [
    [phil, 'phil'],
    [luke, 'luke'],
    [gerwyn, 'gerwyn'],
  ] as const) {
    await api(michael.page).tryPost('/api/friends/requests', { name })
    await api(friend.page).tryPost('/api/friends/requests', { name: 'michael' })
  }

  // New group: a name and two friends
  await openHash(michael.page, '/chat')
  // A toast under an open dialog can't be closed: close it first
  await closeToasts(michael.page)
  await michael.page.getByRole('button', { name: 'New group' }).click()
  const dialog = michael.page.getByRole('dialog', { name: 'New group' })
  await dialog.getByRole('textbox', { name: 'Group name' }).fill('Tuesday crew')
  await dialog.getByRole('checkbox', { name: 'Add phil' }).click()
  await dialog.getByRole('checkbox', { name: 'Add luke' }).click()
  await expect(dialog.getByText('2 selected')).toBeVisible()
  await shot(michael.page, 'chat/group-new-desktop.png', { keepToasts: true })
  await dialog.getByRole('button', { name: 'Create group' }).click()
  await expect(michael.page.getByText('3 members · phil, luke and you')).toBeVisible()
  const chatId = michael.page.url().split('/chat/')[1] ?? ''

  await say(michael.page, chatId, 'who’s in for Tuesday? 19:30 at the club, 2 boards')
  await say(phil.page, chatId, 'in')
  await say(luke.page, chatId, 'out this week, sorry. next time')
  // A toast under an open dialog can't be closed: close it first
  await closeToasts(michael.page)
  await michael.page.getByRole('button', { name: 'Members' }).click()
  await michael.page.getByRole('button', { name: 'Add friends' }).click()
  await michael.page.getByRole('checkbox', { name: 'Add gerwyn' }).click()
  await shot(michael.page, 'chat/group-members-desktop.png', { keepToasts: true })
  await michael.page.getByRole('button', { name: /to the group/ }).click()
  await michael.page.keyboard.press('Escape')
  await expect(michael.page.getByRole('log', { name: 'Messages' }).getByText('michael added gerwyn to the group')).toBeVisible()
  await say(gerwyn.page, chatId, 'in, but I’m late ~20:00')
  await expect(michael.page.getByRole('log', { name: 'Messages' }).getByText('in, but I’m late ~20:00')).toBeVisible()
  await expect(michael.page.getByText('4 members · phil, luke, gerwyn and you')).toBeVisible()
  await shot(michael.page, 'chat/group-desktop.png')

  const phone = await open(browser, 'michael', VIEW.phone)
  await openHash(phone.page, `/chat/${chatId}`)
  await expect(phone.page.getByRole('textbox', { name: 'Message Tuesday crew' })).toBeVisible()
  await shot(phone.page, 'chat/group-phone.png')

  for (const s of [admin, michael, phil, luke, gerwyn, phone]) await s.ctx.close()
})
