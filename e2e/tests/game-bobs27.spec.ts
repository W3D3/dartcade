import { test, expect } from '../fixtures/auth.js'
import { startGame } from '../fixtures/lobby.js'

test("bob's 27: hits add the double, a blank round takes it off, below zero is out", async ({ adminPage: page }) => {
  // Bob's 27 is behind gamemode.bobs27.enabled, admins only: adminPage (made an admin by the auth fixture)
  await startGame(page, { mode: "Bob's 27", guests: ['Guest One'] })
  await expect(page.locator('button[aria-label="Single 1"]')).toBeVisible()

  // The host hits D1 every time it is their turn, the guest throws wide until 27 - 2 - 4 - 6 - 8 = 7
  for (const n of [1, 2, 3, 4]) {
    await page.getByRole('button', { name: 'Double', exact: true }).click()
    await page.click(`button[aria-label="Double ${n}"]`)
    await page.getByRole('button', { name: 'Next player' }).click()
    if (n < 4) await page.getByRole('button', { name: 'Next player' }).click()
  }
  // The guest's blank D3 took 6 off
  await expect(page.getByText('no hit on D3').first()).toBeVisible()
  await expect(page.getByText('−6').first()).toBeVisible()
  await page.getByRole('button', { name: 'Next player' }).click()

  // Round 5: the host is safe with a hit; the guest, on 7, would go out with a miss of D5
  await page.getByRole('button', { name: 'Double', exact: true }).click()
  await page.click('button[aria-label="Double 5"]')
  await page.getByRole('button', { name: 'Next player' }).click()
  await expect(page.getByText('Must hit').first()).toBeVisible()
  await page.getByRole('button', { name: 'Next player' }).click()

  await expect(page.getByText(/Out at D5/).first()).toBeVisible()
  await expect(page.getByText(/· Round 6$/).first()).toBeVisible()
})
