import { test, expect } from '@playwright/test'
import { VIEW, open, shot, hostLobby, leaveLobby, addBot, X01 } from './helpers.js'

// Each bot's own speed: the Add bot picker with its Speed choice, and Edit bot from a bot's ⋯ menu
for (const [view, name] of [
  [VIEW.desktop, 'desktop'],
  [VIEW.phone, 'phone-390'],
] as const) {
  test(`bot speed: the picker and Edit bot, ${name}`, async ({ browser }) => {
    test.setTimeout(120_000)
    const michael = await open(browser, 'michael', view)
    const lobby = await hostLobby(michael.page, "Michael's lobby", X01())
    await addBot(michael.page, lobby, 6, 'slow')
    await addBot(michael.page, lobby, 15, 'fast')
    await michael.page.goto('/#/lobby')

    await michael.page.getByRole('button', { name: 'Add bot' }).click()
    await expect(michael.page.getByText('Speed', { exact: true })).toBeVisible()
    await shot(michael.page, `bots/speed-picker-${name}.png`)
    await michael.page.keyboard.press('Escape')

    await michael.page.getByRole('button', { name: 'More for Bot Level 15' }).click()
    await michael.page.getByRole('menuitem', { name: 'Edit bot' }).click()
    await expect(michael.page.getByRole('dialog', { name: 'Edit Bot Level 15' })).toBeVisible()
    await shot(michael.page, `bots/edit-bot-${name}.png`)
    await michael.page.getByRole('button', { name: 'Cancel' }).click()

    await leaveLobby(michael.page)
    await michael.ctx.close()
  })
}
