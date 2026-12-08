import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushSync, mount, unmount } from 'svelte'
import DartBoard from '$lib/components/DartBoard.svelte'
import BoardLens from '$lib/components/BoardLens.svelte'
import { LENS } from '$lib/boardAim'

let reduce = false
let app: ReturnType<typeof mount> | undefined
// Svelte plays transitions through Element.animate: recorded here, each finishing at once
const animate = vi.fn((_k: Keyframe[], _o: KeyframeAnimationOptions) => ({
  cancel() {},
  finished: Promise.resolve(),
  set onfinish(done: (() => void) | null) {
    queueMicrotask(() => done?.())
  },
}))
beforeEach(() => {
  reduce = false
  animate.mockClear()
  vi.spyOn(Element.prototype, 'animate').mockImplementation(animate as unknown as typeof Element.prototype.animate)
  vi.stubGlobal('matchMedia', (q: string) => ({ matches: reduce && q.includes('reduce'), addEventListener() {}, removeEventListener() {} }))
  Object.assign(window, { innerWidth: 390, innerHeight: 844 })
})
afterEach(() => {
  if (app) void unmount(app)
  app = undefined
  document.body.innerHTML = ''
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

const T20 = { segment: { name: 'T20', number: 20, bed: 'Triple' as const, multiplier: 3 as const }, score: 60, coords: { x: 0, y: 0.6 } }
const lens = () => document.querySelector<HTMLElement>('[data-board-lens]')
const live = () => document.querySelector('[aria-live]')?.textContent.trim()
const key = (k: string) => {
  window.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }))
  flushSync()
}

function board(selectedDart: number | null = 0) {
  const onDartMove = vi.fn()
  const onDartSelect = vi.fn()
  app = mount(DartBoard, { target: document.body, props: { darts: [T20], selectedDart, onDartMove, onDartSelect, onBoardClick: () => {} } })
  flushSync()
  return { onDartMove, onDartSelect }
}

describe('the lens on the keyboard', () => {
  it('opens on an arrow key, names the segment under the crosshair and follows each step', () => {
    board()
    expect(lens()).toBeNull()
    key('ArrowRight')
    expect(lens()).not.toBeNull()
    expect(live()).toBe('T20')
    // Two steps up from the treble (0.6 to 0.66) is the outer single
    key('ArrowUp')
    key('ArrowUp')
    expect(live()).toBe('S20')
  })

  it('puts the dart there on Enter and lets go of it', () => {
    const { onDartMove, onDartSelect } = board()
    key('ArrowRight')
    key('Enter')
    expect(onDartMove).toHaveBeenCalledOnce()
    const [index, hit] = onDartMove.mock.calls[0]
    expect(index).toBe(0)
    expect(hit.segment.name).toBe('T20')
    expect(hit.coords.x).toBeCloseTo(LENS.step)
    expect(hit.coords.y).toBeCloseTo(0.6)
    expect(onDartSelect).toHaveBeenCalledWith(0)
    expect(lens()).toBeNull()
  })

  it('does nothing without a selected dart', () => {
    const { onDartMove } = board(null)
    key('ArrowRight')
    key('Enter')
    expect(lens()).toBeNull()
    expect(onDartMove).not.toHaveBeenCalled()
  })
})

describe('the lens on screen', () => {
  const props = { content: 'board', view: { x: 0, y: -0.6 }, size: 160, pxPerUnit: 150, zoom: 3, label: 'T20' }
  const at = (spot: { x: number; y: number }, lift: boolean) => {
    app = mount(BoardLens, { target: document.body, props: { ...props, spot, lift } })
    flushSync()
    const el = lens()!
    return { left: parseFloat(el.style.left), top: parseFloat(el.style.top), below: el.dataset.below === 'true' }
  }

  it('floats above a finger, clear of it', () => {
    expect(at({ x: 200, y: 500 }, true)).toEqual({ left: 120, top: 500 - 160 - LENS.gapPx, below: false })
  })

  it('flips below a finger near the top of the screen', () => {
    expect(at({ x: 200, y: 100 }, true)).toEqual({ left: 120, top: 100 + LENS.gapPx, below: true })
  })

  it('stays inside the screen by the right edge', () => {
    expect(at({ x: 385, y: 500 }, true).left).toBe(390 - LENS.edgePx - 160)
  })

  it('names the spot in its rim and magnifies the board around it', () => {
    at({ x: 200, y: 500 }, false)
    expect(lens()!.textContent).toContain('T20')
    expect(lens()!.querySelector('use')!.getAttribute('href')).toBe('#board')
    // 160 px of a board drawn at 150 px a unit, three times bigger: 160 / 450 units across
    const [x, y, w] = lens()!.querySelector('svg')!.getAttribute('viewBox')!.split(' ').map(Number)
    expect(w).toBeCloseTo(160 / 450)
    expect(x + w / 2).toBeCloseTo(0)
    expect(y + w / 2).toBeCloseTo(-0.6)
  })

  const durations = () => animate.mock.calls.map(([, o]) => o.duration)

  // The intro starts a frame after mounting
  const frame = () => new Promise(r => setTimeout(r, 50))

  it('grows in quickly', async () => {
    at({ x: 200, y: 500 }, false)
    await frame()
    expect(durations()).toContain(120)
  })

  it('appears at once with reduced motion', async () => {
    reduce = true
    at({ x: 200, y: 500 }, false)
    await frame()
    expect(durations().filter(d => d !== 0)).toEqual([])
  })
})
