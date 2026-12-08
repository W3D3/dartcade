import { test, expect } from '../fixtures/auth.js'
import { startGame } from '../fixtures/lobby.js'

test('killer: throw for numbers, become a killer, take the last life', async ({ adminPage: page }, testInfo) => {
  // Killer is behind gamemode.killer.enabled, which the e2e stack turns on (FLAGS_ON)
  await startGame(page, {
    mode: 'Killer',
    guests: ['Guest One'],
    setup: async p => {
      await p.getByRole('radio', { name: 'Throw for it' }).click()
    },
  })
  const hostName = `e2eadmin${testInfo.parallelIndex}`

  // The draw: the host keeps 1, the guest's 1 is taken (throws again), then 2
  await expect(page.getByText('How it works')).toBeVisible()
  await page.click('button[aria-label="Single 1"]')
  await page.getByRole('button', { name: 'Next player' }).click()
  await page.click('button[aria-label="Single 1"]')
  await expect(page.getByText('Hit 1 · taken · throw again')).toBeVisible()
  await page.click('button[aria-label="Single 2"]')
  await page.getByRole('button', { name: 'Next player' }).click()
  await page.getByRole('button', { name: 'Start', exact: true }).click()

  // The host becomes a killer on D1 and takes the guest's three lives on D2
  await page.getByRole('button', { name: 'Double', exact: true }).click()
  await page.click('button[aria-label="Double 1"]')
  await page.getByRole('button', { name: 'Double', exact: true }).click()
  await page.click('button[aria-label="Double 2"]')
  await page.getByRole('button', { name: 'Double', exact: true }).click()
  await page.click('button[aria-label="Double 2"]')
  await page.getByRole('button', { name: 'Next player' }).click()
  await page.getByRole('button', { name: 'Next player' }).click()
  await page.getByRole('button', { name: 'Double', exact: true }).click()
  await page.click('button[aria-label="Double 2"]')
  await page.getByRole('button', { name: 'Finish game' }).click()

  // The shared win screen
  await expect(page.getByText('Last one standing').first()).toBeVisible()
  await expect(page.getByRole('region', { name: `${hostName} wins` })).toBeVisible()
  await expect(page.getByRole('button', { name: /Rematch/ })).toBeVisible()
})
