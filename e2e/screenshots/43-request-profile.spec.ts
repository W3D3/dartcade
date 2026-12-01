import { execFileSync } from 'child_process'
import { test, expect } from '@playwright/test'
import { VIEW, api, docPath, open, shot } from './helpers.js'
import { root } from './compose.js'

// A request you sent opens the person's profile like a friend does: hovering the @name previews it,
// a click (a tap on a phone) goes to the profile. REQUEST_SHOTS=before takes the old page, which has no link.

const before = process.env.REQUEST_SHOTS === 'before'

const sql = (query: string) =>
  execFileSync(
    'docker',
    [
      'compose',
      '-f',
      'docker-compose.e2e.yaml',
      '-f',
      'e2e/docker-compose.screenshots.yaml',
      'exec',
      '-T',
      'postgres',
      'psql',
      '-U',
      'dartgames',
      '-d',
      'dartgames',
      '-v',
      'ON_ERROR_STOP=1',
      '-c',
      query,
    ],
    { cwd: root, stdio: 'inherit' },
  )

test('sent friend request opens the profile', async ({ browser }) => {
  test.setTimeout(120_000)
  sql(`DELETE FROM friendships WHERE status = 'pending' AND requester_id = (SELECT id FROM "user" WHERE email = 'admin@dartcade.local')`)
  {
    const { ctx, page } = await open(browser, 'admin', VIEW.desktop)
    await api(page).post('/api/friends/requests', { name: 'Michael' })
    await ctx.close()
  }
  for (const [view, name] of [
    [VIEW.desktop, 'desktop'],
    [VIEW.phone, 'phone'],
  ] as const) {
    const { ctx, page } = await open(browser, 'admin', view)
    await page.goto('/#/friends')
    const link = page.getByRole('link', { name: 'Michael: profile' })
    if (before) {
      await expect(page.getByText('@Michael')).toBeVisible()
      await page.getByText('@Michael').hover()
      await shot(page, `request-profile/sent-${name}-before.png`)
    } else if (name === 'desktop') {
      await link.hover()
      await expect(page.getByRole('dialog', { name: 'Michael, profile' })).toBeVisible()
      // shot() parks the mouse in a corner, which would close the preview
      await page.waitForTimeout(1000)
      await page.screenshot({ path: docPath('request-profile/sent-desktop.png'), animations: 'disabled' })
    } else {
      await expect(link).toBeVisible()
      await shot(page, 'request-profile/sent-phone.png')
      await link.click()
      await expect(page).toHaveURL(/#\/profile\//)
      await shot(page, 'request-profile/sent-phone-profile.png', { settle: 1000 })
    }
    await ctx.close()
  }
  sql(`DELETE FROM friendships WHERE status = 'pending' AND requester_id = (SELECT id FROM "user" WHERE email = 'admin@dartcade.local')`)
})
