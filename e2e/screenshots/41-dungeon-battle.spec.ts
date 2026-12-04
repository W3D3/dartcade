import { test, expect, type Locator, type Page } from '@playwright/test'
import { VIEW, addGuest, boardDart, docPath, hostLobby, leaveLobby, endActiveGames, open, shot, startLobbyGame } from './helpers.js'

// Dungeon's in-run screens (behind gamemode.dungeon.enabled, on for admins): a two-hero run played
// through on the board (battle, each dart popping as it lands, the enemy turn, treasure, rest, event,
// the boss, victory with its XP, the summary and the boss's entrance), one lost run, a visit whose
// second dart kills the front enemy (docs/dungeon-pop), the correction popover on the battle screen,
// and no sideways scrolling.
const easy = { gameId: 'dungeon', config: { difficulty: 'easy', floors: 5 } }
const expert = { gameId: 'dungeon', config: { difficulty: 'expert', floors: 5 } }
const SCREENS = [
  'dungeon-battle',
  'dungeon-treasure',
  'dungeon-rest',
  'dungeon-event',
  'dungeon-end',
  'dungeon-summary',
  'dungeon-map',
] as const
type Screen = (typeof SCREENS)[number]
// The screens rebuilt to the artboards: their shots sit beside the artboards in docs/dungeon-polish
const POLISHED = new Set(['battle', 'boss', 'boss-intro', 'battle-enemy-turn'])

async function screen(page: Page): Promise<Screen> {
  const any = page.locator(SCREENS.map(id => `[data-testid="${id}"]`).join(','))
  await expect(any.first()).toBeVisible()
  return (await any.first().getAttribute('data-testid')) as Screen
}

const next = (page: Page) =>
  page
    .getByRole('button', { name: /Next|End turn|Finish/ })
    .first()
    .click()

async function startRun(page: Page, name: string, cfg: typeof easy): Promise<void> {
  // A dropped game socket locks the board: say when and why, so a stalled run explains itself
  page.on('console', m => m.type() === 'error' && console.log(`[${name}] console: ${m.text()}`))
  page.on('websocket', ws => ws.on('close', () => console.log(`[${name}] socket closed: ${ws.url()}`)))
  const lobby = await hostLobby(page, "Admin's dungeon", cfg)
  await addGuest(page, lobby, 'Lena')
  await startLobbyGame(page, lobby)
  await page
    .locator('[data-class="brawler"]')
    .getByRole('button', { name: /^Pick for/ })
    .click()
  await expect(page.getByText('Pick for Lena').first()).toBeVisible()
  await page
    .locator('[data-class="archer"]')
    .getByRole('button', { name: /^Pick for/ })
    .click()
  await page.getByRole('button', { name: 'Start run' }).click()
  // Dungeons & Darts takes darts on the board only: no Board/Enter toggle
  await expect(page.getByRole('button', { name: 'Enter darts by number' })).toHaveCount(0)
}

// Each hero votes for the side whose room this run hasn't seen yet (a fight otherwise)
async function vote(page: Page, seen: Set<string>): Promise<void> {
  const map = page.getByTestId('dungeon-map')
  const cards = page.locator('[data-side]').filter({ visible: true })
  const rooms = await Promise.all(
    (await cards.all()).map(async c => ({ side: await c.getAttribute('data-side'), type: ((await c.textContent()) ?? '').toLowerCase() })),
  )
  const want = rooms.find(r => ['treasure', 'rest', 'event'].some(t => r.type.includes(t) && !seen.has(t))) ?? rooms[0]
  // Every living hero votes (a downed one doesn't); the last vote's Next enters the room, and a
  // floor with one room is entered without a vote, so the map never follows the map
  for (let hero = 0; hero < 2 && (await map.isVisible()); hero++) {
    await cards.and(page.locator(`[data-side="${want?.side ?? 'left'}"]`)).click()
    await next(page)
    await page.waitForTimeout(500)
  }
  await expect(map).toBeHidden()
}

// A choice screen's button, if it is still there (the next screen may already be on its way)
async function tap(page: Page, button: Locator): Promise<void> {
  // Short: the screen may move on between the check and the click
  if (await button.isVisible()) await button.click({ timeout: 2000 }).catch(() => undefined)
  else await page.waitForTimeout(200)
}
const press = (page: Page, name: string) => tap(page, page.getByRole('button', { name, exact: true }).first())

