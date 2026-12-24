import { test, expect } from '@playwright/test'
import { VIEW, api, open, shot } from './helpers.js'

// The minigolf editors open under Create for everyone, an admin included (docs/create/editor-*.png). An
// admin's new course is their own; an official one is made from the admin area and opens here with a marker.

const COURSE = { name: 'Garage links', description: '', difficulty: 1, holeIds: [] }

test('minigolf editor header under Create: a player, an admin, an official course', async ({ browser }) => {
  test.setTimeout(240_000)

  for (const [view, size] of [
    [VIEW.desktop, 'desktop'],
    [VIEW.phone, 'phone'],
  ] as const) {
    const luke = await open(browser, 'luke', view)
    const own = await api(luke.page).post('/api/minigolf/courses', COURSE)
    await luke.page.goto(`/#/create/minigolf/courses/${own.id}`)
    await luke.page.reload()
    await expect(luke.page.getByRole('main').getByRole('heading', { name: 'Course editor' })).toBeVisible()
    await shot(luke.page, `create/editor-player-${size}.png`, { settle: 1500 })
    await luke.ctx.close()

    const admin = await open(browser, 'admin', view)
    const mine = await api(admin.page).post('/api/minigolf/courses', COURSE)
    expect(mine.ownerUserId).not.toBeNull()
    await admin.page.goto(`/#/create/minigolf/courses/${mine.id}`)
    await admin.page.reload()
    await expect(admin.page.getByRole('main').getByRole('heading', { name: 'Course editor' })).toBeVisible()
    await shot(admin.page, `create/editor-admin-own-${size}.png`, { settle: 1500 })

    const official = await api(admin.page).post('/api/minigolf/courses?official=true', { ...COURSE, name: 'Official links' })
    await admin.page.goto(`/#/create/minigolf/courses/${official.id}`)
    await admin.page.reload()
    await expect(admin.page.getByText('Official course (admin)')).toBeVisible()
    await shot(admin.page, `create/editor-admin-official-${size}.png`, { settle: 1500 })
    await admin.ctx.close()
  }
})
