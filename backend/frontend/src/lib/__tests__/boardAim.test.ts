import { describe, it, expect } from 'vitest'
import { LENS, clampToView, lensCentre, lensSize, lensViewBox, nudge, spotLabel, zoomBy } from '../boardAim.js'

const screen = { width: 390, height: 844 }

describe('lens size', () => {
  it('is about a third of the board, between 120 and 220 pixels', () => {
    expect(lensSize(500)).toBe(180)
    expect(lensSize(200)).toBe(120)
    expect(lensSize(1200)).toBe(220)
  })
})

describe('lens position', () => {
  it('floats above a finger, clear of it', () => {
    const c = lensCentre({ x: 200, y: 500 }, 160, true, screen)
    expect(c).toEqual({ x: 200, y: 500 - 80 - LENS.gapPx, below: false })
  })

  it('flips below the finger near the top of the screen', () => {
    const c = lensCentre({ x: 200, y: 120 }, 160, true, screen)
    expect(c).toEqual({ x: 200, y: 120 + 80 + LENS.gapPx, below: true })
  })

  it('sits right over a mouse pointer', () => {
    expect(lensCentre({ x: 600, y: 400 }, 200, false, { width: 1440, height: 900 })).toEqual({ x: 600, y: 400, below: false })
  })

  it('stays whole inside the viewport at every edge', () => {
    for (const spot of [
      { x: 2, y: 400 },
      { x: 388, y: 400 },
      { x: 200, y: 842 },
      { x: 2, y: 2 },
    ]) {
      for (const lift of [true, false]) {
        const c = lensCentre(spot, 160, lift, screen)
        expect(c.x - 80).toBeGreaterThanOrEqual(LENS.edgePx)
        expect(c.x + 80).toBeLessThanOrEqual(screen.width - LENS.edgePx)
        expect(c.y - 80).toBeGreaterThanOrEqual(LENS.edgePx)
        expect(c.y + 80).toBeLessThanOrEqual(screen.height - LENS.edgePx)
      }
    }
  })
})

describe('lens view', () => {
  it('shows the board around the spot, magnified', () => {
    // A board 460 px wide is 200 px per unit; a 180 px lens at 3x shows 0.3 units
    const box = lensViewBox({ x: 0, y: -0.605 }, 180, 200, 3)
    expect(box.w).toBeCloseTo(0.3)
    expect(box.x + box.w / 2).toBeCloseTo(0)
    expect(box.y + box.w / 2).toBeCloseTo(-0.605)
  })

  it('names the segment under the crosshair', () => {
    // The crosshair is the viewBox's centre, in board SVG units (y down); the board's units are y up
    const name = (view: { x: number; y: number }) => {
      const b = lensViewBox(view, 180, 200, 3)
      return spotLabel({ x: b.x + b.w / 2, y: -(b.y + b.w / 2) })
    }
    expect(name({ x: 0, y: -0.605 })).toBe('T20')
    expect(name({ x: 0, y: -0.975 })).toBe('D20')
    expect(name({ x: 0, y: 0 })).toBe('Bull')
    expect(name({ x: 0, y: -1.05 })).toBe('Miss')
    expect(name({ x: 0.4, y: 0 })).toBe('S6')
  })
})

describe('keys and wheel', () => {
  it('moves the spot one step per arrow, y up', () => {
    expect(nudge({ x: 0, y: 0.5 }, 'ArrowUp')).toEqual({ x: 0, y: 0.5 + LENS.step })
    expect(nudge({ x: 0, y: 0.5 }, 'ArrowLeft')).toEqual({ x: -LENS.step, y: 0.5 })
    expect(nudge({ x: 0, y: 0.5 }, 'Enter')).toBeNull()
  })

  it('stops at the edge of the board', () => {
    const at = nudge({ x: 0, y: 1.06 }, 'ArrowUp')!
    expect(Math.hypot(at.x, at.y)).toBeCloseTo(1.06)
  })

  it('zooms in on a wheel up, within 2x to 5x', () => {
    expect(zoomBy(3, -100)).toBeGreaterThan(3)
    expect(zoomBy(3, 100)).toBeLessThan(3)
    expect(zoomBy(4.9, -5000)).toBe(LENS.maxZoom)
    expect(zoomBy(2.1, 5000)).toBe(LENS.minZoom)
  })
})

describe('clamp to view', () => {
  it('keeps a point on the board as it is', () => {
    expect(clampToView({ x: 0.3, y: 0.4 }, 1)).toEqual({ at: { x: 0.3, y: 0.4 }, outside: false })
  })

  it('pulls a point past the edge back onto it', () => {
    const { at, outside } = clampToView({ x: 3, y: 4 }, 1)
    expect(outside).toBe(true)
    expect(Math.hypot(at.x, at.y)).toBeCloseTo(1.06)
  })
})
