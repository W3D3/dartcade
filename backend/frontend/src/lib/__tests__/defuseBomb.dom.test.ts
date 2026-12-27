import { describe, it, expect, afterEach } from 'vitest'
import { flushSync, mount, unmount } from 'svelte'
import DefuseBomb from '../components/defuse/DefuseBomb.svelte'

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
