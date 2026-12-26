import { test } from '@playwright/test'
import { VIEW, open } from './helpers.js'
import { scene, type Scene } from './skeletons.js'

// The skeletons of the admin pages and the minigolf course list (skeletons.ts), desktop only.

const SCENES: Scene[] = [
  {
    name: 'admin-users',
    hash: '/admin/users',
    urls: ['**/api/admin/users/stats*'],
    probes: page => [{ label: 'Accounts', el: page.getByRole('region', { name: 'Accounts' }) }],
  },
  { name: 'admin-system', hash: '/admin/system', urls: ['**/api/admin/system'], probes: () => [] },
  { name: 'admin-flags', hash: '/admin/flags', urls: ['**/api/admin/flags'], probes: () => [] },
  { name: 'admin-bridges', hash: '/admin/bridges', urls: ['**/api/admin/bridges'], probes: () => [] },
  { name: 'minigolf-browse', hash: '/play/minigolf/courses', urls: ['**/api/minigolf/browse*'], probes: () => [] },
]

test('skeletons: admin pages and minigolf courses (desktop)', async ({ browser }) => {
  test.setTimeout(300_000)
  const { page, ctx } = await open(browser, 'admin', VIEW.wide)
  for (const s of SCENES) await scene(page, 'desktop', s)
  await ctx.close()
})
