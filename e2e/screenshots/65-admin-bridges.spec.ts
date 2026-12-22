import { test, expect } from '@playwright/test'
import { VIEW, open, shot } from './helpers.js'

// The admin Bridges page; docs/admin-bridges/<scene>-<size>.png. The stack has no bridge connected, so the
// page's answer is made up here: a fleet of mixed versions, machines and detection.
const NOW = Date.UTC(2026, 11, 22, 12, 0, 0)
const ago = (h: number) => new Date(NOW - h * 3_600_000).toISOString()
const paths = {
  ws: { frames: 18_240, darts: 412, refused: 0, beds_upper: 412, beds_camel: 0 },
  poll: { frames: 30, darts: 0, refused: 0, beds_upper: 0, beds_camel: 0 },
}

type Fake = [
  name: string,
  owner: string,
  version: string | null,
  os: string | null,
  arch: string | null,
  source: string | null,
  seenH: number | null,
]
const FLEET: Fake[] = [
  ['Garage board', 'Lena', '0.21.0', 'linux', 'arm64', 'board-manager', 0],
  ['Pub corner', 'Marco', '0.21.0', 'linux', 'amd64', 'board-manager', 0],
  ['Living room', 'Priya', '0.22.0', 'linux', 'arm64', 'cameras', 0],
  ['Club board 1', 'Tom', '0.21.0', 'windows', 'amd64', 'board-manager', 0],
  ['Club board 2', 'Tom', '0.20.1', 'windows', 'amd64', 'board-manager', 0],
  ['Basement', 'Sofia', '0.21.0', 'darwin', 'arm64', 'board-manager', 3],
  ['Office', 'Jonas', '0.20.1', 'linux', 'arm64', 'board-manager', 30],
  ['Den', 'Ana', '0.19.2', 'linux', 'arm64', 'board-manager', 70],
  ['Cellar', 'Max', '0.21.0', 'linux', 'arm64', 'cameras', 0],
  ['Shed', 'Eva', '0.18.0', 'windows', 'amd64', 'board-manager', 400],
  ['Workshop', 'Paul', '0.21.0', 'linux', 'arm64', 'board-manager', 12],
  ['Old Pi', 'Nina', null, null, null, null, 1500],
  ['New board', 'Lukas', null, null, null, null, null],
]

const bridges = FLEET.map(([name, owner, version, os, arch, source, seenH], i) => {
  const skewS = name === 'Club board 2' ? 252 : 0.4
  const outdated = version !== null && version < '0.21.0' && !version.startsWith('0.22')
  return {
    id: `b${i}`,
    name,
    owner: { id: `u${i}`, name: owner },
    createdAt: ago(24 * (200 - i * 10)),
    online: seenH === 0,
    seenAt: seenH === null ? null : ago(seenH),
    version,
    update: outdated ? '0.21.0' : null,
    os,
    arch,
    runMode: os ? 'service' : null,
    container: os ? false : null,
    source,
    bmVersion: source === 'board-manager' ? (i % 3 ? '0.27.4' : '0.27.5') : null,
    bmFlavour: source === 'board-manager' ? 'headless' : null,
    channel: name === 'Living room' ? 'early' : 'stable',
    level: version ? (version < '0.20.0' ? 2 : 4) : null,
    clockSkewS: os ? skewS : null,
    camera: name === 'Cellar' ? 'moved' : source === 'cameras' && seenH === 0 ? 'ok' : null,
    updatable: seenH === 0,
    updateStatus: null,
    diagnostics: os
      ? {
          bridge_version: version,
          os,
          arch,
          run_mode: 'service',
          container: false,
          uptime_s: 86_400,
          sent_at: new Date(Date.parse(ago(seenH ?? 0)) + skewS * 1000).toISOString(),
          bm_version: source === 'board-manager' ? '0.27.4' : '',
          bm_flavour: source === 'board-manager' ? 'headless' : 'unknown',
          bm_flavour_from: source === 'board-manager' ? 'process' : 'none',
          cameras: { count: 3, width: 1280, height: 720, fps: 30 },
          paths,
        }
      : null,
    diagnosticsAt: os ? ago(seenH ?? 0) : null,
  }
})

const count = (key: (b: (typeof bridges)[number]) => string | null) => {
  const m = new Map<string, number>()
  for (const b of bridges) {
    const k = key(b)
    if (k !== null) m.set(k, (m.get(k) ?? 0) + 1)
  }
  return [...m].map(([k, n]) => ({ key: k, count: n })).sort((a, b) => b.count - a.count)
}

const answer = {
  latest: '0.21.0',
  totals: { total: 13, online: 6, stale: 3, onLatest: 7, early: 1, cameras: 2 },
  versions: [
    { key: '0.22.0', count: 1, state: 'ahead' },
    { key: '0.21.0', count: 6, state: 'latest' },
    { key: '0.20.1', count: 2, state: 'outdated' },
    { key: '0.19.2', count: 1, state: 'outdated' },
    { key: '0.18.0', count: 1, state: 'outdated' },
    { key: 'unknown', count: 2, state: 'unknown' },
  ],
  os: count(b => (b.os ? `${b.os}/${b.arch}` : 'unknown')),
  sources: count(b => b.source ?? 'unknown'),
  bmVersions: count(b => b.bmVersion),
  levels: [
    { key: '2', count: 2 },
    { key: '4', count: 9 },
    { key: 'unknown', count: 2 },
  ],
  channels: [
    { key: 'stable', count: 12 },
    { key: 'early', count: 1 },
  ],
  lastSeen: [
    { key: 'online', count: 6 },
    { key: 'day', count: 2 },
    { key: 'week', count: 2 },
    { key: 'month', count: 1 },
    { key: 'older', count: 1 },
    { key: 'never', count: 1 },
  ],
  onlineHourly: Array.from({ length: 7 * 24 }, (_, h) => ({
    at: ago(7 * 24 - h),
    bridges: Math.round(3 + 3 * Math.max(0, Math.sin(((h % 24) - 14) / 3.5))),
  })),
  bridges,
}

for (const [name, view] of [
  // tall, so the page's own scroll area shows the charts and the table in one image
  ['desktop', { ...VIEW.wide, height: 2000 }],
  ['phone', { ...VIEW.phone, height: 3700 }],
] as const) {
  test(`the bridges page, ${name}`, async ({ browser }) => {
    const { ctx, page } = await open(browser, 'admin', view)
    await page.route('**/api/admin/bridges', r => r.fulfill({ json: answer }))
    await page.goto('/#/admin/bridges')
    await expect(page.getByText('All bridges')).toBeVisible()
    await shot(page, `admin-bridges/bridges-${name}.png`)
    // a version's bar filters the table, and a row opens the bridge in full (on a screen-sized window: the sheet sits at its foot)
    const { width, height } = name === 'desktop' ? VIEW.wide : VIEW.phone
    await page.setViewportSize({ width, height })
    await page.getByRole('button', { name: '0.20.1: 2' }).click()
    await expect(page.getByTestId('bridge-count')).toHaveText('2 of 13')
    await page.getByLabel('Open the bridge of Club board 2').filter({ visible: true }).click()
    await expect(page.getByTestId('bridge-drawer')).toBeVisible()
    await shot(page, `admin-bridges/drawer-${name}.png`)
    await ctx.close()
  })
}
