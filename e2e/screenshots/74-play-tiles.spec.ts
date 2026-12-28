import { test, expect } from '@playwright/test'
import { VIEW, open, shot } from './helpers.js'

// The small game tiles on the Play page: the hover highlight is one ring all round, also over the icon cell.
// docs/play-tiles/<state>-<size>.png (PLAY_TILES_SHOTS=before names them before-*, for the old CSS)
const PREFIX = process.env.PLAY_TILES_SHOTS === 'before' ? 'before-' : ''

for (const [view, size] of [
  [VIEW.wide, 'desktop'],
  [VIEW.phone, 'phone'],
] as const) {
  test(`small tile hover ring, ${size}`, async ({ browser }) => {
    const { ctx, page } = await open(browser, 'admin', view)
    await page.goto('/#/play')
    const tile = page.locator('button[data-game="hilo"]').filter({ visible: true }).first()
    await expect(tile).toBeVisible()
    await shot(page, `play-tiles/${PREFIX}default-${size}.png`)
    await tile.hover()
    await page.waitForTimeout(700) // the border transition is 0.45 s
    await shot(page, `play-tiles/${PREFIX}hover-${size}.png`, { keepPointer: true })

    // The ring's pixels: 1px border, then the 1px ring. Above the icon cell they must match the ones above the text.
    const png = await tile.screenshot({ animations: 'disabled' })
    const px = await page.evaluate(async b64 => {
      const img = new Image()
      img.src = `data:image/png;base64,${b64}`
      await img.decode()
      const c = document.createElement('canvas')
      c.width = img.width
      c.height = img.height
      const g = c.getContext('2d')!
      g.drawImage(img, 0, 0)
      const at = (x: number, y: number) => Array.from(g.getImageData(x, y, 1, 1).data.slice(0, 3))
      const s = img.width / (img.width / (window.devicePixelRatio || 1))
      return {
        s,
        w: img.width,
        h: img.height,
        iconTop: at(Math.round(30 * s), Math.round(1 * s)),
        textTop: at(Math.round(img.width / 2), Math.round(1 * s)),
        iconBottom: at(Math.round(30 * s), img.height - 1 - Math.round(1 * s)),
        textBottom: at(Math.round(img.width / 2), img.height - 1 - Math.round(1 * s)),
        left: at(Math.round(1 * s), Math.round(img.height / 2)),
      }
    }, png.toString('base64'))
    expect(px.iconTop).toEqual(px.textTop)
    expect(px.iconBottom).toEqual(px.textBottom)
    expect(px.left).toEqual(px.textTop)
    await ctx.close()
  })
}
