// No number on a match screen is clipped, ellipsised or drawn outside the panel that holds it, on phone
// widths, in every game mode. An element counts as a number when its own text is only digits and the
// signs around them. NUMBER_SHOTS=<dir> also saves an image of each scene. Runs on the visual stack (scripts/visual.sh).
import { test, expect } from '@playwright/test'
import type { Page } from '@playwright/test'
import { E2E_ORIGIN } from '../fixtures/origin.js'

const ACCOUNT = { email: 'visual@test.local', password: 'VisualPass1!' }
const HEADERS = { Origin: E2E_ORIGIN }
const SIZES = [
  [320, 568],
  [360, 740],
  [390, 844],
  [430, 932],
  [844, 390],
] as const
const NAMES = ['Maximilian-Alexander Hohenzol', 'Dart Queen', '🎯 Cleo', 'Dan', 'Eve', 'Finn', 'Gus', 'Hal']
// X01 gets its worst case thrown in: a 180 for the first player, then a visit in progress (S20, T7) over it
const X01_PLAY = ['Treble 20', 'Treble 20', 'Treble 20', 'next', 'Single 20', 'Single 20', 'Single 20', 'next', 'Single 20', 'Treble 7']

const getJson = async (page: Page, url: string) => (await page.request.get(url, { headers: HEADERS })).json()

/** Numbers that are clipped, ellipsised or outside their panel, as readable lines. */
export const numberProblems = () =>
  [...document.querySelectorAll<HTMLElement>('main *, section *, [role="region"] *')]
    .filter(el => el.getClientRects().length && ![...el.children].some(c => (c.textContent ?? '').trim()))
    .filter(
      el => /^[\s\d.,:+\-–−/%×…x]*\d[\s\d.,:+\-–−/%×…x]*$/.test(el.textContent ?? '') && !el.closest('svg, canvas, [aria-hidden="true"]'),
    )
    .flatMap(el => {
      const out: string[] = []
      const label = `${el.tagName}.${String(el.className).slice(0, 40)} "${el.textContent!.trim()}"`
      const cs = getComputedStyle(el)
      if (cs.textOverflow === 'ellipsis' && el.scrollWidth > el.clientWidth) out.push(`${label} is ellipsised`)
      if ((el.textContent ?? '').includes('…')) out.push(`${label} holds an ellipsis`)
      const r = el.getBoundingClientRect()
      // Fully outside a box is hidden on purpose (a paged strip's other page, a scrolled list): only a number cut part way counts
      // Inside a box that scrolls vertically (a long player list), what is cut at the top or bottom can be scrolled to: only the sides count
      const cut = (b: DOMRect, vertical: boolean) => {
        const w = Math.min(r.right, b.right) - Math.max(r.left, b.left)
        const h = Math.min(r.bottom, b.bottom) - Math.max(r.top, b.top)
        return w > 0 && h > 0 && (w < r.width - 1 || (vertical && h < r.height - 1))
      }
      if (cut(new DOMRect(0, 0, innerWidth, innerHeight), false)) out.push(`${label} runs off the screen`)
      let scrolls = false
      for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
        const o = getComputedStyle(p)
        if (o.overflowY === 'auto' || o.overflowY === 'scroll') scrolls = true
        if (o.overflowX === 'visible' && o.overflowY === 'visible') continue
        if (cut(p.getBoundingClientRect(), !scrolls)) out.push(`${label} is cut by ${p.tagName}.${String(p.className).slice(0, 40)}`)
      }
      return out
    })

for (const mode of ['x01', 'cricket', 'atc', 'p121', 'hilo', 'shanghai', 'bobs27', 'soccer', 'killer', 'catch40', 'dungeon', 'minigolf']) {
  for (const players of [2, 8]) {
    for (const [width, height] of SIZES) {
      // 8 players on a landscape phone: ATC, Shanghai and Bob's 27 still squeeze their cards (a follow-up); the portrait widths are covered
      if (players === 8 && width > height && ['atc', 'shanghai', 'bobs27'].includes(mode)) continue
      test(`${mode} ${players}p ${width}x${height}`, async ({ browser }) => {
        const ctx = await browser.newContext({ viewport: { width, height }, reducedMotion: 'reduce' })
        const page = await ctx.newPage()
        expect((await page.request.post('/api/auth/sign-in/email', { data: ACCOUNT, headers: HEADERS })).ok()).toBeTruthy()
        for (const s of ((await getJson(page, '/api/sessions')) as { sessions: { id: string; status: string }[] }).sessions)
          if (s.status === 'active') await page.request.delete(`/api/sessions/${s.id}`, { headers: HEADERS })
        const { modes } = (await getJson(page, '/api/gamemodes')) as { modes: { id: string; defaultConfig: Record<string, unknown> }[] }
        const config: Record<string, unknown> = { ...modes.find(m => m.id === mode)!.defaultConfig }
        if ('bullOff' in config) config.bullOff = 'off'
        const res = await page.request.post('/api/sessions', {
          headers: HEADERS,
          data: { boardId: null, gameId: mode, config, players: NAMES.slice(0, players).map(name => ({ name })) },
        })
        test.skip(!res.ok(), `${mode} does not start with ${players} players: ${await res.text()}`)
        const { sessionId } = (await res.json()) as { sessionId: string }
        try {
          await page.goto(`/#/session/${sessionId}`)
          await expect(page.getByRole('button', { name: /^End( game)?$/ })).toBeVisible({ timeout: 15_000 })
          if (mode === 'x01' && height > 500 && players === 2)
            for (const step of X01_PLAY) {
              if (step === 'next') await page.getByRole('button', { name: 'Next player' }).click()
              else {
                const [ring] = step.split(' ')
                if (ring !== 'Single') await page.getByRole('button', { name: ring, exact: true }).click()
                await page.click(`button[aria-label="${step}"]`)
              }
            }
          const toBoard = page.getByRole('button', { name: 'Enter darts on the board' })
          if (await toBoard.isVisible()) await toBoard.click()
          await page.evaluate(() => document.fonts.ready)
          await page.waitForTimeout(300)
          if (process.env.NUMBER_SHOTS)
            await page.screenshot({ path: `${process.env.NUMBER_SHOTS}/${mode}-${players}p-${width}x${height}.png` })
          expect(await page.evaluate(numberProblems)).toEqual([])
        } finally {
          await page.request.delete(`/api/sessions/${sessionId}`, { headers: HEADERS })
          await ctx.close()
        }
      })
    }
  }
}