// `aim` is each fight's visit; with none, the host's DEV button resolves the fight instead
async function play(
  page: Page,
  name: string | null,
  aim: string[],
  until: (s: Screen, seen: Set<string>) => boolean,
  seen = new Set<string>(),
  probe?: (state: 'battle' | 'rows' | 'rest') => Promise<void>,
): Promise<Set<string>> {
  const once = async (key: string, file: string) => {
    if (seen.has(key)) return
    seen.add(key)
    if (name) await shot(page, `${POLISHED.has(file) ? 'dungeon-polish/app-' : 'dungeon/'}${file}-${name}.png`)
  }
  let previous: Screen | null = null
  for (let step = 0; step < 400; step++) {
    const s = await screen(page)
    if (until(s, seen)) return seen
    // The outcome shows on the map that follows the event, until the party enters a room
    if (s === 'dungeon-map' && previous === 'dungeon-event') await expect(page.getByTestId('event-outcome').first()).toBeVisible()
    previous = s
    if (s === 'dungeon-map') {
      await vote(page, seen)
    } else if (s === 'dungeon-battle' && (await page.getByTestId('dungeon-boss').isVisible())) {
      // The boss fight opens behind its entrance until Fight
      await once('boss-intro', 'boss-intro')
      await page.getByRole('button', { name: 'Fight', exact: true }).click()
      await expect(page.getByTestId('dungeon-boss')).toBeHidden()
    } else if (s === 'dungeon-battle' && aim.length === 0) {
      await press(page, 'DEV: resolve this room')
    } else if (s === 'dungeon-battle') {
      const boss = await page.getByText('Boss', { exact: true }).isVisible()
      await once(boss ? 'boss' : 'battle', boss ? 'boss' : 'battle')
      // Each dart resolves as it lands: a dart that kills the boss ends the run at once, the rest aren't thrown
      for (const label of aim) {
        if ((await screen(page)) !== 'dungeon-battle') break
        await boardDart(page, label)
      }
      if ((await screen(page)) === 'dungeon-battle') await probe?.('battle')
      // Each dart pops as it lands and stacks in This visit; the board keeps each dart's segment lit
      const rows = page.getByTestId('visit-rows')
      const still =
        (await screen(page)) === 'dungeon-battle' &&
        (await rows.waitFor({ timeout: 3000 }).then(
          () => true,
          () => false,
        ))
      if (still) await probe?.('rows')
      if (still && !boss && !seen.has('rows') && name && aim[0] !== 'MISS') {
        seen.add('rows')
        // A dart's damage lands as a pixel hit on the stage: caught while it draws
        const stage = page.getByTestId('battle-stage')
        await stage.scrollIntoViewIfNeeded()
        await expect(stage.locator('canvas[data-shot]')).toBeAttached()
        await page.waitForTimeout(150)
        await stage.screenshot({ path: docPath(`dungeon-polish/app-battle-hit-effect-${name}.png`) })
        // Nothing stays over the enemy once the darts landed
        await expect(page.getByTestId('dart-pop')).toBeHidden({ timeout: 10_000 })
        await shot(page, `dungeon-pop/app-visit-${name}.png`)
        if (name === 'desktop') await expect(page.getByTestId('lit-segment').first()).toBeVisible()
      }
      if ((await screen(page)) === 'dungeon-battle') await next(page)
      if ((await screen(page)) === 'dungeon-battle' && (await page.getByTestId('enemy-turn').isVisible()))
        await once('enemy-turn', 'battle-enemy-turn')
    } else if (s === 'dungeon-treasure') {
      await once('treasure', 'treasure')
      // the seat choosing now: a picked offer is no button
      await tap(page, page.locator('button[data-testid="offer"]:enabled').first())
    } else if (s === 'dungeon-rest') {
      await once('rest', 'rest')
      const resting = page.getByText(/ throws · Heal/)
      const who = ((await resting.textContent()) ?? '').split(' throws')[0]
      for (const label of ['S5', 'S5', 'S5']) await boardDart(page, label)
      await probe?.('rest')
      await next(page)
      // Wait for the next hero (or the map): a stale rest screen would take a dart the map has no board for
      await expect(page.getByText(`${who} throws · Heal`)).toBeHidden()
    } else if (s === 'dungeon-event') {
      await once('event', 'event')
      await tap(page, page.getByTestId('decision').first().getByRole('button'))
    } else {
      await next(page)
    }
  }
  throw new Error('the run did not end')
}

