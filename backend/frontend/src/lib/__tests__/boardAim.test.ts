import { describe, it, expect } from 'vitest'
import { LENS, bedCentre, snapToBed, clampToView, lensCentre, lensSize, lensViewBox, nudge, spotLabel, zoomBy } from '../boardAim.js'
import { segmentAt } from '$shared/board.js'

const screen = { width: 390, height: 844 }

describe('lens size', () => {
  it('is about a third of the board, between 120 and 220 pixels', () => {
    expect(lensSize(500)).toBe(180)
    expect(lensSize(200)).toBe(120)
    expect(lensSize(1200)).toBe(220)
  })

  it('is smaller or bigger by the setting', () => {
    expect(lensSize(500, 'small')).toBe(140)
    expect(lensSize(500, 'large')).toBe(230)
    expect(lensSize(200, 'small')).toBe(100)
    expect(lensSize(1200, 'large')).toBe(280)
  })
})

describe('lens position', () => {
  it('floats above a finger, clear of it', () => {
    const c = lensCentre({ x: 200, y: 500 }, 160, 'above', screen)
    expect(c).toEqual({ x: 200, y: 500 - 80 - LENS.gapPx, flipped: false })
  })

  it('flips below the finger near the top of the screen', () => {
    const c = lensCentre({ x: 200, y: 120 }, 160, 'above', screen)
    expect(c).toEqual({ x: 200, y: 120 + 80 + LENS.gapPx, flipped: true })
  })

  it('sits beside a finger, left and a little up, and flips right by the left edge', () => {
    expect(lensCentre({ x: 300, y: 500 }, 160, 'side', screen)).toEqual({ x: 300 - 80 - LENS.gapPx, y: 500 - 40, flipped: false })
    expect(lensCentre({ x: 100, y: 500 }, 160, 'side', screen)).toEqual({ x: 100 + 80 + LENS.gapPx, y: 500 - 40, flipped: true })
  })

  it('sits right over a mouse pointer', () => {
    expect(lensCentre({ x: 600, y: 400 }, 200, 'over', { width: 1440, height: 900 })).toEqual({ x: 600, y: 400, flipped: false })
  })

  it('stays whole inside the viewport at every edge', () => {
    for (const spot of [
      { x: 2, y: 400 },
      { x: 388, y: 400 },
      { x: 200, y: 842 },
      { x: 2, y: 2 },
    ]) {
      for (const place of ['over', 'above', 'side'] as const) {
        const c = lensCentre(spot, 160, place, screen)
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

describe('bed centres', () => {
  it('is the middle of the bed, named as the segment it is in', () => {
    for (const name of ['T20', 'D6', 'S1', 'S19', '25', 'Bull']) {
      const s = segmentAt(0, 0)
      const seg = name === '25' ? { ...s, name: '25', number: 25 } : name === 'Bull' ? s : null
      const c = bedCentre(seg ?? segmentOf(name))!
      expect(spotLabel(c)).toBe(name)
    }
  })

  it('puts a miss just past the double at its number', () => {
    const c = bedCentre({ name: 'M20', number: 20, bed: 'Outside', multiplier: 0 })!
    expect(c.x).toBeCloseTo(0)
    expect(c.y).toBeCloseTo(1.08)
  })
})

function segmentOf(name: string) {
  const m = /^([SDT])(\d+)$/.exec(name)!
  const number = Number(m[2])
  const bed = ({ S: 'SingleOuter', D: 'Double', T: 'Triple' } as const)[m[1] as 'S' | 'D' | 'T']
  return { name, number, bed, multiplier: ({ S: 1, D: 2, T: 3 } as const)[m[1] as 'S' | 'D' | 'T'] }
}

describe('snapping', () => {
  it('moves a point to the middle of its own bed, keeping its segment', () => {
    for (const p of [
      { x: 0.03, y: 0.6 },
      { x: -0.05, y: 0.3 },
      { x: 0.05, y: 0.8 },
      { x: 0.4, y: 0.02 },
      { x: 0.01, y: 0.97 },
      { x: 0.02, y: 0.05 },
    ]) {
      const c = snapToBed(p)
      expect(spotLabel(c)).toBe(spotLabel(p))
    }
    // The inner single stays inner (the shared board names both singles alike)
    expect(Math.hypot(...Object.values(snapToBed({ x: -0.05, y: 0.3 })))).toBeLessThan(0.582)
    expect(snapToBed({ x: 0.01, y: 0.02 })).toEqual({ x: 0, y: 0 })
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
