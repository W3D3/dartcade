import { test, expect, type Page } from '@playwright/test'
import { BASE, VIEW, api, open, openHash, shot, type View } from './helpers.js'

// Tournament teams with 30-character names and custom colours: the New team form with the colour
// picker open, then an in-person pairs cup whose teams use the longest names and custom colours (one
// too dark for the panels, drawn lighter) on the organizer page, the live bracket and the match screen.
// Real data on the shots stack.
const LONG = 'The Treble Twenty Triple Crown'
const TEAMS = [
  { name: LONG, tag: 'TTC', color: '#e8513a', players: ['Anna Berger', 'Jonas'] },
  { name: 'Double Top Dart Throwing Kings', tag: 'DTK', color: '#2b1f5c', players: ['Mia K.', 'Paul'] },
  { name: 'Oche Owls', tag: 'OWL', color: '#4fd1c5', players: ['Sven', 'Lea'] },
  { name: 'Bar Flies', tag: 'BF', color: '#9b7bff', players: ['Tom', 'Nico'] },
]

async function pairsCup(admin: Page): Promise<string> {
  const mine = (await api(admin).get('/api/tournaments/mine')) as { organizing: { tournament: { id: string; status: string } }[] }
  for (const { tournament: t } of mine.organizing) {
    if (t.status === 'draft') await admin.request.delete(`/api/tournaments/${t.id}`, { headers: { Origin: BASE } })
    else if (t.status === 'open' || t.status === 'running') await api(admin).post(`/api/tournaments/${t.id}/cancel`)
  }
  const t = (await api(admin).post('/api/tournaments', {
    name: 'Winter Pairs Night',
    description: '',
    play: 'in_person',
    preselected: true,
    visibility: 'public',
    gameId: 'x01',
    gameConfig: { startScore: 501, outMode: 'double' },
    format: 'single_elimination',
    teamSize: 2,
    maxEntries: 8,
    startsAt: null,
    settings: {
      seeding: 'manual',
      firstTo: 3,
      longerFinal: null,
      groups: null,
      registrationClosesMinutes: null,
      checkInMinutes: null,
      plannedFor: '2026-12-28T18:00:00.000Z',
      manualScoring: true,
      noShowMinutes: null,
      avgLimit: null,
      guests: null,
    },
  })) as { id: string }
  await api(admin).post(`/api/tournaments/${t.id}/publish`)
  await api(admin).put(`/api/tournaments/${t.id}/participants`, {
    entries: TEAMS.map(({ players, ...team }) => ({ ...team, players: players.map(name => ({ name })) })),
  })
  return t.id
}

async function formScene(view: View, name: string, browser: Parameters<typeof open>[0]): Promise<void> {
  const { page } = await open(browser, 'admin', view)
  const admin = await api(page).get('/api/me')
  await api(page).put('/api/admin/flags/tournaments.enabled', { mode: 'users', userIds: [(admin as { id: string }).id] })
  await openHash(page, '/tournaments/teams')
  await page.getByRole('button', { name: 'New team' }).locator('visible=true').first().click()
  const form = page.getByRole('dialog').filter({ hasText: 'Colour' })
  await form.getByRole('textbox').first().fill(LONG)
  await form.getByRole('button', { name: /^Custom colour/ }).click()
  const picker = page.getByRole('dialog', { name: 'Custom colour' })
  await picker.getByRole('textbox').fill('#e8513a')
  await expect(picker.getByRole('textbox')).toHaveAttribute('aria-invalid', 'false')
  await shot(page, `tournament-teams/form-picker-${name}.png`)
  if (name === 'desktop') {
    await picker.getByRole('textbox').fill('#2b1f5c')
    await expect(picker.getByRole('status')).toContainText('Hard to read')
    await shot(page, 'tournament-teams/form-contrast-desktop.png')
  }
}

for (const [name, view] of [
  ['desktop', VIEW.wide],
  ['phone', VIEW.phone],
] as const) {
  test(`tournament teams: the colour picker (${name})`, async ({ browser }) => {
    await formScene(view, name, browser)
  })
}

test('tournament teams: long names and custom colours on the organizer page, the bracket and the match', async ({ browser }) => {
  const wide = await open(browser, 'admin', VIEW.wide)
  const id = await pairsCup(wide.page)

  await openHash(wide.page, `/tournaments/${id}/manage`)
  await expect(wide.page.getByText(LONG).first()).toBeVisible()
  await shot(wide.page, 'tournament-teams/manage-desktop.png')

  await api(wide.page).post(`/api/tournaments/${id}/start`)
  const phone = await open(browser, 'admin', VIEW.phone)
  for (const [s, name] of [
    [wide, 'desktop'],
    [phone, 'phone'],
  ] as const) {
    await openHash(s.page, `/tournaments/${id}`)
    await expect(s.page.getByText(LONG).first()).toBeVisible()
    await shot(s.page, `tournament-teams/live-${name}.png`)
  }

  // The semi-final against Oche Owls, the 30-character Double Top Dart Throwing Kings at the oche
  const { sessionId } = (await api(wide.page).post(`/api/tournaments/${id}/matches/R1M1/start`, { boardId: null, first: 'b' })) as {
    sessionId: string
  }
  for (const [s, name] of [
    [wide, 'desktop'],
    [phone, 'phone'],
  ] as const) {
    await openHash(s.page, `/session/${sessionId}`)
    await expect(s.page.getByText(TEAMS[1].name).first()).toBeVisible()
    await s.page.waitForTimeout(800)
    await shot(s.page, `tournament-teams/match-${name}.png`)
  }
})