const VIEWS = [
  [VIEW.desktop, 'desktop'],
  [VIEW.phone, 'phone'],
] as const

for (const [view, name] of VIEWS) {
  test(`a run from the first fight to victory (${name})`, async ({ browser }) => {
    test.setTimeout(900_000)
    const { ctx, page } = await open(browser, 'admin', view)
    await endActiveGames(page)
    await leaveLobby(page)
    await startRun(page, name, easy)
    const seen = await play(page, name, ['T20', 'T20', 'T20'], s => s === 'dungeon-end' || s === 'dungeon-summary')
    expect([...seen]).toEqual(expect.arrayContaining(['battle', 'boss']))
    // Victory, then Finish; a run the server finished at once goes straight to the summary
    if (await page.getByTestId('dungeon-end').isVisible()) {
      await expect(page.getByRole('heading', { name: 'Victory' })).toBeVisible()
      // A run played without the DEV shortcut is worth XP to each hero
      await expect(page.getByText(/^\d+ XP$/)).toBeVisible()
      await shot(page, `dungeon/victory-${name}.png`)
      await next(page)
    }
    await expect(page.getByTestId('dungeon-summary')).toBeVisible()
    await expect(page.getByText('Victory').first()).toBeVisible()
    await expect(page.getByTestId('run-xp')).toContainText(/Run worth \d+ XP each/)
    await shot(page, `dungeon/summary-xp-${name}.png`)
    await endActiveGames(page)
    await leaveLobby(page)
    await ctx.close()
  })
}

for (const [view, name] of VIEWS) {
  test(`a lost run (${name})`, async ({ browser }) => {
    test.setTimeout(600_000)
    const { ctx, page } = await open(browser, 'admin', view)
    await endActiveGames(page)
    await leaveLobby(page)
    await startRun(page, name, expert)
    // The phone's battle shots come from this run; the desktop ones from the won run
    await play(page, name === 'phone' ? name : null, ['MISS', 'MISS', 'MISS'], s => s === 'dungeon-end' || s === 'dungeon-summary')
    await expect(page.getByText('Defeat').first()).toBeVisible()
    await shot(page, `dungeon/defeat-${name}.png`)
    await endActiveGames(page)
    await leaveLobby(page)
    await ctx.close()
  })
}

// The rooms a run's path may not pass: fights are resolved with the DEV button, up to three runs
for (const [view, name] of VIEWS) {
  test(`the treasure, rest and event rooms (${name})`, async ({ browser }) => {
    test.setTimeout(600_000)
    const { ctx, page } = await open(browser, 'admin', view)
    const seen = new Set<string>()
    const done = () => ['treasure', 'rest', 'event'].every(k => seen.has(k))
    for (let run = 0; run < 3 && !done(); run++) {
      await endActiveGames(page)
      await leaveLobby(page)
      await startRun(page, name, { gameId: 'dungeon', config: { difficulty: 'easy', floors: 9 } })
      await play(page, name, [], s => done() || s === 'dungeon-end' || s === 'dungeon-summary', seen)
    }
    expect([...seen]).toEqual(expect.arrayContaining(['treasure', 'rest', 'event']))
    await endActiveGames(page)
    await leaveLobby(page)
    await ctx.close()
  })
}

