import { describe, it, expect, afterEach, vi } from 'vitest'
import { flushSync, mount, unmount } from 'svelte'
import CoachGame from '../components/coach/CoachGame.svelte'
import { groupByGame } from '$lib/coach/list'
import { hrefs } from '$lib/routes'
import { legRow } from './fixtures/coachLegRow'

let app: ReturnType<typeof mount> | undefined
afterEach(() => {
  if (app) void unmount(app)
  app = undefined
  document.body.innerHTML = ''
})

const now = new Date(2025, 10, 5, 22, 0)
const game = { gameWon: false, legsWon: 1, legsPlayed: 3, lobby: 'Friday darts' }
const [lost] = groupByGame([
  legRow('g1', 2, { ...game, won: false, missedDoubles: 2, clean: false, grades: { scoring: 'B', setup: 'C', doubling: 'D' } }),
  legRow('g1', 1, game),
])

function render(first = true) {
  app = mount(CoachGame, { target: document.body, props: { game: lost, now, first } })
  flushSync()
  return document.body
}

/** The legs' desktop rows (each leg is drawn twice: the desktop grid and the stacked phone layout) */
const legRows = (body: HTMLElement) => [...body.querySelectorAll('li.border-t > div.lg\\:grid')]

describe('CoachGame', () => {
  it('heads the game with who it was against, its lobby, rules and when, the legs won and the result', () => {
    const trigger = render().querySelector('button')!
    expect(trigger.textContent).toContain('vs Lena')
    expect(trigger.textContent).toContain('Friday darts · 501 · Double out · First to 2 legs · Today 21:14')
    expect(trigger.textContent).toContain('1 of 3 legs won')
    expect(trigger.textContent).toContain('Lost')
  })

  it('lists each leg with its result, its three skill letters and what the coach found', () => {
    const [newest, older] = legRows(render())
    expect(newest.textContent).toContain('Leg 3')
    expect(newest.textContent).toContain('Lost')
    // The letter's skill name is read out before it, and written under it
    const grades = [...newest.querySelectorAll('[aria-label="Grades"] li')].map(li => li.textContent.replace(/\s+/g, ' ').trim())
    expect(grades).toEqual(['ScoringB Scoring', 'SetupC Setup', 'DoublingD Doubling'])
    expect(newest.textContent).toContain('2 missed doubles')
    // A skill the leg didn't test shows a dash
    expect(older.textContent).toContain('Leg 2')
    expect(older.querySelector('[aria-label="Grades"]')?.textContent).toContain('–')
    expect(older.textContent).toContain('Clean leg')
  })

  it("gives the newest game's newest leg the accent Review button, and links each leg's review", () => {
    const links = legRows(render()).map(r => r.querySelector('a')!)
    expect(links.map(a => a.getAttribute('href'))).toEqual([hrefs.coachLeg('g1', 2), hrefs.coachLeg('g1', 1)])
    expect(links[0].className).toContain('bg-accent')
    expect(links[1].className).not.toContain('bg-accent')
    document.body.innerHTML = ''
    void unmount(app!)
    expect(legRows(render(false))[0].querySelector('a')!.className).not.toContain('bg-accent')
  })

  it('folds its legs away from the header and opens them again', async () => {
    const body = render()
    const trigger = body.querySelector('button')!
    const shown = () => {
      const legs = document.getElementById(trigger.getAttribute('aria-controls')!)
      return legs !== null && !legs.hidden && legRows(legs).length === 2
    }
    expect(trigger.getAttribute('aria-expanded')).toBe('true')
    expect(shown()).toBe(true)
    trigger.click()
    flushSync()
    expect(trigger.getAttribute('aria-expanded')).toBe('false')
    // Gone once its closing transition ends
    await vi.waitFor(() => expect(shown()).toBe(false))
    trigger.click()
    flushSync()
    expect(shown()).toBe(true)
  })
})
