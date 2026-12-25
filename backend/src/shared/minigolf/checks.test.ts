import { describe, it, expect } from 'vitest'
import { holeChecks } from './checks.js'
import { testCourse } from './courses/test.js'
import type { Bridge, Hole, Pt } from './types.js'

const base: Hole = {
  id: 'h',
  name: 'H',
  par: 2,
  outline: [
    [0, 0],
    [400, 0],
    [400, 1200],
    [0, 1200],
  ],
  walls: [],
  bumpers: [],
  slopes: [],
  tee: [200, 1100],
  cup: { at: [200, 150], r: 54 },
}

describe('holeChecks', () => {
  it('finds no errors for a valid test-course hole', () => {
    expect(holeChecks(testCourse.holes[0]).filter(c => c.level === 'error')).toEqual([])
  })

  it('reports a crossing outline as an error on the outline', () => {
    const hole: Hole = {
      ...base,
      outline: [
        [0, 0],
        [400, 1200],
        [400, 0],
        [0, 1200],
      ],
    }
    expect(holeChecks(hole)).toContainEqual({
      level: 'error',
      message: 'outline crosses itself',
      element: { kind: 'outline', index: 0 },
    })
  })

  it('warns when the cup is close to the rail', () => {
    const hole: Hole = { ...base, cup: { at: [10, 150], r: 54 } }
    expect(holeChecks(hole)).toContainEqual({
      level: 'warning',
      message: 'Cup is close to the rail',
      element: { kind: 'cup', index: 0 },
    })
  })

  it('warns when a bumper is close to the rail', () => {
    const hole: Hole = { ...base, bumpers: [{ at: [60, 600], r: 40 }] }
    expect(holeChecks(hole)).toContainEqual({
      level: 'warning',
      message: 'Bumper is close to the rail',
      element: { kind: 'bumper', index: 0 },
    })
  })

  it('warns when the tee is on a wall', () => {
    const hole: Hole = {
      ...base,
      walls: [
        {
          points: [
            [200, 1050],
            [200, 1150],
          ],
        },
      ],
    }
    expect(holeChecks(hole)).toContainEqual({
      level: 'warning',
      message: 'Tee is on a wall',
      element: { kind: 'tee', index: 0 },
    })
  })

  it('warns when a hill reaches past the outline', () => {
    const hole: Hole = { ...base, slopes: [{ radial: { center: [50, 600], radius: 100, strength: 500 } }] }
    expect(holeChecks(hole)).toContainEqual({
      level: 'warning',
      message: 'Terrain reaches past the outline',
      element: { kind: 'slope', index: 0 },
    })
  })

  it('warns when the cup is close to an interior wall', () => {
    const hole: Hole = {
      ...base,
      cup: { at: [200, 600], r: 54 },
      walls: [
        {
          points: [
            [200, 630],
            [350, 630],
          ],
        },
      ],
    }
    expect(holeChecks(hole)).toContainEqual({
      level: 'warning',
      message: 'Cup is close to a wall',
      element: { kind: 'cup', index: 0 },
    })
  })

  it('warns when a ridge pokes past the outline', () => {
    const hole: Hole = {
      ...base,
      slopes: [{ bump: { from: [100, 600], to: [300, 600], width: 1300, strength: 500 } }],
    }
    expect(holeChecks(hole)).toContainEqual({
      level: 'warning',
      message: 'Terrain reaches past the outline',
      element: { kind: 'slope', index: 0 },
    })
  })

  it('does not warn when a ridge stays inside the outline', () => {
    const hole: Hole = {
      ...base,
      slopes: [{ bump: { from: [100, 600], to: [300, 600], width: 100, strength: 500 } }],
    }
    expect(holeChecks(hole).filter(c => c.element?.kind === 'slope')).toEqual([])
  })

  it('warns when a mesa corner pokes past the outline', () => {
    const hole: Hole = {
      ...base,
      terrain: [{ mesa: { from: [350, 50], to: [450, 150], height: 100, edges: [50, 50, 50, 50] } }],
    }
    expect(holeChecks(hole)).toContainEqual({
      level: 'warning',
      message: 'Terrain reaches past the outline',
      element: { kind: 'terrain', index: 0 },
    })
  })

  it('warns when a ridge falls away past the outline beside it', () => {
    // 300 wide: the ground still slopes 300 mm either side of x = 200, past the rail at x = 0
    const hole: Hole = { ...base, slopes: [{ bump: { from: [200, 500], to: [200, 700], width: 300, strength: 500 } }] }
    expect(holeChecks(hole)).toContainEqual({
      level: 'warning',
      message: 'Terrain reaches past the outline',
      element: { kind: 'slope', index: 0 },
    })
  })

  it("warns when a plateau's ramp runs past the outline", () => {
    // A 600 mm ramp south of y = 900 ends at y = 1500, past the rail at y = 1200
    const hole: Hole = {
      ...base,
      terrain: [{ mesa: { from: [100, 700], to: [300, 900], height: 100, edges: [50, 50, 50, 600] } }],
    }
    expect(holeChecks(hole)).toContainEqual({
      level: 'warning',
      message: 'Terrain reaches past the outline',
      element: { kind: 'terrain', index: 0 },
    })
  })

  it('does not warn when a mesa stays inside the outline', () => {
    const hole: Hole = {
      ...base,
      terrain: [{ mesa: { from: [50, 50], to: [150, 150], height: 100, edges: [50, 50, 50, 50] } }],
    }
    expect(holeChecks(hole).filter(c => c.element?.kind === 'terrain')).toEqual([])
  })

  describe('bridges', () => {
    const bridge: Bridge = { from: [200, 900], to: [200, 400], width: 120, height: 100, ramp: 150, rails: true }
    const withBridge = (b: Partial<Bridge>, hole: Partial<Hole> = {}): Hole => ({
      ...base,
      ...hole,
      items: [{ bridge: { ...bridge, ...b } }],
    })
    const element = { kind: 'item', index: 0 }
    const itemChecks = (hole: Hole) => holeChecks(hole).filter(c => c.element?.kind === 'item')

    it('passes a bridge with room at both ends', () => {
      expect(itemChecks(withBridge({}))).toEqual([])
    })

    it('refuses a bridge without a length, a width a ball fits or a height', () => {
      expect(itemChecks(withBridge({ to: [200, 900] }))).toEqual([{ level: 'error', message: 'item 1 needs two different ends', element }])
      expect(itemChecks(withBridge({ width: 40 }))).toEqual([
        { level: 'error', message: 'item 1 width must be between 65 and 1000 mm', element },
      ])
      expect(itemChecks(withBridge({ height: 0 }))).toEqual([
        { level: 'error', message: 'item 1 height must be between 0 and 300 mm', element },
      ])
    })

    it('refuses a hostile size: ends off the felt, or a huge width', () => {
      const outside = { level: 'error', message: 'item 1 must start and end inside the outline', element }
      expect(itemChecks(withBridge({ to: [1e9, 400], ramp: 1e9 }))).toEqual([outside])
      expect(itemChecks(withBridge({ from: [-50, 900] }))).toEqual([outside])
      expect(itemChecks(withBridge({ width: 1e9 }))).toEqual([
        { level: 'error', message: 'item 1 width must be between 65 and 1000 mm', element },
      ])
      expect(itemChecks(withBridge({ ramp: 1e9 }))).toEqual([
        { level: 'error', message: 'item 1 ramps must be between 0 and 1500 mm long', element },
      ])
      // A broken outline bounds nothing: its items are refused until it's fixed
      const huge: Hole = {
        ...withBridge({}),
        outline: [
          [0, 0],
          [1e9, 0],
          [1e9, 1e9],
          [0, 1e9],
        ],
      }
      expect(holeChecks(huge)).toContainEqual({ level: 'error', message: 'item 1 must start and end inside the outline', element })
      const crossing: Hole = {
        ...withBridge({ to: [1e9, 400], ramp: 1e9 }),
        outline: [
          [0, 0],
          [400, 1200],
          [400, 0],
          [0, 1200],
        ],
      }
      expect(holeChecks(crossing)).toContainEqual({ level: 'error', message: 'item 1 must start and end inside the outline', element })
    })

    it('refuses more than 24 items on a hole', () => {
      const many: Hole = { ...base, items: Array.from({ length: 25 }, () => ({ bridge })) }
      expect(holeChecks(many).map(c => c.message)).toContain('a hole can have at most 24 items')
      expect(holeChecks({ ...many, items: many.items?.slice(0, 24) }).map(c => c.message)).not.toContain('a hole can have at most 24 items')
    })

    it('warns when an end has no room to roll on or off', () => {
      expect(itemChecks(withBridge({ to: [200, 20] }))).toContainEqual({
        level: 'warning',
        message: 'Bridge needs room to roll on and off at both ends',
        element,
      })
      const walled = withBridge(
        {},
        {
          walls: [
            {
              points: [
                [100, 360],
                [300, 360],
              ],
            },
          ],
        },
      )
      expect(itemChecks(walled).map(c => c.message)).toEqual(['Bridge needs room to roll on and off at both ends'])
    })

    it('warns about a deck past the outline or under the ground', () => {
      expect(itemChecks(withBridge({ width: 500 })).map(c => c.message)).toContain('Bridge reaches past the outline')
      const hill = withBridge({}, { slopes: [{ radial: { center: [200, 650], radius: 150, strength: 8000 } }] })
      expect(itemChecks(hill).map(c => c.message)).toEqual(['Ground comes up through the bridge'])
    })

    it('refuses a cup under a bridge', () => {
      expect(itemChecks(withBridge({}, { cup: { at: [200, 650], r: 54 } }))).toContainEqual({
        level: 'error',
        message: 'Cup is under a bridge',
        element,
      })
    })
  })

  describe('loops', () => {
    // A lane 800 x 1200: a 120 mm loop at y 600 has 600 mm of felt in front of it, and the default
    // track (200 mm, coming down 260 mm to the right) fits across
    const lane: Pt[] = [
      [0, 0],
      [800, 0],
      [800, 1200],
      [0, 1200],
    ]
    const withLoop = (radius = 120, hole: Partial<Hole> = {}, width?: number): Hole => ({
      ...base,
      outline: lane,
      tee: [200, 1100],
      ...hole,
      items: [{ loop: { at: [200, 600], dir: [0, -1], radius, width } }],
    })
    const element = { kind: 'item', index: 0 }
    const itemChecks = (hole: Hole) => holeChecks(hole).filter(c => c.element?.kind === 'item')

    it('passes a loop with a run-up and room to roll out', () => {
      expect(itemChecks(withLoop())).toEqual([])
    })

    it('refuses a radius a putt cannot get round or a ball cannot ride', () => {
      expect(itemChecks(withLoop(300))).toEqual([{ level: 'error', message: 'item 1 radius must be between 80 and 200 mm', element }])
      expect(itemChecks(withLoop(40))).toEqual([{ level: 'error', message: 'item 1 radius must be between 80 and 200 mm', element }])
    })

    it('refuses a hostile loop: its foot off the felt, a huge radius', () => {
      const off: Hole = { ...withLoop(), items: [{ loop: { at: [1e9, 600], dir: [0, -1], radius: 120 } }] }
      expect(itemChecks(off)).toEqual([{ level: 'error', message: 'item 1 must stand inside the outline', element }])
      expect(itemChecks(withLoop(1e9))).toEqual([{ level: 'error', message: 'item 1 radius must be between 80 and 200 mm', element }])
    })

    // A tall lane for the widest way in: its funnel is 600 mm long
    const tall = (width: number, x = 200, walls: Hole['walls'] = []): Hole => ({
      ...base,
      outline: [
        [0, 0],
        [800, 0],
        [800, 2400],
        [0, 2400],
      ],
      walls,
      tee: [x, 2300],
      items: [{ loop: { at: [x, 1200], dir: [0, -1], radius: 120, width } }],
    })

    it('takes a way-in width from 100 to 300 mm, and refuses one outside it', () => {
      for (const width of [100, 200, 300]) expect(itemChecks(tall(width))).toEqual([])
      const bad = { level: 'error', message: 'item 1 width must be between 100 and 300 mm', element }
      expect(itemChecks(tall(99))).toEqual([bad])
      expect(itemChecks(tall(301))).toEqual([bad])
      expect(itemChecks(tall(Infinity))).toEqual([{ ...bad, message: 'item 1 has a non-finite number' }])
    })

    it('warns when a wide way in reaches past the outline, and refuses a wall through it', () => {
      expect(itemChecks(tall(100, 80))).toEqual([])
      expect(itemChecks(tall(300, 80))).toEqual([{ level: 'warning', message: 'Loop reaches past the outline', element }])
      // A wall across the funnel: a wide way in takes more room than the track does
      const across = [
        {
          points: [
            [100, 1700],
            [300, 1700],
          ] as Pt[],
        },
      ]
      expect(itemChecks(tall(300, 200, across))).toContainEqual({ level: 'error', message: 'Loop runs into a wall', element })
      expect(itemChecks(tall(100, 200, across)).map(c => c.message)).not.toContain('Loop runs into a wall')
      // A wall beside the track, past the lane it comes down on, is fine
      expect(
        itemChecks(
          tall(300, 200, [
            {
              points: [
                [600, 1100],
                [600, 1300],
              ],
            },
          ]),
        ),
      ).toEqual([])
    })

    it('warns without a straight run-up, and refuses a cup inside it', () => {
      const walled = withLoop(120, {
        walls: [
          {
            points: [
              [0, 1000],
              [400, 1000],
            ],
          },
        ],
      })
      expect(itemChecks(walled).map(c => c.message)).toEqual(['Loop needs a straight run-up in front of it'])
      expect(itemChecks(withLoop(120, { cup: { at: [150, 600], r: 54 } }))).toContainEqual({
        level: 'error',
        message: 'Cup is under a loop',
        element,
      })
    })
  })

  describe('zones', () => {
    const withZone = (to: [number, number], cup = base.cup): Hole => ({
      ...base,
      cup,
      items: [{ zone: { from: [200, 900], to, width: 200, surface: 'sand' } }],
    })
    const itemChecks = (hole: Hole) => holeChecks(hole).filter(c => c.element?.kind === 'item')

    it('lets the cup sit in a zone, and warns when one reaches past the outline', () => {
      expect(itemChecks(withZone([200, 400], { at: [200, 600], r: 54 }))).toEqual([])
      const wide: Hole = { ...base, items: [{ zone: { from: [200, 900], to: [200, 400], width: 600, surface: 'sand' } }] }
      expect(itemChecks(wide)).toEqual([
        { level: 'warning', message: 'Zone reaches past the outline', element: { kind: 'item', index: 0 } },
      ])
    })

    it('refuses a hostile zone: an end off the felt, a huge width', () => {
      const element = { kind: 'item', index: 0 }
      expect(itemChecks(withZone([200, 1e9]))).toEqual([
        { level: 'error', message: 'item 1 must start and end inside the outline', element },
      ])
      const wide: Hole = { ...base, items: [{ zone: { from: [200, 900], to: [200, 400], width: 1e9, surface: 'ice' } }] }
      expect(itemChecks(wide)).toEqual([{ level: 'error', message: 'item 1 width must be between 0 and 1000 mm', element }])
    })

    it('refuses a zone without a length or a width', () => {
      expect(itemChecks(withZone([200, 900])).map(c => c.message)).toEqual(['item 1 needs two different ends'])
    })
  })

  describe('tunnels', () => {
    const withTunnel = (to: [number, number], hole: Partial<Hole> = {}): Hole => ({
      ...base,
      ...hole,
      items: [{ tunnel: { from: [200, 900], to } }],
    })
    const itemChecks = (hole: Hole) => holeChecks(hole).filter(c => c.element?.kind === 'item')
    const element = { kind: 'item', index: 0 }

    it('passes a tunnel coming out on open felt', () => {
      expect(itemChecks(withTunnel([200, 500]))).toEqual([])
    })

    it('refuses an exit at its own mouth, and a cup on the tunnel', () => {
      expect(itemChecks(withTunnel([200, 950]))).toEqual([{ level: 'error', message: 'item 1 must come out away from its mouth', element }])
      expect(itemChecks(withTunnel([200, 500], { cup: { at: [200, 520], r: 54 } }))).toContainEqual({
        level: 'error',
        message: 'Cup is on a tunnel',
        element,
      })
    })

    it('refuses a hostile tunnel: an end off the felt', () => {
      expect(itemChecks(withTunnel([1e9, 1e9]))).toEqual([
        { level: 'error', message: 'item 1 must start and end inside the outline', element },
      ])
    })

    it('refuses an exit in a bumper or on another item', () => {
      const bumped = withTunnel([200, 500], { bumpers: [{ at: [220, 520], r: 40 }] })
      expect(itemChecks(bumped)).toContainEqual({ level: 'error', message: 'Tunnel comes out in a bumper', element })
      const bridged: Hole = {
        ...base,
        items: [
          { tunnel: { from: [200, 900], to: [200, 500] } },
          { bridge: { from: [200, 700], to: [200, 300], width: 120, height: 100, ramp: 150, rails: true } },
        ],
      }
      expect(itemChecks(bridged)).toContainEqual({ level: 'error', message: 'Tunnel comes out on another item', element })
    })

    it('refuses an exit on or against a wall', () => {
      const walled = withTunnel([200, 500], {
        walls: [
          {
            points: [
              [100, 500],
              [300, 500],
            ],
          },
        ],
      })
      expect(itemChecks(walled)).toEqual([{ level: 'error', message: 'Tunnel comes out in a wall', element }])
      // 20 mm wall: its half thickness plus the ball is not enough room at 12 mm, enough at 40 mm
      expect(itemChecks({ ...walled, items: [{ tunnel: { from: [200, 900], to: [200, 520] } }] }).map(c => c.message)).toEqual([
        'Tunnel comes out in a wall',
      ])
      expect(itemChecks({ ...walled, items: [{ tunnel: { from: [200, 900], to: [200, 560] } }] })).toEqual([])
    })
  })
})
