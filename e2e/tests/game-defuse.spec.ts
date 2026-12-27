import { test, expect } from '../fixtures/auth.js'
import { startGame } from '../fixtures/lobby.js'

test('bomb defusal: cut every grey wire in order and defuse the bomb', async ({ adminPage: page }) => {
  // Bomb Defusal is behind gamemode.defuse.enabled, which the e2e stack turns on (FLAGS_ON)
  await startGame(page, {
    mode: 'Bomb Defusal',
    setup: async p => {
      await p.getByRole('radio', { name: 'Easy' }).click()
    },
  })

  // Easy is five grey wires: any dart that reaches 0 cuts one. Each wire's number is on its card
  for (let wire = 1; wire <= 5; wire++) {
    const card = page.getByRole('region', { name: new RegExp(`^Live wire ${wire} of 5: \\d+`) })
    const label = (await card.getAttribute('aria-label')) ?? ''
    const number = Number(/: (\d+),/.exec(label)?.[1])
    for (const n of number > 20 ? [20, number - 20] : [number]) await page.click(`button[aria-label="Single ${n}"]`)
    await page.getByRole('button', { name: /^(Next|Finish)/ }).click()
  }

  // Its own result screen: every wire cut, the time left
  await expect(page.getByRole('heading', { name: 'Bomb defused' })).toBeVisible()
  await expect(page.getByText('5/5').first()).toBeVisible()
})
