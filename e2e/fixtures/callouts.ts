import type { BrowserContext } from '@playwright/test'

/** Turns the full-screen callouts (backend/frontend/src/lib/callouts.ts) off on this device: each takes the tap
 *  that ends it, so a suite testing something else would have its next click eaten. Their own checks are
 *  lib/__tests__/callouts.dom.test.ts and e2e/screenshots/61-callouts.spec.ts. */
export const quietCallouts = (ctx: BrowserContext) =>
  ctx.addInitScript(() => {
    const key = 'dartcade_game_settings'
    const stored = JSON.parse(localStorage.getItem(key) ?? '{}') as Record<string, unknown>
    localStorage.setItem(key, JSON.stringify({ ...stored, callout180: false, calloutLeg: false, calloutMatch: false }))
  })