// Damage per dart (Dungeon-Pixel-Pop): in a floor 1 fight against two Slimes, the Brawler's S1, then
// T19 (the Slime is weak to 19) kills the front one, the bracket moves on before the next dart, and
// S19 (Pin Cushion +10, Brawler x1.5, weak x2) hits the second. Four frames per size in docs/dungeon-pop.
for (const [view, name] of VIEWS) {
  test(`dart 2 kills the front enemy and dart 3 hits the next (${name})`, async ({ browser }) => {
    test.setTimeout(600_000)
    const { ctx, page } = await open(browser, 'admin', view)
    // the header's End button is only labelled End at desktop width: clean up there
    const reset = async () => {
      await page.setViewportSize({ width: 1280, height: 800 })
      await endActiveGames(page)
      await leaveLobby(page)
      await page.setViewportSize({ width: view.width, height: view.height })
    }
    // A floor 1 fight draws two Slimes one time in three: start again until it does
    for (let run = 0; ; run++) {
      await reset()
      await startRun(page, name, easy)
      await expect(page.getByTestId('dungeon-battle')).toBeVisible()
      if ((await page.getByTestId('enemy').count()) === 2) break
      expect(run, 'two Slimes within ten runs').toBeLessThan(10)
    }
    const frame = async (n: number, what: string) =>
      page.screenshot({ path: docPath(`dungeon-pop/app-film-${n}-${what}-${name}.png`), animations: 'allow', caret: 'hide' })
    // Each number shows for a few hundred ms: watched every frame, not by expect's backing-off polls
    const popped = (value: string) =>
      page.waitForFunction(v => document.querySelector('[data-testid="dart-pop-number"]')?.textContent.trim() === v, value, {
        polling: 'raf',
      })
    const enemies = page.getByTestId('enemy')
    await boardDart(page, 'S1')
    await expect(page.getByTestId('dart-pop')).toBeHidden()
    await expect(enemies.first()).toHaveAttribute('data-front', 'true')
    await boardDart(page, 'T19')
    await popped('57')
    await frame(1, 'pop')
    // The kill lands and the bracket moves to the second Slime before the next dart
    await expect(enemies.nth(1)).toHaveAttribute('data-front', 'true')
    await frame(2, 'kill')
    await boardDart(page, 'S19')
    await popped('87')
    await frame(3, 'stack')
    await expect(page.getByTestId('dart-pop')).toBeHidden()
    await expect(page.getByTestId('visit-row')).toHaveCount(3)
    await expect(page.getByTestId('row-damage')).toHaveText(['1', '114', '87'])
    await frame(4, 'landed')
    await reset()
    await ctx.close()
  })
}

// Burn and Chill land on the enemy as pixel effects drawn on its own sprite: three frames each in
// docs/dungeon-pop. Burn is real (Lena is the Archer, who starts with Tinderbox: her treble burns).
// No hero starts with Frostbite Dagger, so the chill frames add its chill step to a real double's
// snapshot: the screen plays what a chilling double shows.
for (const [view, name] of VIEWS) {
  test(`Burn and Chill play on the enemy (${name})`, async ({ browser }) => {
    test.setTimeout(600_000)
    const { ctx, page } = await open(browser, 'admin', view)
    let chill = false
    await page.routeWebSocket(/\/ws\?/, ws => {
      const server = ws.connectToServer()
      ws.onMessage(m => server.send(m))
      server.onMessage(m => {
        try {
          const msg = JSON.parse(String(m))
          const trace = msg.type === 'snapshot' && msg.gameId === 'dungeon' ? msg.game?.trace : null
          const last = trace?.darts.at(-1)
          if (chill && last?.ring === 'double' && !last.steps.some((st: { effect: string }) => st.effect === 'chill'))
            last.steps.push({
              source: 'artifact',
              id: 'frostbiteDagger',
              effect: 'chill',
              value: 1,
              base: last.steps[0].base,
              mult: last.steps.at(-1).mult,
              target: last.target,
            })
          ws.send(JSON.stringify(msg))
        } catch {
          ws.send(m)
        }
      })
    })
    const reset = async () => {
      await page.setViewportSize({ width: 1280, height: 800 })
      await endActiveGames(page)
      await leaveLobby(page)
      await page.setViewportSize({ width: view.width, height: view.height })
    }
    await reset()
    await startRun(page, name, easy)
    await expect(page.getByTestId('dungeon-battle')).toBeVisible()
    await page.getByTestId('battle-stage').scrollIntoViewIfNeeded()
    const film = async (what: string, chip: RegExp) => {
      // The chip shows for a few hundred ms: polled every 20 ms
      const text = () => page.evaluate(() => document.querySelector('[data-testid="dart-pop"]')?.textContent ?? '')
      for (let i = 0; i < 250 && !chip.test(await text()); i++) await page.waitForTimeout(20)
      expect(await text()).toMatch(chip)
      for (const [n, wait] of [
        [1, 0],
        [2, 200],
        [3, 250],
      ] as const) {
        await page.waitForTimeout(wait)
        await page.screenshot({ path: docPath(`dungeon-pop/app-${what}-${n}-${name}.png`), animations: 'allow', caret: 'hide' })
      }
      await expect(page.getByTestId('dart-pop')).toBeHidden()
    }
    // Admin's darts pass the turn; Lena's treble burns
    for (const label of ['S1', 'S1', 'S1']) await boardDart(page, label)
    await page.getByRole('button', { name: /^Next/ }).first().click()
    await expect(page.getByText('Lena throws')).toBeVisible()
    await boardDart(page, 'T20')
    await film('burn', /Burn 10/)
    chill = true
    // A double that leaves it standing, so the frost stays on its sprite
    await boardDart(page, 'D1')
    await film('chill', /Chill/)
    await reset()
    await ctx.close()
  })
}

