// Every game mode's match screen, compared with its image in __screenshots__ (scripts/visual.sh).
// Each scene starts a fresh local game (no board) with fixed player names, opens it in a fresh
// browser context (so the saved board-or-keypad choice can't leak between scenes) and ends it.
import { test, expect } from '@playwright/test'
import type { Browser, Page } from '@playwright/test'
import { E2E_ORIGIN } from '../fixtures/origin.js'

/** Created and made admin by scripts/visual.sh: the game modes behind flags are on for admins. */
const ACCOUNT = { email: 'visual@test.local', password: 'VisualPass1!' }
const HEADERS = { Origin: E2E_ORIGIN }
const NAMES = ['Anna', 'Ben', 'Cleo', 'Dan']
const VIEW = {
  desktop: { width: 1180, height: 820 },
  narrow: { width: 1000, height: 760 },
  phone: { width: 390, height: 844 },
  portrait: { width: 820, height: 1180 },
} as const
type View = keyof typeof VIEW
type Scene = { mode: string; players: number; view: View; keypad?: boolean; config?: object; name?: string; play?: string[] }

const MODES = ['x01', 'atc', 'p121', 'catch40', 'hilo', 'shanghai', 'bobs27', 'minigolf']
const SCENES: Scene[] = [
  ...MODES.flatMap((mode): Scene[] => [
    { mode, players: 2, view: 'desktop' },
    { mode, players: 3, view: 'desktop' },
    { mode, players: 2, view: 'phone' },
    { mode, players: 2, view: 'portrait' },
  ]),
  // Minigolf has no keypad: it putts by aiming
  ...MODES.filter(m => m !== 'minigolf').map((mode): Scene => ({ mode, players: 2, view: 'desktop', keypad: true })),
  ...['x01', 'atc', 'p121', 'catch40', 'bobs27'].map((mode): Scene => ({ mode, players: 1, view: 'desktop' })),
  // A checked-out target (T19 + D2 on 61) and a second player part-way through a target, for docs/catch40
  { mode: 'catch40', players: 1, view: 'desktop', name: 'catch40-1p-desktop-made', play: ['Treble 19', 'Double 2'] },
  { mode: 'catch40', players: 2, view: 'phone', name: 'catch40-2p-phone-played', play: ['Single 20'] },
  { mode: 'x01', players: 2, view: 'narrow' },
  // Visits thrown first, so the averages and the checkout show real numbers (they are dashes before the first dart)
  {
    mode: 'x01',
    players: 1,
    view: 'desktop',
    name: 'x01-1p-desktop-played',
    play: ['Treble 20', 'Single 19', 'Double 16', 'next', 'Single 20', 'Single 5', 'Single 1', 'next', 'Single 1', 'Single 1', 'Single 1'],
  },
  // Round 2 under way: a single and a double of the 2 thrown, the treble still to come
  {
    mode: 'shanghai',
    players: 2,
    view: 'desktop',
    name: 'shanghai-2p-desktop-played',
    play: ['Single 1', 'Double 1', 'next', 'Treble 1', 'next', 'Single 2', 'Double 2'],
  },
  { mode: 'x01', players: 4, view: 'desktop', config: { format: 'teams', teams: [0, 1, 0, 1] }, name: 'x01-teams-desktop' },
]
// Bob's 27: Anna misses D1 to D4 (27 down to 7), so a miss of D5 would put her out; Ben hits some
const BOBS27_DANGER = [
  'next',
  'Double 1',
  'next',
  'next',
  'Double 2',
  'Double 2',
  'next',
  'next',
  'Double 3',
  'next',
  'next',
  'Double 4',
  'next',
  'Single 5',
]
// Both go out: Anna on D5 (-3), Ben on D6 (-11) after one hit on D1, so Ben, out later, wins
const BOBS27_RESULT = [
  ...['next', 'Double 1', 'next', 'next', 'next', 'next', 'next', 'next', 'next', 'next', 'next'],
  ...['Single 1', 'Single 1', 'Single 1', 'finish'],
]
SCENES.push(
  ...(['desktop', 'phone'] as const).map((view): Scene => ({
    mode: 'bobs27',
    players: 2,
    view,
    name: `bobs27-2p-${view}-danger`,
    play: BOBS27_DANGER,
  })),
  ...(['desktop', 'phone'] as const).map((view): Scene => ({
    mode: 'bobs27',
    players: 2,
    view,
    name: `bobs27-2p-${view}-result`,
    play: BOBS27_RESULT,
  })),
)
const DEFUSE = {
  difficulty: 'custom',
  custom: {
    // grey, blue, blue, grey, yellow, blue: a number's colour is how hard it is
    wires: [32, 72, 90, 40, 120, 64],
    colours: [],
    timeS: 240,
  },
}
// Dart Soccer, two sides only. Played: Anna won the ball and leads 3-0, her next turn has D16 (a goal)
// and S20 thrown (Soccer-Duel). Ball won: Ben's bull takes it back and his D20 scores (Soccer-BallWon).
// Defend: Ben throws without the ball (Soccer-Defend). Result: first to 3 (Soccer-Result).
const SOCCER_OPEN = ['Outer bull, 25', 'Double 20', 'Double 5', 'next', 'Single 1', 'next']
const SOCCER_PLAYED = [...SOCCER_OPEN, 'Double 16', 'Single 20']
const SOCCER_BALL_WON = [...SOCCER_PLAYED, 'next', 'Outer bull, 25', 'Double 20']
const SOCCER_DEFEND = ['Outer bull, 25', 'Double 20', 'next']
const SOCCER_RESULT = [...SOCCER_OPEN, 'Double 16', 'finish']
SCENES.push(
  ...(['desktop', 'phone', 'portrait'] as const).map((view): Scene => ({ mode: 'soccer', players: 2, view })),
  { mode: 'soccer', players: 2, view: 'desktop', keypad: true },
  ...(['desktop', 'phone'] as const).map((view): Scene => ({
    mode: 'soccer',
    players: 2,
    view,
    name: `soccer-2p-${view}-played`,
    play: SOCCER_PLAYED,
  })),
  { mode: 'soccer', players: 2, view: 'desktop', name: 'soccer-2p-desktop-ballwon', play: SOCCER_BALL_WON },
  { mode: 'soccer', players: 2, view: 'desktop', name: 'soccer-2p-desktop-defend', play: SOCCER_DEFEND },
  ...(['desktop', 'phone'] as const).map((view): Scene => ({
    mode: 'soccer',
    players: 2,
    view,
    config: { goals: 3 },
    name: `soccer-2p-${view}-result`,
    play: SOCCER_RESULT,
  })),
  {
    mode: 'soccer',
    players: 4,
    view: 'desktop',
    config: { format: 'teams', teams: [0, 1, 0, 1] },
    name: 'soccer-teams-desktop',
    play: SOCCER_PLAYED,
  },
)
// Killer deals its numbers from a fresh seed each game: the scenes throw for them instead (7, 14, 11, 20), then start
const KILLER = { numbers: 'throw' }
const killerDraw = (players: number) => [
  ...['Single 7', 'Single 14', 'Single 11', 'Single 20'].slice(0, players).flatMap(d => [d, 'next']),
  'start',
]
SCENES.push(
  ...([2, 3] as const).map((players): Scene => ({ mode: 'killer', players, view: 'desktop', config: KILLER, play: killerDraw(players) })),
  { mode: 'killer', players: 2, view: 'phone', config: KILLER, play: killerDraw(2) },
  { mode: 'killer', players: 2, view: 'portrait', config: KILLER, play: killerDraw(2) },
  { mode: 'killer', players: 2, view: 'desktop', keypad: true, config: KILLER, play: killerDraw(2) },
  // Killer-Draw: Cleo's 14 is taken, she throws again
  {
    mode: 'killer',
    players: 4,
    view: 'desktop',
    config: KILLER,
    name: 'killer-4p-desktop-draw',
    play: ['Single 7', 'next', 'Single 14', 'next', 'Single 14'],
  },
  // Killer-Party: Anna and Dan are killers, Ben is down to one life, Anna's visit has taken one more
  ...(['desktop', 'phone'] as const).map((view): Scene => ({
    mode: 'killer',
    players: 4,
    view,
    config: KILLER,
    name: `killer-4p-${view}-played`,
    play: [...killerDraw(4), 'Double 7', 'Double 14', 'next', 'next', 'Single 11', 'next', 'Double 20', 'next', 'Double 14', 'Single 7'],
  })),
  // The shared win screen at every size: one life each, Anna takes Ben out, Dan takes Cleo and then Anna
  ...(['desktop', 'phone', 'portrait'] as const).map((view): Scene => ({
    mode: 'killer',
    players: 4,
    view,
    config: { ...KILLER, lives: 1 },
    name: `killer-4p-${view}-result`,
    play: [...killerDraw(4), 'Double 7', 'Double 14', 'next', 'next', 'Double 20', 'Double 11', 'next', 'next', 'Double 7', 'finish'],
  })),
  // Bomb Defusal before its first dart (the clock shows the bomb's whole time; once it starts, the server's clock
  // moves it): a custom bomb with every number fixed, so each game deals the same wires
  ...(['desktop', 'phone', 'portrait'] as const).map((view): Scene => ({ mode: 'defuse', players: 1, view, config: DEFUSE })),
  { mode: 'defuse', players: 3, view: 'desktop', config: DEFUSE },
  { mode: 'defuse', players: 1, view: 'desktop', keypad: true, config: DEFUSE },
  // Two players: the duel win screen. Anna takes Ben's three lives on D14 after becoming a killer
  {
    mode: 'killer',
    players: 2,
    view: 'desktop',
    config: KILLER,
    name: 'killer-2p-desktop-result',
    play: [...killerDraw(2), 'Double 7', 'Double 14', 'Double 14', 'next', 'next', 'Double 14', 'finish'],
  },
)
const sceneName = (s: Scene) => s.name ?? `${s.mode}-${s.players}p-${s.view}${s.keypad ? '-keypad' : ''}`

