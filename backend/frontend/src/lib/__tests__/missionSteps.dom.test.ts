import { afterEach, describe, expect, it } from 'vitest'
import { flushSync, mount, unmount } from 'svelte'
import type { MissionGame, MissionRun } from '$lib/api/game-ws'
import { newStep } from '$lib/missions/builder'
import type { StepOf } from '$shared/missions/types'
import MissionStepPanel from '../components/missions/MissionStepPanel.svelte'
import StepFieldsHost from './fixtures/StepFieldsHost.svelte'

let app: ReturnType<typeof mount> | undefined
afterEach(() => {
  if (app) void unmount(app)
  app = undefined
  document.body.innerHTML = ''
})

const title = () => document.querySelector('[data-testid="title"]')?.textContent
const radio = (label: string) => [...document.querySelectorAll('[role="radio"]')].find(r => r.textContent.trim() === label) as HTMLElement
const field = (label: string) => {
  const l = [...document.querySelectorAll('label')].find(x => x.textContent.trim() === label)
  return document.getElementById(l?.htmlFor ?? '') as HTMLInputElement | null
}
function type(input: HTMLInputElement, value: string) {
  input.value = value
  input.dispatchEvent(new Event('input', { bubbles: true }))
  flushSync()
}
function click(el: HTMLElement) {
  el.click()
  flushSync()
}

describe('the builder: visits out of a window', () => {
  it('Out of adds the window field, any and in a row take it away again', () => {
    app = mount(StepFieldsHost, { target: document.body, props: { initial: { ...newStep('visits'), visits: 3 } } })
    flushSync()
    expect(title()).toBe('Score 41+ in 3 visits in a row')
    expect(field('Of')).toBeNull()

    click(radio('Out of'))
    expect(field('Of')?.value).toBe('6')
    expect(title()).toBe('Score 41+ in 3 of 6 visits')

    type(field('Of')!, '5')
    expect(title()).toBe('Score 41+ in 3 of 5 visits')

    click(radio('Any'))
    expect(field('Of')).toBeNull()
    expect(title()).toBe('Score 41+ in 3 visits')
  })

  it('refuses a window shorter than the visits it needs', () => {
    app = mount(StepFieldsHost, { target: document.body, props: { initial: { ...newStep('visits'), visits: 3, inARow: false, outOf: 5 } } })
    flushSync()
    type(field('Of')!, '2')
    expect(field('Of')?.getAttribute('aria-invalid')).toBe('true')
    expect(document.body.textContent).toContain('Must be at least the visits needed')
    expect(title()).toBe('')
  })
})

describe('the builder: Shanghai', () => {
  it('picks the number or any number, and the visits out of a window', () => {
    app = mount(StepFieldsHost, { target: document.body, props: { initial: newStep('shanghai') } })
    flushSync()
    expect(title()).toBe('Shanghai on 20 in 1 of 3 visits')

    type(field('Number')!, '19')
    type(field('Shanghais needed')!, '2')
    type(field('Of')!, '5')
    expect(title()).toBe('Shanghai on 19 in 2 of 5 visits')

    click(radio('Any number'))
    expect(field('Number')).toBeNull()
    expect(title()).toBe('Shanghai on any number in 2 of 5 visits')
  })

  it('refuses a number off the board', () => {
    app = mount(StepFieldsHost, { target: document.body, props: { initial: newStep('shanghai') } })
    flushSync()
    type(field('Number')!, '25')
    expect(field('Number')?.getAttribute('aria-invalid')).toBe('true')
    expect(title()).toBe('')
  })

  it('has its presets', () => {
    app = mount(StepFieldsHost, { target: document.body, props: { initial: newStep('shanghai') } })
    flushSync()
    click([...document.querySelectorAll('button')].find(b => b.textContent === '20 in 2 of 5')!)
    expect(title()).toBe('Shanghai on 20 in 2 of 5 visits')
  })
})

