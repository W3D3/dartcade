import type { Page } from '@playwright/test'

/** Each Stats mode tab's games, in the tabs' order (shared/statsModes.ts); a scene overrides its own mode's. */
const MODE_GAMES: Record<string, number> = { x01: 12, atc: 6, cricket: 9, hilo: 11, killer: 8, p121: 14, bobs27: 7 }

/** Answers GET /api/stats/modes, the counts on the Stats page's mode tabs. */
export async function mockStatsModes(page: Page, games: Record<string, number> = {}): Promise<void> {
  const modes = Object.entries({ ...MODE_GAMES, ...games }).map(([mode, n]) => ({ mode, games: n }))
  await page.route('**/api/stats/modes*', route => route.fulfill({ json: { range: 'days30', modes } }))
}
