import { describe, expect, it } from 'vitest'
import { SEGS } from '../board.js'
import { OFFERED_IDS, ARTIFACTS, isClassArtifact } from './content/artifacts.js'
import { artifactEntry } from './content/artifactRules.js'
import { CLASSES } from './content/classes.js'
import { ENEMIES, defencesAt, intentsOf, isEnemyId, isRhythm } from './content/enemies.js'
import { EVENTS } from './content/events.js'
import { ENCOUNTERS } from './content/rooms.js'
import { SEGMENT_ITEMS, itemEntry } from './content/segmentItems.js'
import type { ContentEntry, Defences } from './content/types.js'

const entries: [string, Record<string, ContentEntry>][] = [
  ['artifacts', Object.fromEntries(Object.entries(ARTIFACTS).map(([id, a]) => [id, artifactEntry(a)]))],
  ['segment items', Object.fromEntries(Object.entries(SEGMENT_ITEMS).map(([id, d]) => [id, itemEntry(d)]))],
]

describe('content registries', () => {
  it('every class starts with its own class artifact, which no treasure or shop offers', () => {
    for (const c of Object.values(CLASSES)) expect(ARTIFACTS[c.artifact].rarity).toBe('class')
    expect(new Set(Object.values(CLASSES).map(c => c.artifact)).size).toBe(Object.keys(CLASSES).length)
    expect(OFFERED_IDS.some(id => isClassArtifact(id))).toBe(false)
  })

  it.each(entries)('every one of the %s has a name, a description and a hook or a modifier', (_, table) => {
    for (const entry of Object.values(table)) {
      expect(entry.name.length).toBeGreaterThan(0)
      expect(entry.description.length).toBeGreaterThan(0)
      expect(Object.keys(entry.hooks).length + Object.keys(entry.modifiers ?? {}).length).toBeGreaterThan(0)
    }
  })

  it('no id is used by two kinds of content (the sprite table is keyed by id)', () => {
    const ids = [...Object.keys(ARTIFACTS), ...Object.keys(SEGMENT_ITEMS), ...Object.keys(CLASSES), ...Object.keys(ENEMIES)]
    expect(new Set(ids).size).toBe(ids.length)
  })

  it('every encounter names known enemies, and the boss room only the boss', () => {
    for (const bands of Object.values(ENCOUNTERS))
      for (const band of bands) for (const enc of band.pool) for (const id of enc) expect(ENEMIES).toHaveProperty(id)
    expect(ENCOUNTERS.boss.flatMap(b => b.pool.flat())).toEqual(['dungeonWarden'])
  })

  it('a summon names a known enemy, and a rhythm has a regular round and a hard hit that attacks', () => {
    for (const e of Object.values(ENEMIES)) {
      for (const i of intentsOf(e.pattern)) if (i.kind === 'summon') expect(isEnemyId(i.enemy), i.enemy).toBe(true)
      if (isRhythm(e.pattern)) {
        expect(e.pattern.regular).toBeGreaterThan(0)
        expect(e.pattern.hard.kind).toBe('attack')
      }
    }
  })

  it('every enemy attacks at some point and every event outcome names known items', () => {
    for (const e of Object.values(ENEMIES)) expect(intentsOf(e.pattern).some(i => i.kind === 'attack')).toBe(true)
    for (const ev of Object.values(EVENTS)) {
      expect(ev.decisions.length).toBeGreaterThanOrEqual(2)
      expect(ev.decisions.length).toBeLessThanOrEqual(4)
      for (const d of ev.decisions) for (const o of d.outcomes) if (o.kind === 'item') expect(SEGMENT_ITEMS).toHaveProperty(o.item)
    }
  })

  // Each enemy's base defences and boss phases, and a clock enemy's on every clock number
  const defenceSets = Object.entries(ENEMIES).flatMap(([id, e]): [string, Defences][] => [
    [id, e.defences],
    ...('phases' in e ? e.phases.map((p, i): [string, Defences] => [`${id} phase ${i + 2}`, p]) : []),
    ...('clock' in e
      ? SEGS.map((at): [string, Defences] => [
          `${id} clock ${at}`,
          defencesAt({ kind: id, hp: e.hp, maxHp: e.hp, clock: { at, streak: 0 } }),
        ])
      : []),
  ])
  const numbers = (spots: Defences['weak']) => spots.flatMap(s => ('number' in s ? [s.number] : []))
  const beside = (n: number) => [SEGS[(SEGS.indexOf(n) + 19) % 20], SEGS[(SEGS.indexOf(n) + 1) % 20]]

  it.each(defenceSets)('%s: immune numbers make a number beside them weak, so aiming between them pays', (_, d) => {
    const immune = numbers(d.immune)
    if (immune.length === 0) return
    expect(numbers(d.weak).some(n => !immune.includes(n) && immune.some(i => beside(i).includes(n)))).toBe(true)
  })

  it('the Clockmaster is an elite that never halves a single', () => {
    expect(ENCOUNTERS.elite.every(b => b.pool.some(enc => enc.join() === 'clockmaster'))).toBe(true)
    expect(defenceSets.filter(([id]) => id.startsWith('clockmaster')).every(([, d]) => d.resist.length === 0)).toBe(true)
  })

  it('no regular fight enemy resists singles (an elite or the boss may)', () => {
    const regular = new Set(ENCOUNTERS.fight.flatMap(b => b.pool.flat()))
    for (const [id, d] of defenceSets.filter(([id]) => regular.has(id.split(' ')[0])))
      expect(
        d.resist.some(s => 'ring' in s && s.ring === 'single'),
        id,
      ).toBe(false)
  })
})
