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

describe('the clock in the last 30 s', () => {
  const frame = (ms: number, outcome: 'boom' | null = null) => {
    mounted = mount(DefuseBomb, { target: document.body, props: { game: { wires: [wire('grey', false)], live: 0, outcome }, ms } })
    flushSync()
    const svg = document.querySelector('svg')!
    const bezel = svg.querySelector('rect[x="182"]')!
    const pulse = [...bezel.classList].find(c => c.startsWith('defuse-')) ?? ''
    return { stroke: bezel.getAttribute('stroke'), pulse, alarm: svg.classList.contains('defuse-alarm') }
  }
  const at = (ms: number, outcome: 'boom' | null = null) => {
    const f = frame(ms, outcome)
    void unmount(mounted!)
    mounted = null
    return f
  }

  it('turns the frame amber, then red with the bomb glowing, and calm again once the game is over', () => {
    expect(at(31_000)).toEqual({ stroke: '#4a4c47', pulse: '', alarm: false })
    expect(at(25_000)).toEqual({ stroke: '#ffb020', pulse: 'defuse-bezel', alarm: false })
    expect(at(9_000)).toEqual({ stroke: '#ff3b30', pulse: 'defuse-bezel-final', alarm: true })
    expect(at(0, 'boom')).toEqual({ stroke: '#4a4c47', pulse: '', alarm: false })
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
      { ...wire('blue', false), number: 57, left: 57 },
    ],
    live,
    visit,
    route: ['S17', 'D20'],
  })
  const card = () => document.querySelector('section')!

  it('shows the live wire with what cuts it while the visit is open', () => {
    mounted = mount(DefuseLiveWire, { target: document.body, props: { game: game([], 1) } })
    flushSync()
    expect(card().getAttribute('aria-label')).toBe('Live wire 2 of 2: 57, 1 big dart')
    expect(card().textContent).toContain('To cut')
  })

  it('after a cut shows the wire just cut as done, not the next wire or how to cut it', () => {
    mounted = mount(DefuseLiveWire, { target: document.body, props: { game: game([{ wire: 0, points: 32, result: 'cut' }], 1) } })
    flushSync()
    expect(card().getAttribute('aria-label')).toBe('Wire cut 1 of 2: 32, Singles')
    expect(card().textContent).not.toContain('57')
    expect(card().textContent).not.toContain('To cut')
    expect(card().className).toContain('border-accent')
  })

  it('after a bust shows the live wire in red, with no hint', () => {
    mounted = mount(DefuseLiveWire, { target: document.body, props: { game: game([{ wire: 1, points: 0, result: 'bust' }], 1) } })
    flushSync()
    expect(card().getAttribute('aria-label')).toBe('Bust 2 of 2: 57, 1 big dart')
    expect(card().className).toContain('border-live')
    expect(card().textContent).not.toContain('To cut')
  })
})

describe('the wire animations', () => {
  const show = (fx: { cut: number | null } | null, cut = true) => {
    const wires = [wire('grey', cut), wire('blue', false), wire('yellow', false)]
    mounted = mount(DefuseBomb, { target: document.body, props: { game: { wires, live: 1, outcome: null }, ms: 60_000, fx } })
    flushSync()
    return document.querySelector('svg')!
  }

  it('plays nothing without a dart', () => {
    const svg = show(null)
    expect(svg.querySelector('.defuse-jig, .defuse-shake, .defuse-half-l, .defuse-cut-tag')).toBeNull()
  })

  it('jiggles every wire on a hit, the live one the most, a beat apart, and does not shake the bomb', () => {
    const svg = show({ cut: null }, false)
    const jigs = [...svg.querySelectorAll<SVGGElement>('.defuse-jig')]
    expect(jigs.map(e => e.style.getPropertyValue('--jig'))).toEqual(['0.4', '1', '0.4'])
    expect(jigs.map(e => e.style.animationDelay)).toEqual(['0ms', '35ms', '70ms'])
    expect(svg.querySelector('.defuse-shake, .defuse-cut-tag')).toBeNull()
  })

  it('springs the cut wire apart, with the tag, and shakes the bomb', () => {
    const svg = show({ cut: 0 })
    expect(svg.querySelectorAll('.defuse-half-l, .defuse-half-r')).toHaveLength(2)
    expect(svg.querySelector('.defuse-cut-tag')!.textContent).toContain('WIRE 1 CUT')
    expect(svg.querySelector('.defuse-shake')).not.toBeNull()
  })
})
