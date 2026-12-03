import { test, expect, type Page } from '@playwright/test'
import { VIEW, mockLabAdmin, open, shot } from './helpers.js'

// The Dungeon Warden's moves in the animation lab (client only, mockLabAdmin): Bone Jab, Stone Skin and
// Summon Skeleton played by the Warden behind a skeleton, each paused as it lands; docs/dungeon-warden/<move>-<size>.png.
const MOVES = [
  ['bone-jab', 'attack.boneJab'],
  ['stone-skin', 'attack.stoneSkin'],
  ['summon', 'attack.summonSkeleton'],
] as const

const SCENES = [
  ['desktop', { ...VIEW.wide, height: 1100 }],
  ['tablet', { ...VIEW.tablet, height: 1100 }],
] as const

// The lab's address state (lib/dungeon/lab/url.ts), read once on load: the Warden (enemy 1) behind a skeleton
const labHash = (entry: string) =>
  `#/admin/dungeon?tab=animations&s=${Buffer.from(
    JSON.stringify({
      entry,
      values: { enemy: 1, heroes: 2 },
      cast: { heroes: ['brawler', 'archer'], enemies: ['skeleton', 'dungeonWarden'] },
    }),
  ).toString('base64url')}`

const step = async (page: Page, n: number) => {
  for (let i = 0; i < n; i++) await page.getByRole('button', { name: 'Step' }).click()
}

for (const [name, view] of SCENES) {
  test(`the Warden's moves, ${name}`, async ({ browser }) => {
    const { ctx, page } = await open(browser, null, view)
    await mockLabAdmin(page)
    await page.goto(`/${labHash(MOVES[0][1])}`)
    const lab = page.getByTestId('animation-lab')
    for (const [file, entry] of MOVES) {
      await lab.locator(`[data-id="${entry}"]`).click()
      await expect(lab.locator(`[data-id="${entry}"]`)).toHaveAttribute('aria-pressed', 'true')
      // picking an entry resets its parameters: the Warden (enemy 1) acts
      const attacker = page.getByRole('region', { name: 'Parameters' }).getByLabel('Attacker')
      await attacker.fill('1')
      await attacker.blur()
      await expect(attacker).toHaveValue('1')
      await page.getByRole('button', { name: 'Replay' }).click()
      await page.getByRole('button', { name: 'Pause' }).click()
      // past the wind-up (320 ms), into the effect as it lands
      await step(page, 26)
      await shot(page, `dungeon-warden/${file}-${name}.png`)
    }
    await ctx.close()
  })
}