// The enemies' turn plays each action from its mapping (lib/dungeon/attackFx.ts): three frames each of
// Bone Slash and of the boss's Warden Slam in docs/dungeon-enemy-turn. The floor 1 enemy's real turn is
// played with its action's id set to the one shown (the boss comes only at the end of a run).
for (const [view, name] of VIEWS) {
  test(`the enemies' turn plays Bone Slash and Warden Slam (${name})`, async ({ browser }) => {
    test.setTimeout(600_000)
    const { ctx, page } = await open(browser, 'admin', view)
    await page.clock.install()
    let as = 'boneSlash'
    await page.routeWebSocket(/\/ws\?/, ws => {
      const server = ws.connectToServer()
      ws.onMessage(m => server.send(m))
      server.onMessage(m => {
        try {
          const msg = JSON.parse(String(m))
          for (const a of msg.game?.battle?.lastEnemyTurn?.actions ?? []) a.id = as
          ws.send(JSON.stringify(msg))
        } catch {
          ws.send(m)
        }
      })
    })
    const reset = async () => {
      await page.setViewportSize({ width: 1280, height: 800 })
      await endActiveGames(page)
      await leaveLobby(page)
      await page.setViewportSize({ width: view.width, height: view.height })
    }
    await reset()
    await startRun(page, name, easy)
    await expect(page.getByTestId('dungeon-battle')).toBeVisible()
    const round = async (what: string, next: number) => {
      // Both heroes miss: the round ends and the enemies act. The clock stops before the first turn and
      // is stepped from then on, so each frame is the moment it names (a 2x screenshot takes longer than a beat)
      for (let hero = 0; hero < 2; hero++) {
        for (const label of ['MISS', 'MISS', 'MISS']) await boardDart(page, label)
        if (hero === 1 && next === 2) await page.clock.pauseAt(await page.evaluate(() => Date.now() + 500))
        await page.getByRole('button', { name: /^Next/ }).first().click()
        if (hero === 0) await page.waitForTimeout(300)
      }
      await expect(page.getByText(`Round ${next}`, { exact: true })).toBeVisible()
      const shoot = (n: number) =>
        page.screenshot({ path: docPath(`dungeon-enemy-turn/app-${what}-${n}-${name}.png`), animations: 'allow', caret: 'hide' })
      // The wind-up, the blow landing (TURN_MS.wind), the hit on the heroes
      await page.clock.runFor(150)
      await shoot(1)
      await page.clock.runFor(280)
      await shoot(2)
      await page.clock.runFor(220)
      await shoot(3)
      // Stepped past the turn's end; the clock stays paused for the next round
      await page.clock.runFor(2000)
      await expect(page.locator('[data-acting]')).toHaveCount(0)
    }
    await round('bone-slash', 2)
    as = 'wardenSlam'
    await round('warden-slam', 3)
    await reset()
    await ctx.close()
  })
}

test('correcting a dart and fitting every width', async ({ browser }) => {
  test.setTimeout(300_000)
  const { ctx, page } = await open(browser, 'admin', VIEW.desktop)
  await endActiveGames(page)
  await leaveLobby(page)
  await startRun(page, 'desktop', easy)
  await play(page, null, [], s => s === 'dungeon-battle')
  await boardDart(page, 'S20')
  await boardDart(page, 'S1')
  await page.getByRole('button', { name: /^Dart 1: S20/ }).click()
  const popover = page.getByRole('dialog', { name: 'Correct dart 1' })
  await expect(popover).toBeVisible()
  await shot(page, 'dungeon-polish/app-battle-correction-desktop.png')
  await popover.getByRole('button', { name: /^T20/ }).click()
  await expect(page.getByRole('button', { name: /^Dart 1: T20/ })).toBeVisible()
  for (const width of [320, 768, 1280, 1920]) {
    await page.setViewportSize({ width, height: 800 })
    const overflow = await page.evaluate(() => {
      const main = document.querySelector('[data-testid="dungeon-battle"]')
      return document.documentElement.scrollWidth - window.innerWidth + (main ? main.scrollWidth - main.clientWidth : 0)
    })
    expect(overflow, `no sideways scroll at ${width}px`).toBeLessThanOrEqual(0)
  }
  await endActiveGames(page)
  await leaveLobby(page)
  await ctx.close()
})

