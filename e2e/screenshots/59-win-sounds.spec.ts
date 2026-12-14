import { test, expect } from '@playwright/test'
import { makeMp3 } from '../../backend/src/caller/mp3Fixture.js'
import { BASE, VIEW, open, shot, hostLobby, addGuest, startLobbyGame, entryMode, dart, endGame, leaveLobby } from './helpers.js'

// Win sounds (docs/superpowers/specs/2026-12-14-win-sounds.md): the card in Settings > Sounds with the
// storage it shares with the caller, an upload and a refused one, the link left in Settings > Caller,
// and the Wins switch in a match's settings drawer. WIN_SHOTS=before takes both sections as they were,
// on the code before the change.
const before = process.env.WIN_SHOTS === 'before'
// 100 frames of 24 ms: a 2.4 s MP3 the server takes
const cheer = Buffer.from(makeMp3({ frames: 100 }))

test('win sounds: settings, upload, a refused file and the match drawer', async ({ browser }) => {
  test.setTimeout(120_000)
  const desk = await open(browser, 'luke', VIEW.wide)
  const phone = await open(browser, 'luke', VIEW.phoneTall)
  if (before) {
    for (const section of ['caller', 'sounds']) {
      await desk.page.goto(`/#/settings/${section}`)
      await phone.page.goto(`/#/settings/${section}`)
      await expect(desk.page.getByRole('heading', { name: section === 'caller' ? 'Caller defaults' : 'Sound effects' })).toBeVisible()
      await shot(desk.page, `win-sounds/before-${section}-desktop.png`)
      await shot(phone.page, `win-sounds/before-${section}-phone-390.png`)
    }
    await phone.ctx.close()
    await desk.ctx.close()
    return
  }
  // A clean start: no sound left from an earlier run
  for (const kind of ['leg', 'match']) await desk.page.request.delete(`/api/me/win-sounds/${kind}`, { headers: { Origin: BASE } })

  await desk.page.goto('/#/settings/sounds')
  const card = desk.page.getByRole('region', { name: 'Win sounds' })
  await expect(card.getByText('Built-in')).toHaveCount(2)

  // An upload the server takes: the row says it's yours and the card's storage counts it as a win sound
  await card.locator('input[type="file"]').nth(1).setInputFiles({ name: 'cheer.mp3', mimeType: 'audio/mpeg', buffer: cheer })
  await expect(card.getByText(/Your sound · /)).toBeVisible()
  await expect(card.getByRole('button', { name: 'Remove your match won sound' })).toBeVisible()
  await expect(card.getByText(/Win sounds <0\.1 MB · Caller voices 0 MB/)).toBeVisible()
  await card.scrollIntoViewIfNeeded()
  await shot(desk.page, 'win-sounds/sounds-desktop.png')

  // A file that isn't an MP3: refused, and the row keeps the built-in sound
  await card
    .locator('input[type="file"]')
    .first()
    .setInputFiles({ name: 'notes.mp3', mimeType: 'audio/mpeg', buffer: Buffer.from('not audio') })
  await expect(card.getByText('Not an MP3 file')).toBeVisible()
  await shot(desk.page, 'win-sounds/refused-desktop.png')

  // Settings > Caller keeps the total and links to the win sounds
  await desk.page.goto('/#/settings/caller')
  await expect(desk.page.getByRole('link', { name: /Win sounds/ })).toBeVisible()
  await shot(desk.page, 'win-sounds/caller-desktop.png')

  await phone.page.goto('/#/settings/sounds')
  await expect(phone.page.getByRole('region', { name: 'Win sounds' }).getByText(/Your sound · /)).toBeVisible()
  await shot(phone.page, 'win-sounds/sounds-phone-390.png')
  await phone.ctx.close()
  await desk.ctx.close()

  // In a match: the Wins switch among the sound effects
  const game = await open(browser, 'luke', VIEW.desktop)
  const lobby = await hostLobby(game.page, 'Win sounds', { gameId: 'x01', config: { startScore: 501, firstTo: 2 } })
  await addGuest(game.page, lobby, 'Sarah')
  await startLobbyGame(game.page, lobby)
  await entryMode(game.page, 'Enter')
  await dart(game.page, 'T20')
  await game.page.getByRole('button', { name: 'Game settings' }).click()
  const drawer = game.page.getByRole('dialog')
  await drawer.getByText('Wins', { exact: true }).scrollIntoViewIfNeeded()
  await shot(game.page, 'win-sounds/drawer-desktop.png', { settle: 1200 })
  await game.page.keyboard.press('Escape')
  await endGame(game.page)
  await leaveLobby(game.page)
  await game.ctx.close()
})
