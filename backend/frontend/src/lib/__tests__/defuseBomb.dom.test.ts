import { describe, it, expect, afterEach } from 'vitest'
import { flushSync, mount, unmount } from 'svelte'
import DefuseBomb from '../components/defuse/DefuseBomb.svelte'
import DefuseLiveWire from '../components/defuse/DefuseLiveWire.svelte'

let mounted: ReturnType<typeof mount> | null = null
afterEach(async () => {
  if (mounted) await unmount(mounted)
  mounted = null
  document.body.innerHTML = ''
})

const wire = (colour: 'grey' | 'blue' | 'yellow', cut: boolean) => ({
  colour,
  finish: 'any' as const,
  number: 40,
  cut,
  cutBy: null,
  cutAt: null,
  left: 40,
  busts: 0,
})

describe('the live wire tag', () => {
  it('is drawn after every wire, so none covers it', () => {
    const wires = [wire('grey', false), wire('blue', false), wire('yellow', false)]
    mounted = mount(DefuseBomb, { target: document.body, props: { game: { wires, live: 0, outcome: null }, ms: 60_000 } })
    flushSync()
    const svg = document.querySelector('svg')!
    const tag = [...svg.querySelectorAll('text')].find(t => t.textContent.includes('LEFT'))!
    const strokes = [...svg.querySelectorAll('path[stroke-linecap="round"]')]
    expect(strokes.length).toBeGreaterThan(0)
    for (const p of strokes) expect(p.compareDocumentPosition(tag) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })
})

describe('the live wire card', () => {
  const game = (visit: { wire: number; points: number; result: 'scored' | 'cut' | 'bust' | 'noout' }[], live: number) => ({
    wires: [
      {
        ...wire(
          'grey',
          visit.some(v => v.result === 'cut'),
        ),
        number: 32,
      },
      { ...wire('blue', false), finish: 'master' as const, number: 57, left: 57 },
    ],
    live,
    visit,
  })
  const card = () => document.querySelector('section')!

  it('shows the live wire with what cuts it while the visit is open', () => {
    mounted = mount(DefuseLiveWire, { target: document.body, props: { game: game([], 1) } })
    flushSync()
    expect(card().getAttribute('aria-label')).toBe('Live wire 2 of 2: 57, Master out')
    expect(card().textContent).toContain('To cut')
  })

  it('after a cut shows the wire just cut as done, not the next wire or how to cut it', () => {
    mounted = mount(DefuseLiveWire, { target: document.body, props: { game: game([{ wire: 0, points: 32, result: 'cut' }], 1) } })
    flushSync()
    expect(card().getAttribute('aria-label')).toBe('Wire cut 1 of 2: 32, Straight out')
    expect(card().textContent).not.toContain('57')
    expect(card().textContent).not.toContain('To cut')
    expect(card().className).toContain('border-accent')
  })

  it('after a bust shows the live wire in red, with no hint', () => {
    mounted = mount(DefuseLiveWire, { target: document.body, props: { game: game([{ wire: 1, points: 0, result: 'bust' }], 1) } })
    flushSync()
    expect(card().getAttribute('aria-label')).toBe('Bust 2 of 2: 57, Master out')
    expect(card().className).toContain('border-live')
    expect(card().textContent).not.toContain('To cut')
  })
})