// The owner's phone cut the bottom off: after three darts Undo and Next were out of reach. A screen
// sat in the page with `h-full` beside the game header, so it ended a header's height below the
// viewport and its own scrolling never reached it. Every button the player needs must be inside the
// viewport once scrolled to (the browser's own toolbar is already out of `innerHeight`) and the
// topmost element at its centre, so nothing (a popup, the DEV button) covers it.
async function expectReachable(page: Page, name: RegExp, where: string): Promise<void> {
  const button = page.getByRole('button', { name }).first()
  // Scrolled the way a player can: the screen's own <main>, centring the button in it. Not
  // scrollIntoView, which also scrolls the overflow-hidden page that no finger can.
  const r = await button.evaluate(el => {
    const main = el.closest('main')
    if (main)
      main.scrollTop += el.getBoundingClientRect().top - main.getBoundingClientRect().top - (main.clientHeight - el.clientHeight) / 2
    const b = el.getBoundingClientRect()
    const top = document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2)
    return {
      top: b.top,
      bottom: b.bottom,
      mainBottom: main?.getBoundingClientRect().bottom ?? 0,
      height: innerHeight,
      covered: !top || !(el === top || el.contains(top)),
    }
  })
  expect(r.top, `${where}: ${name} starts inside the viewport`).toBeGreaterThanOrEqual(0)
  expect(r.bottom, `${where}: ${name} ends inside the viewport (${r.height}px)`).toBeLessThanOrEqual(r.height)
  // the screen's own scroll area ends inside the viewport (the bug: it ended a header's height below it)
  expect(r.mainBottom, `${where}: the screen ends inside the viewport`).toBeLessThanOrEqual(r.height)
  expect(r.covered, `${where}: ${name} is not covered`).toBe(false)
}

const PHONES = [
  ['390x844', { width: 390, height: 844 }],
  ['360x740', { width: 360, height: 740 }],
  ['320x568', { width: 320, height: 568 }],
  ['844x390 landscape', { width: 844, height: 390 }],
] as const

for (const [label, size] of PHONES) {
  test(`Undo, Next and the board stay in reach after three darts and in a rest room (${label})`, async ({ browser }) => {
    test.setTimeout(600_000)
    const { ctx, page } = await open(browser, 'admin', VIEW.desktop)
    // the header's End button is only labelled End at desktop width: clean up there, then play at the phone's size
    const reset = async () => {
      await page.setViewportSize({ width: 1280, height: 800 })
      await endActiveGames(page)
      await leaveLobby(page)
      await page.setViewportSize(size)
    }
    const reach = async (state: 'battle' | 'rows' | 'rest') => {
      // The PR's before/after: the bottom of the screen after three darts, scrolled as far as it goes
      // (DND_SHOT=before names the shot of the old layout)
      if (label === '390x844' && state === 'battle') {
        await page.getByTestId('dungeon-battle').evaluate(el => el.scrollTo(0, el.scrollHeight))
        await shot(page, `dungeon/mobile-bottom-${process.env.DND_SHOT ?? 'after'}-390x844.png`)
      }
      await expectReachable(page, /^Undo/, state)
      await expectReachable(page, /^(Next|End turn|Finish)/, state)
    }
    await reset()
    await startRun(page, 'phone', easy)
    await play(
      page,
      null,
      ['S20', 'S20', 'S20'],
      s => s === 'dungeon-battle' && false,
      new Set(),
      async state => {
        await reach(state)
        if (state === 'rows') throw new Error('done: battle and rows checked')
      },
    ).catch(e => {
      if (!String(e).includes('done: battle and rows checked')) throw e
    })
    await reset()
    // a rest room needs a path past a rest site: fights are resolved with the DEV button, up to three runs
    const seen = new Set<string>()
    for (let run = 0; run < 3 && !seen.has('rest'); run++) {
      await reset()
      await startRun(page, 'phone', { gameId: 'dungeon', config: { difficulty: 'easy', floors: 9 } })
      await play(page, null, [], s => seen.has('rest') || s === 'dungeon-end' || s === 'dungeon-summary', seen, reach)
    }
    expect(seen.has('rest')).toBe(true)
    await reset()
    await ctx.close()
  })
}

