import { test, expect } from '@playwright/test'
import { BASE, VIEW, addGuest, api, hostLobby, leaveLobby, open, shot, startLobbyGame } from './helpers.js'

// The Dungeons & Darts balance overhaul (docs/superpowers/specs/2026-12-06-dungeon-balance-overhaul-design.md):
// the class pick with the classes' rules. OVERHAUL_SHOTS=before names the shots for the code before it;
// OVERHAUL_SHOTS=v2 names them for the class artifacts that replaced the passives
const STAGE = process.env.OVERHAUL_SHOTS ?? 'after'
const DUNGEON = { gameId: 'dungeon', config: { difficulty: 'medium', floors: 9 } }

test('the class pick', async ({ browser }) => {
  for (const [view, name] of [
    [VIEW.wide, 'desktop'],
    [VIEW.phone, 'phone'],
  ] as const) {
    const { ctx, page } = await open(browser, 'admin', view)
    // A run in its class pick has no End button, so the account's games end through the API
    const { sessions } = (await api(page).get('/api/sessions')) as { sessions: { id: string; status: string }[] }
    for (const s of sessions.filter(x => x.status === 'active'))
      await page.request.delete(`/api/sessions/${s.id}`, { headers: { Origin: BASE } })
    await leaveLobby(page)
    const lobby = await hostLobby(page, "Admin's dungeon", DUNGEON)
    await addGuest(page, lobby, 'Lena')
    await startLobbyGame(page, lobby)
    await expect(page.getByTestId('dungeon-party')).toBeVisible()
    // The Healer's number picker shows once the Healer is picked
    await page
      .locator('[data-class="healer"]')
      .getByRole('button', { name: /^Pick for/ })
      .first()
      .click()
    await expect(page.getByRole('group', { name: 'Healing number' })).toBeVisible()
    await shot(page, `dungeon-overhaul/classes-${STAGE}-${name}.png`, { fullPage: true })
    await ctx.close()
  }
})

// The new enemies (Stone Golem, Slime King, Wraith) on the animation lab's stage, frozen in the Slime King's Crush
test('the new enemies', async ({ browser }) => {
  test.skip(STAGE === 'before', 'the enemies are new')
  const state = { entry: 'attack.crush', cast: { heroes: ['guardian', 'mage'], enemies: ['stoneGolem', 'slimeKing', 'wraith'] } }
  const hash = `#/admin/dungeon?tab=animations&s=${Buffer.from(JSON.stringify(state)).toString('base64url')}`
  for (const [view, name] of [
    [VIEW.wide, 'desktop'],
    [VIEW.phone, 'phone'],
  ] as const) {
    const { ctx, page } = await open(browser, 'admin', view)
    await page.goto(`/${hash}`)
    await expect(page.getByTestId('animation-lab')).toBeVisible()
    await shot(page, `dungeon-overhaul/enemies-${name}.png`)
    await ctx.close()
  }
})

// The shop and placing an item, as the animation lab's room screens show them (a run can't be steered into a shop)
test('the shop and placing an item', async ({ browser }) => {
  test.skip(STAGE === 'before', 'both are new')
  for (const room of ['shop', 'place'] as const) {
    const state = { entry: `screen.${room}`, cast: { heroes: ['guardian', 'mage'], enemies: ['slime'] } }
    const hash = `#/admin/dungeon?tab=animations&s=${Buffer.from(JSON.stringify(state)).toString('base64url')}`
    for (const [view, name] of [
      [VIEW.wide, 'desktop'],
      [VIEW.phone, 'phone'],
    ] as const) {
      const { ctx, page } = await open(browser, 'admin', view)
      await page.goto(`/${hash}`)
      // On a loop the screen stays up (a single play clears it after 3 s)
      await page.getByRole('checkbox', { name: 'Loop' }).check()
      await page.getByRole('button', { name: 'Replay' }).click()
      await expect(page.getByTestId(room === 'shop' ? 'dungeon-treasure' : 'dungeon-place')).toBeVisible()
      await page.getByTestId('lab-stage').scrollIntoViewIfNeeded()
      await shot(page, `dungeon-overhaul/${room}-${name}.png`)
      await ctx.close()
    }
  }
})

// The new artifacts in a shop (the lab's shop offers the newest ones), with four heroes
test('the new artifacts', async ({ browser }) => {
  test.skip(STAGE === 'before', 'the artifacts are new')
  const state = { entry: 'screen.shop', cast: { heroes: ['guardian', 'mage', 'archer'], enemies: ['slime'] } }
  const hash = `#/admin/dungeon?tab=animations&s=${Buffer.from(JSON.stringify(state)).toString('base64url')}`
  const { ctx, page } = await open(browser, 'admin', VIEW.phone)
  await page.goto(`/${hash}`)
  await page.getByRole('checkbox', { name: 'Loop' }).check()
  await page.getByRole('button', { name: 'Replay' }).click()
  await expect(page.getByTestId('dungeon-treasure')).toBeVisible()
  await page.getByTestId('lab-stage').scrollIntoViewIfNeeded()
  await shot(page, 'dungeon-overhaul/artifacts-phone.png')
  await ctx.close()
})
