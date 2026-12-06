import { test, expect } from '@playwright/test'
import { VIEW, mockLabAdmin, open, shot } from './helpers.js'

// The Dungeon playground's sound lab (#/admin/dungeon?tab=sounds); docs/dungeon-audio/lab-<size>.png. Client only,
// like the animation lab. A fake AudioContext stands in for the real one (headless Chromium would need autoplay
// flags to really play), so the run also checks that the engine wakes on a click and nothing errors.
const SIZES = [
  ['desktop', { ...VIEW.wide, height: 1400 }],
  ['phone', VIEW.phone],
] as const

for (const [name, view] of SIZES) {
  test(`the sound lab, ${name}`, async ({ browser }) => {
    const { ctx, page } = await open(browser, null, view)
    const problems: string[] = []
    page.on('pageerror', e => problems.push(e.message))
    page.on('console', m => m.type() === 'error' && problems.push(m.text()))
    await page.addInitScript(() => {
      const param = () => ({
        value: 1,
        setValueAtTime() {},
        setTargetAtTime() {},
        linearRampToValueAtTime() {},
        cancelScheduledValues() {},
      })
      const node = () => ({ gain: param(), playbackRate: param(), connect() {}, disconnect() {}, start() {}, stop() {} })
      ;(window as unknown as { AudioContext: unknown }).AudioContext = class {
        state = 'suspended'
        currentTime = 0
        destination = node()
        createGain = node
        createBufferSource = node
        decodeAudioData = () => Promise.resolve({})
        resume() {
          this.state = 'running'
          return Promise.resolve()
        }
        suspend() {
          this.state = 'suspended'
          return Promise.resolve()
        }
        close() {
          return Promise.resolve()
        }
      }
    })
    await mockLabAdmin(page)
    await page.goto('/#/admin/dungeon?tab=sounds')
    const lab = page.getByTestId('sound-lab')
    await expect(lab).toBeVisible()
    await expect(page).toHaveURL(/tab=sounds/)
    await expect(lab.getByTestId('sound-entry').first()).toBeVisible()
    await expect(lab).not.toContainText('Missing file')

    await lab.getByRole('button', { name: 'Play Battle', exact: true }).click()
    await lab.getByRole('button', { name: 'Play Dart: treble' }).click()
    await lab.getByRole('button', { name: "The enemies' turn" }).click()
    await shot(page, `dungeon-audio/lab-${name}.png`)
    expect(problems).toEqual([])
    await ctx.close()
  })
}
