import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushSync, mount, unmount } from 'svelte'
import DartBoard from '$lib/components/DartBoard.svelte'
import BoardLens from '$lib/components/BoardLens.svelte'
import CorrectionPrefs from '$lib/components/settings/CorrectionPrefs.svelte'
import { LENS } from '$lib/boardAim'
import { LENS_DEFAULTS, LENS_KEY, lensPrefs, setLensPrefs } from '$lib/lensPrefs.svelte'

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
  setLensPrefs({ ...LENS_DEFAULTS })
  localStorage.clear()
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
  it('opens on an arrow key, names the segment at the lens centre and follows each step', () => {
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
    app = mount(BoardLens, { target: document.body, props: { ...props, spot, place: lift ? 'above' : 'over' } })
    flushSync()
    const el = lens()!
    return { left: parseFloat(el.style.left), top: parseFloat(el.style.top), below: el.dataset.flipped === 'true' }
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

  it('marks the spot with a crosshair (lines, no ring) only when no dart sits on it', () => {
    app = mount(BoardLens, { target: document.body, props: { ...props, spot: { x: 200, y: 500 }, place: 'above', crosshair: true } })
    flushSync()
    expect(lens()!.querySelectorAll('[data-lens-crosshair] path')).toHaveLength(1)
    expect(lens()!.querySelectorAll('[data-lens-crosshair] circle')).toHaveLength(0)
    void unmount(app)
    app = mount(BoardLens, { target: document.body, props: { ...props, spot: { x: 200, y: 500 }, place: 'above' } })
    flushSync()
    expect(lens()!.querySelector('[data-lens-crosshair]')).toBeNull()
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

describe('the segment outline', () => {
  it('is drawn under the darts: before every marker and label, on the board and so in the lens', () => {
    board()
    key('ArrowRight')
    const outline = document.querySelector('[data-lens-segment]')
    expect(outline).not.toBeNull()
    // The lens draws the board's own picture (one <use>), so the board's order is the lens's order
    expect(lens()!.querySelector('[data-lens-segment]')).toBeNull()
    const marks = [...document.querySelectorAll('[data-dart-selected], [data-last-dart], svg text')].filter(m => m.closest('g.group'))
    expect(marks.length).toBeGreaterThanOrEqual(3)
    for (const mark of marks) expect(outline!.compareDocumentPosition(mark) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })
})

describe("the lens follows this device's settings", () => {
  const viewBoxWidth = () => Number(lens()!.querySelector('svg')!.getAttribute('viewBox')!.split(' ')[2])

  it('magnifies by the chosen level and hides the name when asked', () => {
    board()
    key('ArrowRight')
    const at3 = viewBoxWidth()
    expect(lens()!.textContent).toContain('T20')
    setLensPrefs({ zoom: 5, label: false })
    flushSync()
    expect(viewBoxWidth()).toBeCloseTo((at3 * 3) / 5)
    expect(lens()!.textContent).not.toContain('T20')
    // The live region still names the spot
    expect(live()).toBe('T20')
  })

  it('snaps a dart put down with the keys to the middle of its bed', () => {
    setLensPrefs({ snap: true })
    const { onDartMove } = board()
    key('ArrowRight')
    key('Enter')
    const [, hit] = onDartMove.mock.calls[0]
    expect(hit.segment.name).toBe('T20')
    expect(hit.coords.x).toBeCloseTo(0)
    expect(hit.coords.y).toBeCloseTo((0.582 + 0.629) / 2)
  })
})

describe('the Corrections card', () => {
  const button = (name: string) => [...document.querySelectorAll('button')].find(b => b.textContent.trim() === name)!
  const radio = (name: string) => [...document.querySelectorAll('[role="radio"]')].find(b => b.textContent.trim() === name) as HTMLElement
  function card() {
    app = mount(CorrectionPrefs, { target: document.body })
    flushSync()
  }

  it('shows the lens over a dart, as set', () => {
    card()
    expect(lens()).not.toBeNull()
    expect(lens()!.textContent).toContain('T20')
  })

  it('keeps a change on this device and the preview follows it', () => {
    card()
    radio('5×').click()
    flushSync()
    expect(lensPrefs.zoom).toBe(5)
    expect(JSON.parse(localStorage.getItem(LENS_KEY)!).zoom).toBe(5)
    radio('Off').click()
    flushSync()
    expect(lensPrefs.touch).toBe('off')
    expect(lens()).toBeNull()
  })

  it('goes back to the defaults', () => {
    card()
    expect(button('Reset to defaults').disabled).toBe(true)
    radio('Large').click()
    flushSync()
    expect(button('Reset to defaults').disabled).toBe(false)
    button('Reset to defaults').click()
    flushSync()
    expect({ ...lensPrefs }).toEqual(LENS_DEFAULTS)
  })
})
