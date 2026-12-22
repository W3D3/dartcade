import { describe, expect, it } from 'vitest'
import { SPRITES, type Sprite } from './sprites'
import { distanceLabel, mapLayout, sceneOf, spriteRects, voteMarkers, voteOf } from './view'
import type { DungeonGame } from '$lib/api/game-ws'

const map: DungeonGame['map'] = {
  lanes: 5,
  floors: [
    [{ lane: 2, type: 'fight' }],
    [
      { lane: 1, type: 'elite' },
      { lane: 3, type: 'rest' },
    ],
    [{ lane: 2, type: 'boss' }],
  ],
}
const hero = (seat: number, hp = 80) => ({ seat, classId: 'archer', healSegment: null, hp, maxHp: 80, block: 0, artifacts: [] })

describe('spriteRects', () => {
  const dot: Sprite = { w: 3, h: 3, palette: ['#111111', '#222222'], rows: ['...', '.01', '...'] }
  it('merges a row into runs and leaves transparent pixels out', () => {
    expect(spriteRects(dot)).toEqual([
      { x: 1, y: 1, w: 1, h: 1, fill: '#111111' },
      { x: 2, y: 1, w: 1, h: 1, fill: '#222222' },
    ])
  })
  it('outlines the silhouette one pixel wide, past the edge of the sprite too, never on a diagonal', () => {
    const spots = spriteRects(dot, '#ff0000')
      .filter(r => r.fill === '#ff0000')
      .flatMap(r => Array.from({ length: r.w }, (_, i) => `${r.x + i},${r.y}`))
    expect(spots.sort()).toEqual(['0,1', '1,0', '1,2', '2,0', '2,2', '3,1'])
  })
  it('every sprite reads only colours of its palette', () => {
    for (const s of Object.values(SPRITES)) {
      expect(s.rows).toHaveLength(s.h)
      for (const row of s.rows) expect(row).toHaveLength(s.w)
      for (const r of spriteRects(s)) expect(s.palette).toContain(r.fill)
    }
  })
})

describe('mapLayout', () => {
  it('places floor 1 at the bottom and the boss on top, and joins rooms one lane apart', () => {
    const { nodes, edges } = mapLayout({ map, path: [2], floor: 1, room: 2 })
    expect(nodes.map(n => [n.type, n.y, n.state])).toEqual([
      ['fight', 1, 'here'],
      ['elite', 0.5, 'next'],
      ['rest', 0.5, 'next'],
      ['boss', 0, 'ahead'],
    ])
    expect(edges.map(([a, b]) => `${a.type}>${b.type}`)).toEqual(['fight>elite', 'fight>rest', 'elite>boss', 'rest>boss'])
  })
  it('marks the path taken and the rooms passed by', () => {
    const { nodes } = mapLayout({ map, path: [2, 3, 2], floor: 3, room: 2 })
    expect(nodes.map(n => n.state)).toEqual(['taken', 'missed', 'taken', 'here'])
  })
})

describe('sceneOf', () => {
  it('names the screen: party in setup, boss for the boss fight, victory or defeat at the end', () => {
    expect(sceneOf({ phase: 'setup', battle: null, outcome: null })).toBe('party')
    expect(sceneOf({ phase: 'map', battle: null, outcome: null })).toBe('map')
    const battle = (room: 'fight' | 'boss') => ({ room, round: 1, target: null, enemies: [], lastEnemyTurn: null })
    expect(sceneOf({ phase: 'battle', battle: battle('fight'), outcome: null })).toBe('battle')
    expect(sceneOf({ phase: 'battle', battle: battle('boss'), outcome: null })).toBe('boss')
    expect(sceneOf({ phase: 'ended', battle: null, outcome: 'defeat' })).toBe('defeat')
    expect(sceneOf({ phase: 'ended', battle: null, outcome: null })).toBe('summary')
  })
})

describe('voteOf', () => {
  it('lists each way up with its voters and who leads, counting only living heroes', () => {
    const v = voteOf({ map, floor: 1, room: 2, votes: ['left', null, 'left'], heroes: [hero(0), hero(1), hero(2, 0)] })
    expect(v.voted).toBe(1)
    expect(v.voters).toBe(2)
    expect(v.sides.map(s => [s.side, s.room.type, s.voters, s.leading])).toEqual([
      ['left', 'elite', [0], true],
      ['right', 'rest', [], false],
    ])
  })
})

describe('voteMarkers', () => {
  const heroes = [hero(0), hero(1), hero(2, 0)].map(h => ({ ...h, classId: ['archer', 'mage', 'brawler'][h.seat] }))
  it('is one per living hero who threw, in class colours', () => {
    const m = voteMarkers({ heroes, voteDarts: [{ x: -0.5, y: 0, dist: 0.5 }, null, { x: 0.5, y: 0, dist: 0.5 }] })
    expect(m.map(x => x.seat)).toEqual([0])
  })
  it('nudges overlapping markers apart, keeping both', () => {
    const at = { x: 0.3, y: 0.3, dist: 0.42 }
    const [a, b] = voteMarkers({ heroes, voteDarts: [at, at, null] })
    expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThanOrEqual(0.19 - 1e-9)
    expect(a.x).toBeLessThan(b.x) // the later seat to the right
  })
  it('leaves clear markers where they landed', () => {
    const [a] = voteMarkers({ heroes, voteDarts: [{ x: 0.3, y: -0.1, dist: 0.3 }, null, null] })
    expect([a.x, a.y]).toEqual([0.3, -0.1])
  })
})

describe('distanceLabel', () => {
  it('says millimetres, or the bullseye', () => {
    expect(distanceLabel(0.5)).toBe('85 mm from the bull')
    expect(distanceLabel(0.01)).toBe('on the bullseye')
  })
})
