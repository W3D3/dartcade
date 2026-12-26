// Renders scripts/og-image.html to the social cover, backend/frontend/public/og-image.png (1200x630).
// Run from e2e/ so playwright resolves: node ../scripts/og-image.mjs
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'

const { chromium } = createRequire(process.cwd() + '/')('playwright')
const here = p => fileURLToPath(new URL(p, import.meta.url))
const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: 1200, height: 630 } })
await page.goto('file://' + here('og-image.html'))
await page.evaluate(() => document.fonts.ready)
await page.screenshot({ path: here('../backend/frontend/public/og-image.png') })
await browser.close()
