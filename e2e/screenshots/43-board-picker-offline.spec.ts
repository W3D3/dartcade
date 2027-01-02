import { test, expect } from '@playwright/test'
import { VIEW, open, shot, hostLobby, X01 } from './helpers.js'

// The lobby's board menu while your only board is offline (the stack has no bridge, so the Dev Board is):
// the board is greyed and can't be picked, and the menu says how to bring one online.
// BOARD_PICKER_DIR names the docs folder, to shoot the same scene on the code before the change.
const DIR = process.env.BOARD_PICKER_DIR ?? 'board-picker-offline'

for (const [view, name] of [
  [VIEW.desktop, 'desktop'],
  [VIEW.phone, 'phone'],
] as const) {
  test(`board menu with no board online, ${name}`, async ({ browser }) => {
    const { ctx, page } = await open(browser, 'admin', view)
    await hostLobby(page, 'Offline board', X01())
    await page.goto('/#/lobby')
    await page.getByRole('button', { name: /^Board for Admin: / }).click()
    await expect(page.getByRole('menuitemradio', { name: /Dev Board/ })).toBeVisible()
    await shot(page, `${DIR}/menu-${name}.png`)
    await ctx.close()
  })
}
