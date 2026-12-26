import { test, expect } from '@playwright/test'
import { VIEW, X01, hostLobby, open, openHash, shot } from './helpers.js'

// The lobby's next game shows the mode's icon, not a text abbreviation (X01 keeps its start score);
// docs/lobby-mode-icons/<scene>-<size>.png.
const SCENES = [
  ['x01', 'x01', X01({ startScore: 501 }), 'X01'],
  ['cricket', 'cricket', { gameId: 'cricket', config: {} }, 'Cricket'],
  ['minigolf', 'minigolf', { gameId: 'minigolf', config: {} }, 'Minigolf'],
  ['p121', 'p121', { gameId: 'p121', config: {} }, '121'],
  ['atc', 'atc', { gameId: 'atc', config: {} }, 'Around the Clock'],
] as const

for (const [size, view] of [
  ['desktop', VIEW.wide],
  ['phone', VIEW.phone],
] as const) {
  test(`lobby mode icons at ${size}`, async ({ browser }) => {
    const { ctx, page } = await open(browser, 'phil', view)
    for (const [scene, , nextGame, name] of SCENES) {
      await hostLobby(page, 'Friday darts', nextGame)
      await openHash(page, '/lobby')
      if (scene === 'x01') await expect(page.getByText('501').first()).toBeVisible()
      else await expect(page.getByRole('img', { name }).first()).toBeVisible()
      await shot(page, `lobby-mode-icons/${scene}-${size}.png`)
    }
    await ctx.close()
  })
}