// Desktops, wide monitors and TVs: every screen fits the viewport. Nothing scrolls the page or the
// screen itself (a panel may scroll inside), the board is a square inside the viewport, and Next is
// on screen. The owner's wide monitor grew the board by its width past the screen's height.
const WIDE = [
  ['1920x1080', { width: 1920, height: 1080 }],
  ['2560x1080', { width: 2560, height: 1080 }],
  ['2560x1440', { width: 2560, height: 1440 }],
  ['3440x1440', { width: 3440, height: 1440 }],
  ['3840x2160', { width: 3840, height: 2160 }],
  ['1366x768', { width: 1366, height: 768 }],
  ['1280x600', { width: 1280, height: 600 }],
] as const

async function expectFits(page: Page, where: string): Promise<void> {
  await page.waitForTimeout(300)
  const r = await page.evaluate(() => {
    const doc = document.scrollingElement ?? document.documentElement
    const root = document.querySelector('[data-testid^="dungeon-"]')
    const main = root?.closest('main') ?? null
    const board = document.querySelector('svg[aria-label="Dartboard"]')?.getBoundingClientRect() ?? null
    const next = [...document.querySelectorAll('button')].find(b => /^(Next|End turn|Finish)/.test(b.textContent.trim()))
    const nb = next?.getBoundingClientRect() ?? null
    const stage = document.querySelector('[data-testid="battle-stage"]')
    return {
      page: doc.scrollHeight - doc.clientHeight,
      screen: main ? main.scrollHeight - main.clientHeight : 0,
      board: board && { top: board.top, bottom: board.bottom, w: board.width, h: board.height },
      next: nb && { top: nb.top, bottom: nb.bottom },
      stage: stage ? stage.scrollHeight - stage.clientHeight : 0,
      height: innerHeight,
    }
  })
  expect.soft(r.page, `${where}: the page does not scroll`).toBeLessThanOrEqual(0)
  expect.soft(r.screen, `${where}: the screen does not scroll (only a panel inside it may)`).toBeLessThanOrEqual(1)
  if (r.board) {
    expect.soft(r.board.top, `${where}: the board starts on screen`).toBeGreaterThanOrEqual(0)
    expect.soft(r.board.bottom, `${where}: the board ends on screen`).toBeLessThanOrEqual(r.height)
    expect.soft(Math.abs(r.board.w - r.board.h), `${where}: the board is square`).toBeLessThanOrEqual(2)
  }
  if (r.next) expect.soft(r.next.bottom, `${where}: Next is on screen`).toBeLessThanOrEqual(r.height)
  expect.soft(r.stage, `${where}: the battle stage is not squeezed (its column scrolls instead)`).toBeLessThanOrEqual(1)
}

// This device picked the keypad in another game: Dungeons & Darts still shows the board
const keypadPicked = (page: Page) =>
  page.addInitScript(() => localStorage.setItem('dartcade_game_settings', JSON.stringify({ inputView: 'entry' })))

const boardShown = async (page: Page, where: string) => {
  const board = page.getByRole('application', { name: 'Dartboard' })
  await expect(board, `${where}: the board is shown`).toBeVisible()
  const box = (await board.boundingBox())!
  expect(box.width, `${where}: the board has a size (${Math.round(box.width)}px)`).toBeGreaterThan(100)
  expect(Math.abs(box.width - box.height), `${where}: the board is square`).toBeLessThanOrEqual(2)
  await expect(page.getByRole('button', { name: /Enter darts (by number|on the board)/ }), `${where}: no Board/Enter toggle`).toHaveCount(0)
}

