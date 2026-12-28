// Bomb Defusal's match screen fills the viewport like the other modes: its frame reaches the bottom of
// the window and the bomb is as big as its column allows. On phones the clock, the live wire, the entry and
// the visit's slots all fit the screen, and the header's title never runs under its buttons. DEFUSE_SHOTS=<dir> also saves an image of each scene.
import { test, expect } from '@playwright/test'
import type { Page } from '@playwright/test'
import { E2E_ORIGIN } from '../fixtures/origin.js'

const ACCOUNT = { email: 'visual@test.local', password: 'VisualPass1!' }
const HEADERS = { Origin: E2E_ORIGIN }
const SIZES = {
  d1440: { width: 1440, height: 900 },
  d1280: { width: 1280, height: 720 },
  l1366: { width: 1366, height: 768 },
  d1920: { width: 1920, height: 1080 },
  tPortrait: { width: 820, height: 1180 },
  tLandscape: { width: 1024, height: 768 },
  p390: { width: 390, height: 844 },
  p360: { width: 360, height: 740 },
  p320: { width: 320, height: 640 },
} as const
type Size = keyof typeof SIZES

const getJson = async (page: Page, url: string) => (await page.request.get(url, { headers: HEADERS })).json()
async function endGames(page: Page) {
  for (let i = 0; i < 20; i++) {
    const { sessions } = (await getJson(page, '/api/sessions')) as { sessions: { id: string; status: string }[] }
    const active = sessions.filter(s => s.status === 'active')
    if (!active.length) return
    for (const s of active) await page.request.delete(`/api/sessions/${s.id}`, { headers: HEADERS })
    await page.waitForTimeout(250)
  }
}

for (const size of Object.keys(SIZES) as Size[]) {
  for (const players of [1, 3]) {
    for (const keypad of [false, true]) {
      test(`defuse-${players}p${keypad ? '-keypad' : ''}__${size}`, async ({ browser }) => {
        const ctx = await browser.newContext({ viewport: SIZES[size], reducedMotion: 'reduce' })
        const page = await ctx.newPage()
        expect((await page.request.post('/api/auth/sign-in/email', { data: ACCOUNT, headers: HEADERS })).ok()).toBeTruthy()
        await endGames(page)
        const { modes } = (await getJson(page, '/api/gamemodes')) as { modes: { id: string; defaultConfig: Record<string, unknown> }[] }
        const config = { ...modes.find(m => m.id === 'defuse')!.defaultConfig }
        const res = await page.request.post('/api/sessions', {
          headers: HEADERS,
          data: { boardId: null, gameId: 'defuse', config, players: ['Anna', 'Ben', 'Cleo'].slice(0, players).map(name => ({ name })) },
        })
        expect(res.ok(), await res.text()).toBeTruthy()
        const { sessionId } = (await res.json()) as { sessionId: string }
        try {
          await page.goto(`/#/session/${sessionId}`)
          await expect(page.getByRole('button', { name: /^End( game)?$/ })).toBeVisible()
          const view = keypad ? 'Enter' : 'Board'
          const toggle = page
            .getByRole('button', { name: view, exact: true })
            .or(page.getByRole('tab', { name: view, exact: true }))
            .first()
          if (await toggle.isVisible()) await toggle.click()
          await page.evaluate(() => document.fonts.ready)
          await page.waitForTimeout(300)
          if (process.env.DEFUSE_SHOTS) await page.screenshot({ path: `${process.env.DEFUSE_SHOTS}/${test.info().title}.png` })

          const m = await page.evaluate(() => {
            const r = (el: Element | null) => {
              const b = el?.getBoundingClientRect()
              return b ? { x: b.x, y: b.y, w: b.width, h: b.height } : null
            }
            const main = document.querySelector('main')!
            const bomb = document.querySelector('svg[aria-label^="Bomb with"]')
            const board = document.querySelector('svg[aria-label^="Dartboard"]')
            const clock = bomb?.querySelector('rect[x="182"]') ?? null
            const card = document.querySelector('section[aria-label^="Live wire"]')
            // The third slot: its words are an sr-only span or the slot's own label
            const slot = [...main.querySelectorAll('[aria-label^="Dart 3:"], .sr-only')].find(e =>
              (e.getAttribute('aria-label') ?? e.textContent ?? '').startsWith('Dart 3:'),
            )
            const title = document.querySelector('header h1')
            const buttons = document.querySelector('header .ml-auto')
            const mb = main.getBoundingClientRect()
            // The lowest point of anything the frame holds, and the widest
            let bottom = 0
            let right = 0
            for (const el of main.querySelectorAll('*')) {
              const b = el.getBoundingClientRect()
              if (b.width === 0 || b.height === 0) continue
              bottom = Math.max(bottom, b.bottom)
              right = Math.max(right, b.right)
            }
            return {
              main: r(main),
              bomb: r(bomb),
              board: r(board),
              clock: r(clock),
              card: r(card),
              slot: r(slot?.classList.contains('sr-only') ? slot.parentElement : (slot ?? null)),
              titleRight: title ? title.getBoundingClientRect().right : 0,
              buttonsLeft: buttons ? buttons.getBoundingClientRect().left : Infinity,
              bottomOver: bottom - mb.bottom,
              rightOver: right - innerWidth,
              vh: innerHeight,
              vw: innerWidth,
            }
          })

          const phone = SIZES[size].width < 500
          // The frame runs from under the header to the bottom of the window, and nothing in it is cut off
          // below it (a phone's frame scrolls instead) or sticks out sideways
          expect(m.main!.y + m.main!.h, 'the frame reaches the bottom of the window').toBeGreaterThanOrEqual(m.vh - 1)
          expect(m.rightOver, 'nothing sticks out sideways').toBeLessThanOrEqual(0)
          if (!phone) expect(m.bottomOver, 'nothing is cut off below the frame').toBeLessThanOrEqual(0)
          expect(m.titleRight, "the header's title ends before its buttons").toBeLessThanOrEqual(m.buttonsLeft)
          if (phone) {
            // Everything a turn needs, without scrolling: the clock under the header, the live wire, then
            // the entry and the slots below it, the slots last
            expect(m.clock!.y, 'the clock is below the header').toBeGreaterThanOrEqual(m.main!.y - 1)
            expect(m.clock!.h, 'the clock is big enough to read').toBeGreaterThanOrEqual(24)
            expect(m.card!.y, 'the live wire is below the bomb').toBeGreaterThan(m.clock!.y)
            expect(m.slot!.y + m.slot!.h, "the visit's slots fit the screen").toBeLessThanOrEqual(m.vh + 1)
          }
          // The bomb takes its column's width or height, never less than 80 % of the smaller
          const bomb = m.bomb!
          expect(bomb.w, 'the bomb is wide').toBeGreaterThanOrEqual(Math.min(280, SIZES[size].width * 0.85))
          // The dartboard has room to aim at on tablets and up
          if (m.board) expect(m.board.w, 'the dartboard is big enough to aim at').toBeGreaterThanOrEqual(170)
        } finally {
          await endGames(page)
          await ctx.close()
        }
      })
    }
  }
}
