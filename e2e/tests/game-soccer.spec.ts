import { test, expect } from '../fixtures/auth.js'
import { startGame } from '../fixtures/lobby.js'

test('dart soccer: a bull wins the ball, doubles with it are goals, the first to the target wins', async ({ adminPage: page }) => {
  // Dart Soccer is behind gamemode.soccer.enabled, admins only: adminPage (made an admin by the auth fixture)
  await startGame(page, {
    mode: 'Dart Soccer',
    guests: ['Guest One'],
    setup: async p => {
      await p.getByRole('radio', { name: '3', exact: true }).click()
      await p.getByRole('radio', { name: 'Off', exact: true }).click()
    },
  })
  await expect(page.locator('button[aria-label="Single 1"]')).toBeVisible()

  // Nobody has the ball: the host's double is wasted, then the outer bull wins it and D20 scores
  await page.getByRole('button', { name: 'Double', exact: true }).click()
  await page.click('button[aria-label="Double 16"]')
  await page.click('button[aria-label="Outer bull, 25"]')
  await page.getByRole('button', { name: 'Double', exact: true }).click()
  await page.click('button[aria-label="Double 20"]')
  await expect(page.getByText('Ball + goal').first()).toBeVisible()
  await page.getByRole('button', { name: 'Next player' }).click()

  // The guest throws wide; the host keeps the ball and scores twice more to win 3-0
  await page.getByRole('button', { name: 'Next player' }).click()
  await page.getByRole('button', { name: 'Double', exact: true }).click()
  await page.click('button[aria-label="Double 5"]')
  await page.getByRole('button', { name: 'Double', exact: true }).click()
  await page.click('button[aria-label="Double 8"]')
  await page.getByRole('button', { name: 'Finish game' }).click()
  await expect(page.getByText('Full time').first()).toBeVisible()
  await expect(page.getByText('Goals · first to 3')).toBeVisible()
})
