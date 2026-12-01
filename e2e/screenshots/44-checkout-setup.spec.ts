import { test, expect } from '@playwright/test'
import { VIEW, dart, entryMode, hostLobby, open, openHash, shot, startLobbyGame, X01 } from './helpers.js'

// The setup dart when no checkout fits the darts left: one dart left on 58 tips S18 (leaves 40),
// on 100 T20 (leaves 40); docs/checkout-setup/<score>-<size>.png
const DIR = 'checkout-setup'

/** 501 to 141 with two max visits, then two darts that leave `left`, and the match as the host sees it. */
async function oneDartLeft(browser: Parameters<Parameters<typeof test>[2]>[0]['browser'], left: number, twoDarts: string[]) {
  const host = await open(browser, 'admin', VIEW.wide)
  const ref = await hostLobby(host.page, 'Setup tips', X01({ firstTo: 1 }))
  const session = await startLobbyGame(host.page, ref)
  await expect(host.page.getByRole('button', { name: 'Enter', exact: true })).toBeVisible()
  await entryMode(host.page, 'Enter')
  for (let v = 0; v < 2; v++) {
    for (const d of ['T20', 'T20', 'T20']) await dart(host.page, d)
    await host.page.getByRole('button', { name: 'Next player' }).click()
  }
  for (const d of twoDarts) {
    if (d === 'Bull') await host.page.getByRole('button', { name: 'Bull, 50' }).click()
    else await dart(host.page, d)
  }
  await expect(host.page.getByText('Setup').first()).toBeVisible({ timeout: 20_000 })
  await shot(host.page, `${DIR}/${left}-desktop.png`, { settle: 900 })

  const phone = await open(browser, 'admin', VIEW.phone)
  await openHash(phone.page, `/session/${session}`)
  await expect(phone.page.getByText('Setup').first()).toBeVisible({ timeout: 20_000 })
  await shot(phone.page, `${DIR}/${left}-phone.png`, { settle: 900 })
  await phone.ctx.close()
  await host.ctx.close()
}

test('one dart left on 58', async ({ browser }) => {
  // 141 - T11 - Bull = 58
  await oneDartLeft(browser, 58, ['T11', 'Bull'])
})

test('one dart left on 100', async ({ browser }) => {
  // 141 - S20 - T7 = 100
  await oneDartLeft(browser, 100, ['S20', 'T7'])
})
