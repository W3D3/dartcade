import { test, expect } from '@playwright/test'
import type { Browser, Page } from '@playwright/test'
import { VIEW, closeToasts, open, shot, type View } from './helpers.js'

// A camera board's Calibration tab and Calibrate page (Boards-Calibration, Boards-Calibrate,
// Boards-Calibrate-Fitted boards). The stack has no camera bridge, so the board, its camera health and the
// calibration routes are answered here: three cameras, camera 3 moved since it was calibrated.
const W = 1280
const H = 720
// Board radii in mm: bull, outer bull, treble in/out, double in/out
const RINGS = [6.35, 15.9, 99, 107, 162, 170]
type Pt = { x: number; y: number }

// How each camera sees the board: a centre, a scale and a squash (the camera looks at it from the side)
const VIEWS = [
  { cx: 600, cy: 370, s: 1.75, squash: 0.78, skew: -0.1 },
  { cx: 650, cy: 360, s: 1.8, squash: 0.74, skew: 0 },
  { cx: 690, cy: 365, s: 1.75, squash: 0.78, skew: 0.1 },
]
const toFrame = (v: (typeof VIEWS)[number], r: number, a: number, shift = 0): Pt => {
  const x = r * Math.sin(a) * v.s
  const y = -r * Math.cos(a) * v.s * v.squash
  return { x: v.cx + x + y * v.skew + shift, y: v.cy + y }
}
const ring = (v: (typeof VIEWS)[number], r: number, shift = 0): Pt[] =>
  Array.from({ length: 73 }, (_, i) => toFrame(v, r, (i / 72) * 2 * Math.PI, shift))

function wires(cam: number, shift = 0): Pt[][] {
  const v = VIEWS[cam]
  const radial = Array.from({ length: 20 }, (_, i) => {
    const a = ((i + 0.5) / 20) * 2 * Math.PI
    return [toFrame(v, RINGS[1], a, shift), toFrame(v, RINGS[5], a, shift)]
  })
  return [...RINGS.map(r => ring(v, r, shift)), ...radial]
}

