import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushSync, mount, unmount } from 'svelte'
import BoardOrKeypad from '$lib/components/match/BoardOrKeypad.svelte'

// The owner of the board a friend throws at corrects the friend's darts while it isn't their own turn
// (canThrow false): the board takes the correction whenever the screen hands it onDartMove
let app: ReturnType<typeof mount> | undefined
// The lens animates through Element.animate; happy-dom rejects an animation cancelled on unmount
const animate = vi.fn(() => ({ cancel() {}, finished: Promise.resolve(), onfinish: null }))
beforeEach(() => {
  vi.spyOn(Element.prototype, 'animate').mockImplementation(animate as unknown as typeof Element.prototype.animate)
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} }))
})
afterEach(() => {
  localStorage.clear()
  if (app) void unmount(app)
  app = undefined
  document.body.innerHTML = ''
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

const T20 = { segment: { name: 'T20', number: 20, bed: 'Triple' as const, multiplier: 3 as const }, score: 60, coords: { x: 0, y: 0.6 } }
const key = (k: string) => {
  window.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }))
  flushSync()
}

function watching(onDartMove: ReturnType<typeof vi.fn> | undefined) {
  const onBoardClick = vi.fn()
  app = mount(BoardOrKeypad, {
    target: document.body,
    props: {
      darts: [T20],
      canThrow: false,
      locked: false,
      canUndo: false,
      next: { label: 'Next', prominent: false, enabled: false },
      onUndo: () => {},
      onNext: () => {},
      onBoardClick,
      onDart: () => {},
      onDartMove,
      openDart: 0,
    },
  })
  flushSync()
  return { onBoardClick }
}

describe("correcting someone else's visit on the board", () => {
  it('moves the selected dart when the viewer may correct', () => {
    const onDartMove = vi.fn()
    const { onBoardClick } = watching(onDartMove)
    key('ArrowRight')
    key('Enter')
    expect(onDartMove).toHaveBeenCalledOnce()
    expect(onDartMove.mock.calls[0][0]).toBe(0)
    expect(onBoardClick).not.toHaveBeenCalled()
  })

  it('leaves the darts alone when the viewer may not', () => {
    watching(undefined)
    key('ArrowRight')
    expect(document.querySelector('[data-board-lens]')).toBeNull()
  })
})
