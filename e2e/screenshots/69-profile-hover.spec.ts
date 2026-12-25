import { test, expect } from '@playwright/test'
import { VIEW, X01, docPath, hostLobby, open, openHash } from './helpers.js'

// Hovering a name: skeleton, then the card, with nothing empty between. The profile request is delayed
// so each state lasts; every animation frame of the popover is recorded in the page and checked.
// docs/profile-hover/popover-{skeleton,loaded}.png

test('profile hover card: skeleton to card with no empty frame', async ({ browser }) => {
  test.setTimeout(120_000)
  const { page, ctx } = await open(browser, 'admin', VIEW.wide)
  await hostLobby(page, 'Friday Night Darts', X01())
  await openHash(page, '/lobby')
  const name = page.getByRole('link', { name: 'Admin: profile' }).first()
  await expect(name).toBeVisible()

  await page.route('**/api/users/*/profile', async route => {
    await new Promise(r => setTimeout(r, 4000))
    await route.continue()
  })
  // One entry per frame while a popover is up: what it holds and how visible it is.
  await page.evaluate(() => {
    const frames: string[] = []
    ;(window as unknown as { frames: string[] }).frames = frames
    const seen = (el: Element | null) => {
      let o = 1
      for (; el; el = el.parentElement) o *= Number(getComputedStyle(el).opacity)
      return o
    }
    const tick = () => {
      const pop = document.querySelector<HTMLElement>('[data-link-preview-content]')
      if (pop) {
        const sk = pop.querySelector('[data-profile-skeleton]')
        const kind = sk ? 'skeleton' : pop.textContent?.trim() ? 'card' : 'empty'
        frames.push(`${kind}:${seen(sk?.firstElementChild ?? pop.firstElementChild)}`)
      }
      requestAnimationFrame(tick)
    }
    tick()
  })
  await name.hover()
  const skeleton = page.locator('[data-profile-skeleton="card"]')
  await expect(skeleton).toBeVisible()
  await expect(skeleton.locator('> div')).toHaveCSS('opacity', '1', { timeout: 10_000 })
  const before = (await skeleton.boundingBox())!
  await page.screenshot({
    path: docPath('profile-hover/popover-skeleton.png'),
    clip: { x: before.x - 12, y: before.y - 12, width: before.width + 24, height: before.height + 24 },
    animations: 'disabled',
  })
  const card = page.getByRole('dialog', { name: 'Admin, profile' })
  await expect(card).toBeVisible({ timeout: 10_000 })
  await page.waitForTimeout(600)
  const after = (await card.boundingBox())!
  await page.screenshot({
    path: docPath('profile-hover/popover-loaded.png'),
    clip: { x: after.x - 12, y: after.y - 12, width: after.width + 24, height: after.height + 24 },
    animations: 'disabled',
  })

  const frames = await page.evaluate(() => (window as unknown as { frames: string[] }).frames)
  const kinds = frames.map(f => f.split(':')[0])
  expect(kinds, 'frames seen').toContain('skeleton')
  expect(kinds.lastIndexOf('skeleton'), 'the card never goes back to a skeleton').toBeLessThan(kinds.indexOf('card'))
  expect(kinds, `no empty frame: ${frames.join(' ')}`).not.toContain('empty')
  const firstCard = frames[kinds.indexOf('card')]!
  expect(firstCard, 'the card is fully visible on its first frame').toBe('card:1')
  expect(Math.abs(after.height - before.height)).toBeLessThanOrEqual(1)
  expect(Math.abs(after.width - before.width)).toBeLessThanOrEqual(1)
  await ctx.close()
})