// The camera's picture: the board's beds as filled shapes in the same projection as the wires
function frameSvg(cam: number): string {
  const v = VIEWS[cam]
  const poly = (pts: Pt[], fill: string) => `<polygon fill="${fill}" points="${pts.map(p => `${p.x},${p.y}`).join(' ')}"/>`
  const wedge = (r0: number, r1: number, i: number, fill: string) => {
    const a0 = (i / 20) * 2 * Math.PI - Math.PI / 20
    const a1 = a0 + Math.PI / 10
    const arc = (r: number, from: number, to: number) => Array.from({ length: 7 }, (_, k) => toFrame(v, r, from + ((to - from) * k) / 6))
    return poly([...arc(r1, a0, a1), ...arc(r0, a1, a0)], fill)
  }
  const beds = Array.from({ length: 20 }, (_, i) => {
    const dark = i % 2 === 0
    return [
      wedge(RINGS[1], RINGS[2], i, dark ? '#1a1a17' : '#e9dfc4'),
      wedge(RINGS[2], RINGS[3], i, dark ? '#d23b36' : '#1e7a4f'),
      wedge(RINGS[3], RINGS[4], i, dark ? '#1a1a17' : '#e9dfc4'),
      wedge(RINGS[4], RINGS[5], i, dark ? '#d23b36' : '#1e7a4f'),
    ].join('')
  }).join('')
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">
    <defs><radialGradient id="g" cx="50%" cy="45%" r="70%"><stop offset="0" stop-color="#3a3b35"/><stop offset="1" stop-color="#121310"/></radialGradient></defs>
    <rect width="${W}" height="${H}" fill="url(#g)"/>${poly(ring(v, 225), '#0a0b09')}${beds}
    ${poly(ring(v, RINGS[1]), '#1e7a4f')}${poly(ring(v, RINGS[0]), '#d23b36')}</svg>`
}

const camera = (cam: number, shift = 0) => ({
  input: `/dev/video${cam * 2}`,
  width: W,
  height: H,
  calibrated: true,
  errorPx: 1.4,
  errorMm: 0.6,
  edges: 412,
  wires: wires(cam, shift),
})
const vision = (shifts: number[]) => ({ calibrating: false, rings: null, cameras: shifts.map((shift, cam) => camera(cam, shift)) })
const health = (verdict: string, index: number) => ({
  index,
  input: `/dev/video${index * 2}`,
  verdict,
  frameAgeMs: 30,
  delayMs: 80,
  darts: 20,
  unseen: 0,
  fitMm: 0.6,
  drift: { checkedAt: '2026-12-11T20:00:00Z', mm: verdict === 'moved' ? 3.2 : 0.4, error: null },
  stopped: false,
  error: null,
})

async function cameraBoard(page: Page) {
  await page.route('**/api/boards', async route => {
    const res = await route.fetch()
    const body = (await res.json()) as { boards: Record<string, unknown>[] }
    body.boards = body.boards.map((b, i) =>
      i === 0
        ? {
            ...b,
            name: 'Living room',
            online: true,
            bmReachable: null,
            bridgeVersion: 'v0.21.0',
            detectionSource: 'cameras',
            canSwitchSource: true,
            games: 214,
            cameraHealth: {
              receivedAt: '2026-12-11T21:14:00Z',
              fps: 29.4,
              calibratedAt: '2026-12-03T18:20:00Z',
              detectorFailures: 0,
              detectorError: null,
              detectorErrorAt: null,
              cameras: ['ok', 'ok', 'moved'].map(health),
            },
          }
        : b,
    )
    await route.fulfill({ response: res, json: body })
  })
  await page.route('**/api/boards/*/events', route => route.fulfill({ json: { events: [] } }))
  // Camera 3 moved: its stored fit sits 24 px beside the board it now sees
  await page.route('**/api/boards/*/vision', route => route.fulfill({ json: vision([0, 0, 24]) }))
  await page.route(/\/api\/boards\/[^/]+\/(vision\/cameras|camera)\/(\d)\/(frame|live)/, route => {
    const cam = Number(/\/(\d)\/(frame|live)/.exec(route.request().url())?.[1] ?? 0)
    return route.fulfill({ contentType: 'image/svg+xml', body: frameSvg(Math.min(cam, 2)) })
  })
  await page.route('**/api/boards/*/vision/cameras/*/calibrate', route => route.fulfill({ json: vision([0, 0, 0]) }))
  await page.route('**/api/boards/*/vision/done', route => route.fulfill({ status: 204 }))
}

async function openCalibration(view: View, browser: Browser) {
  const session = await open(browser, 'admin', view)
  await cameraBoard(session.page)
  await session.page.goto('/#/settings/boards')
  await session.page.getByRole('tab', { name: /Calibration/ }).click()
  await expect(session.page.getByText('Camera 3 looks off.')).toBeVisible()
  await closeToasts(session.page)
  return session
}

test('a camera board: the overview with its tabs', async ({ browser }) => {
  const { ctx, page } = await open(browser, 'admin', VIEW.wide)
  await cameraBoard(page)
  await page.goto('/#/settings/boards')
  await expect(page.getByRole('tab', { name: /Calibration/ })).toBeVisible()
  await shot(page, 'board-settings/vision-overview-desktop.png')
  await ctx.close()
})

test('the Calibration tab: lines per camera, camera 3 moved', async ({ browser }) => {
  const { ctx, page } = await openCalibration(VIEW.wide, browser)
  await shot(page, 'board-settings/calibration-desktop.png')
  await ctx.close()
})

test('the Calibration tab on a phone', async ({ browser }) => {
  const { ctx, page } = await openCalibration(VIEW.phoneTall, browser)
  await shot(page, 'board-settings/calibration-phone.png')
  await ctx.close()
})

test('Calibrate: click the single 20, then the fitted lines', async ({ browser }) => {
  const { ctx, page } = await openCalibration(VIEW.wide, browser)
  await page.getByRole('button', { name: 'Recalibrate', exact: true }).nth(2).click()
  await expect(page.getByText('Camera 3 of 3')).toBeVisible()
  await shot(page, 'board-settings/calibrate-desktop.png')
  await page.mouse.click(...(await twentyOn(page, 2)))
  await expect(page.getByText('Good fit · 0.6 mm.')).toBeVisible()
  await shot(page, 'board-settings/calibrate-fitted-desktop.png')
  await ctx.close()
})

// Where the single 20 of camera `cam` is on the page, in its picture as shown
async function twentyOn(page: Page, cam: number): Promise<[number, number]> {
  const box = await page.getByRole('button', { name: `Click the single 20 in camera ${cam + 1}` }).boundingBox()
  if (!box) throw new Error('no picture to click')
  const scale = Math.min(box.width / W, box.height / H)
  const twenty = toFrame(VIEWS[cam], 130, 0)
  return [box.x + (box.width - W * scale) / 2 + twenty.x * scale, box.y + (box.height - H * scale) / 2 + twenty.y * scale]
}

// The step's main button is on screen without scrolling
async function fitsViewport(page: Page, name: RegExp) {
  const box = await page.getByRole('button', { name }).boundingBox()
  const vp = page.viewportSize()
  if (!box || !vp) throw new Error('no button')
  expect(box.y + box.height).toBeLessThanOrEqual(vp.height)
}

for (const [name, view] of [
  ['desktop', { ...VIEW.wide, width: 1280, height: 800 }],
  ['phone', VIEW.phone],
] as const) {
  test(`Calibrate all cameras on ${name}: one tap each, a refusal, then the check`, async ({ browser }) => {
    const { ctx, page } = await openCalibration(view, browser)
    // Camera 2 can't find the board on the first try
    let refused = false
    await page.route('**/api/boards/*/vision/cameras/1/calibrate', route => {
      if (refused) return route.fulfill({ json: vision([0, 0, 0]) })
      refused = true
      return route.fulfill({ status: 422, json: { error: 'Could not find the board around that point' } })
    })
    await page.getByRole('button', { name: 'Calibrate all cameras' }).click()
    await expect(page.getByText('Camera 1 of 3')).toBeVisible()
    await fitsViewport(page, /Next camera/)
    await shot(page, `calibration-flow/camera-${name}.png`)

    // Held down: the loupe shows the spot
    const [x, y] = await twentyOn(page, 0)
    await page.mouse.move(x, y)
    await page.mouse.down()
    await expect(page.getByTestId('loupe')).toBeVisible()
    await shot(page, `calibration-flow/loupe-${name}.png`, { keepPointer: true })
    await page.mouse.up()
    await expect(page.getByText('Good fit · 0.6 mm.')).toBeVisible()

    // A good fit moves on by itself
    await expect(page.getByText('Camera 2 of 3')).toBeVisible()
    await page.mouse.click(...(await twentyOn(page, 1)))
    await expect(page.getByRole('alert')).toContainText('Could not find the board')
    await fitsViewport(page, /Next camera/)
    await shot(page, `calibration-flow/refused-${name}.png`)
    await page.getByRole('button', { name: 'Try again', exact: true }).click()
    await expect(page.getByText('Camera 3 of 3')).toBeVisible()
    await page.mouse.click(...(await twentyOn(page, 2)))
    await expect(page.getByText('Check the cameras')).toBeVisible()
    await fitsViewport(page, /^Done$/)
    await shot(page, `calibration-flow/check-${name}.png`)

    // Leaving while Fit board still runs: the bridge hears done once, after the fit (which pauses scoring again)
    const heard: string[] = []
    await page.route('**/api/boards/*/vision/fit', async route => {
      await new Promise(resolve => setTimeout(resolve, 1000))
      heard.push('fit')
      await route.fulfill({ json: vision([0, 0, 0]) })
    })
    await page.route('**/api/boards/*/vision/done', route => {
      heard.push('done')
      return route.fulfill({ status: 204 })
    })
    await page.getByRole('button', { name: 'Fit board' }).click()
    await page.keyboard.press('Escape')
    await expect(page.getByRole('button', { name: 'Calibrate all cameras' })).toBeVisible()
    await expect.poll(() => heard).toEqual(['fit', 'done'])
    await page.waitForTimeout(500)
    expect(heard).toEqual(['fit', 'done'])
    await ctx.close()
  })
}