// The owner's map lost its board: the device had picked the keypad in another game
for (const [label, size] of [
  ['1280x600', { width: 1280, height: 600 }],
  ['1280x720', { width: 1280, height: 720 }],
  ['1920x1080', { width: 1920, height: 1080 }],
  ['2560x1080', { width: 2560, height: 1080 }],
  ['820x1180', { width: 820, height: 1180 }],
  ['844x390', { width: 844, height: 390 }],
  ['390x844', { width: 390, height: 844 }],
] as const) {
  test(`the board is the only input, on the battle and the map (${label})`, async ({ browser }) => {
    test.setTimeout(300_000)
    const { ctx, page } = await open(browser, 'admin', { ...size, scale: 1 })
    const reset = async () => {
      await page.setViewportSize({ width: 1280, height: 800 })
      await endActiveGames(page)
      await leaveLobby(page)
      await page.setViewportSize(size)
    }
    await reset()
    await keypadPicked(page)
    await startRun(page, 'any', easy)
    await expect(page.getByTestId('dungeon-battle')).toBeVisible()
    await boardShown(page, 'battle')
    // A floor with one way up enters its room without the map: resolve rooms until the map shows
    const map = page.getByTestId('dungeon-map')
    for (let i = 0; i < 5 && !(await map.isVisible()); i++) {
      await press(page, 'DEV: resolve this room')
      await map.waitFor({ timeout: 3000 }).catch(() => undefined)
    }
    await expect(map).toBeVisible()
    // Phones vote with the Left and Right cards instead (Dungeon-Pixel-Map-Phone has no board)
    if (size.width >= 768) {
      await boardShown(page, 'map')
      // A dart put on the board by hand shows in its slot; Undo takes it back, Next hands the vote over
      const slot = page.getByRole('button', { name: /^Dart 1: S19/ })
      await boardDart(page, 'S19')
      await expect(slot).toBeVisible()
      await page.getByRole('button', { name: /^Undo/ }).click()
      await expect(slot).toHaveCount(0)
      await boardDart(page, 'S19')
      const nextButton = page.getByRole('button', { name: /^Next/ })
      await nextButton.scrollIntoViewIfNeeded()
      await expect(nextButton).toBeInViewport()
      await expect(nextButton).toBeEnabled()
      await nextButton.click()
      await expect(page.getByText('Lena throws')).toBeVisible()
    } else await expect(page.locator('[data-side="left"]').filter({ visible: true })).toBeVisible()
    await reset()
    await ctx.close()
  })
}

for (const [label, size] of WIDE) {
  test(`every screen fits a ${label} screen`, async ({ browser }) => {
    test.setTimeout(900_000)
    const { ctx, page } = await open(browser, 'admin', { ...size, scale: 1 })
    await endActiveGames(page)
    await leaveLobby(page)
    await keypadPicked(page)
    const lobby = await hostLobby(page, "Admin's dungeon", { gameId: 'dungeon', config: { difficulty: 'easy', floors: 9 } })
    await addGuest(page, lobby, 'Lena')
    await startLobbyGame(page, lobby)
    await expect(page.getByTestId('dungeon-party')).toBeVisible()
    await expectFits(page, 'party')
    const seen = new Set<string>(['dungeon-party'])
    for (const cls of ['brawler', 'archer'])
      await page
        .locator(`[data-class="${cls}"]`)
        .getByRole('button', { name: /^Pick for/ })
        .click()
    await page.getByRole('button', { name: 'Start run' }).click()
    for (let step = 0; step < 300; step++) {
      const s = await screen(page)
      const boss = await page.getByTestId('dungeon-boss').isVisible()
      const key = boss ? 'boss-intro' : s
      if (!seen.has(key)) {
        seen.add(key)
        if (process.env.WIDE_SHOTS && ['1920x1080', '2560x1080'].includes(label))
          await shot(page, `dungeon-wide/${process.env.WIDE_SHOTS}-${key.replace('dungeon-', '')}-${label}.png`)
        await expectFits(page, key)
      }
      if (s === 'dungeon-summary') break
      if (boss) await page.getByRole('button', { name: 'Fight', exact: true }).click()
      else if (s === 'dungeon-map') await vote(page, seen)
      else if (s === 'dungeon-battle' && !seen.has('battle-thrown')) {
        // A full visit, so the slots and the visit's result are on screen too
        seen.add('battle-thrown')
        for (const label of ['T19', 'T19', 'T19']) await boardDart(page, label)
        if (process.env.WIDE_SHOTS && label === '1920x1080') await shot(page, `dungeon-wide/${process.env.WIDE_SHOTS}-killed-${label}.png`)
        await expectFits(page, 'battle after three darts')
      } else if (['dungeon-battle', 'dungeon-treasure', 'dungeon-rest', 'dungeon-event'].includes(s))
        await press(page, 'DEV: resolve this room')
      else await next(page)
    }
    expect([...seen]).toEqual(expect.arrayContaining(['dungeon-party', 'dungeon-map', 'dungeon-battle', 'boss-intro', 'dungeon-summary']))
    await endActiveGames(page)
    await leaveLobby(page)
    await ctx.close()
  })
}