describe('the builder: picking targets with the keypad', () => {
  const button = (name: string) =>
    [...document.querySelectorAll('button')].find(b => (b.getAttribute('aria-label') ?? b.textContent.trim()) === name)!
  const chips = () => [...document.querySelectorAll('button[aria-label$=": change ring"]')].map(b => b.textContent)
  function pick(ring: 'Single' | 'Double' | 'Treble' | null, key: string) {
    click(button('Add target'))
    if (ring) click(button(ring))
    click(button(key))
  }
  const empty: StepOf<'hit'> = { type: 'hit', targets: ['S1'], hits: 1, inARow: false, order: 'any' }

  it('adds a single, a double, a treble, the bull and the outer bull as chips', () => {
    app = mount(StepFieldsHost, { target: document.body, props: { initial: empty } })
    flushSync()
    pick('Treble', 'Treble 20')
    pick('Double', 'Double 16')
    pick(null, 'Single 5')
    pick(null, 'Bull, 50')
    pick(null, 'Outer bull, 25')
    expect(chips()).toEqual(['S1', 'T20', 'D16', 'S5', 'Inner bull', 'Bull'])
    expect(title()).toBe('S1, T20, D16, S5, Inner bull, Bull')
  })

  it('in any order a target is not added twice; a route in order may repeat one', () => {
    app = mount(StepFieldsHost, { target: document.body, props: { initial: { ...empty, targets: ['T20', 'D20'] } } })
    flushSync()
    pick('Treble', 'Treble 20')
    expect(chips()).toEqual(['T20', 'D20'])
    expect(document.body.textContent).toContain('T20 is already a target')
    click(radio('In this order'))
    pick('Treble', 'Treble 20')
    expect(document.body.textContent).not.toContain('is already a target')
    expect(chips()).toEqual(['T20', 'D20', 'T20'])
    expect(title()).toBe('T20 → D20 → T20')
  })
})

describe('the play screen: a step with a window', () => {
  const run = (progress: MissionRun['steps'][number]['progress']): MissionRun => ({
    status: 'playing',
    failure: null,
    active: 0,
    steps: [{ attempts: 2, best: 1, darts: 9, doneAt: null, progress }],
    restarts: 0,
    darts: 9,
    clock: { now: null, startedAt: null, pausedAt: null, pausedMs: 0, deadline: null },
    timeMs: null,
    place: null,
  })
  const game = (progress: MissionRun['steps'][number]['progress']): Pick<MissionGame, 'mission' | 'runs'> => ({
    mission: {
      name: 'Shanghai',
      description: '',
      difficulty: 'expert',
      order: 'in_order',
      onFail: 'retry',
      pause: false,
      rankBy: 'time',
      steps: [{ type: 'shanghai', number: 20, visits: 2, inARow: false, outOf: 5 }],
    },
    runs: [run(progress)],
  })
  const who = { name: 'Christoph', face: null }

  it('shows the Shanghais made and the visits played of the window', () => {
    app = mount(MissionStepPanel, {
      target: document.body,
      props: { game: game({ value: 1, of: 2, window: { played: 3, of: 5 } }), seat: 0, who },
    })
    flushSync()
    const panel = document.querySelector('section')!
    expect(panel.getAttribute('aria-label')).toBe('Christoph, step 1: 1 of 2')
    expect(panel.textContent).toContain('Shanghai on 20 in 2 of 5 visits')
    expect(panel.textContent).toMatch(/Visits\s*3 \/ 5/)
  })

  it('on a phone too', () => {
    app = mount(MissionStepPanel, {
      target: document.body,
      props: { game: game({ value: 0, of: 2, window: { played: 1, of: 5 } }), seat: 0, who, phone: true },
    })
    flushSync()
    expect(document.querySelector('section')?.textContent).toContain('attempt 2 · visits 1/5')
  })

  it('no window line without a window', () => {
    const g = game({ value: 1, of: 2 })
    g.mission.steps = [{ type: 'shanghai', number: 20, visits: 2, inARow: false }]
    app = mount(MissionStepPanel, { target: document.body, props: { game: g, seat: 0, who } })
    flushSync()
    expect(document.querySelector('section')?.textContent).not.toMatch(/Visits\s*\d/)
  })
})