async function signedIn(browser: Browser, view: View): Promise<Page> {
  const ctx = await browser.newContext({ viewport: VIEW[view], reducedMotion: 'reduce' })
  const page = await ctx.newPage()
  const res = await page.request.post('/api/auth/sign-in/email', { data: ACCOUNT, headers: HEADERS })
  expect(res.ok(), `sign-in: ${res.status()} (run scripts/visual.sh, which creates the account)`).toBeTruthy()
  return page
}

const getJson = async (page: Page, url: string) => (await page.request.get(url, { headers: HEADERS })).json()

/** Ends every game the account still has running (a failed scene leaves one, and it blocks the next). */
async function endGames(page: Page): Promise<void> {
  for (let i = 0; i < 20; i++) {
    const { sessions } = (await getJson(page, '/api/sessions')) as { sessions: { id: string; status: string }[] }
    const active = sessions.filter(s => s.status === 'active')
    if (active.length === 0) return
    for (const s of active) await page.request.delete(`/api/sessions/${s.id}`, { headers: HEADERS })
    await page.waitForTimeout(250)
  }
  throw new Error('a game is still running')
}

for (const scene of SCENES) {
  test(sceneName(scene), async ({ browser }) => {
    const page = await signedIn(browser, scene.view)
    await endGames(page)
    const { modes } = (await getJson(page, '/api/gamemodes')) as { modes: { id: string; defaultConfig: Record<string, unknown> }[] }
    const mode = modes.find(m => m.id === scene.mode)
    expect(mode, `${scene.mode} is offered`).toBeDefined()
    const config: Record<string, unknown> = { ...mode!.defaultConfig, ...scene.config }
    // No bull-off screen first: the match screen itself is what's compared
    if ('bullOff' in config) config.bullOff = 'off'
    if (scene.mode === 'minigolf') {
      const courses = (await getJson(page, '/api/minigolf/courses')) as { courses?: { id: string; published: boolean }[] }
      config.course = (courses.courses ?? []).find(c => c.published)?.id
    }
    const res = await page.request.post('/api/sessions', {
      headers: HEADERS,
      data: { boardId: null, gameId: scene.mode, config, players: NAMES.slice(0, scene.players).map(name => ({ name })) },
    })
    expect(res.ok(), `start ${sceneName(scene)}: ${res.status()} ${await res.text()}`).toBeTruthy()
    const { sessionId } = (await res.json()) as { sessionId: string }
    // The account's best (Bob's 27's solo card, 121, Catch 40) depends on the games played before, not on this screen
    await page.route('**/api/games/best?**', route => route.fulfill({ json: { best: null } }))
    try {
      // Minigolf's 3D view in its full look: Auto would pick by the GPU and adapt while the shot is taken
      await page.goto(`/#/session/${sessionId}${scene.mode === 'minigolf' ? '?quality=high' : ''}`)
      // "End" in the header, "End game" on phones
      await expect(page.getByRole('button', { name: /^End( game)?$/ })).toBeVisible()
      for (const step of scene.play ?? []) {
        if (step === 'next') await page.getByRole('button', { name: 'Next player' }).click()
        else if (step === 'start') await page.getByRole('button', { name: 'Start', exact: true }).click()
        else if (step === 'finish') {
          // The result replaces the match screen, its Board/Enter toggle with it
          await page.getByRole('button', { name: 'Finish game' }).click()
          await expect(page.getByRole('button', { name: 'Finish game' })).toBeHidden()
        } else {
          // The bulls ("Outer bull, 25", "Bull, 50") sit beside the ring tabs
          const [ring] = step.split(' ')
          if (ring === 'Double' || ring === 'Treble') await page.getByRole('button', { name: ring, exact: true }).click()
          await page.click(`button[aria-label="${step}"]`)
        }
      }
      // A game without a board opens on the keypad: pick the view each scene shows (phones keep their default)
      const view = scene.keypad ? 'Enter' : 'Board'
      const toggle = page
        .getByRole('button', { name: view, exact: true })
        .or(page.getByRole('tab', { name: view, exact: true }))
        .first()
      if (scene.view !== 'phone' && (await toggle.isVisible())) await toggle.click()
      // The account's progress (the day's first-game bonus, its challenges) depends on what it played before, not on this screen
      await page.addStyleTag({ content: '[data-account-progress] { display: none !important }' })
      await page.evaluate(() => document.fonts.ready)
      await expect(page).toHaveScreenshot(`${sceneName(scene)}.png`)
    } finally {
      await endGames(page)
      await page.context().close()
    }
  })
}
