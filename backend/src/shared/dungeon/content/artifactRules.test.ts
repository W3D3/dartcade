import { describe, expect, it } from 'vitest'
import type { Hit } from '../hit.js'
import { ARTIFACTS, OFFERED_IDS, isClassArtifact } from './artifacts.js'
import { artifactEntry, describeArtifact, type ArtifactDef } from './artifactRules.js'
import type { DartContext } from './types.js'

const S = (n: number): Hit => ({ number: n, ring: 'single', score: n })
const T = (n: number): Hit => ({ number: n, ring: 'treble', score: 3 * n })
const MISS: Hit = { number: 0, ring: 'miss', score: 0 }
const ctx = (visit: Hit[], over: Partial<DartContext> = {}): DartContext => ({
  hit: visit[visit.length - 1],
  index: visit.length - 1,
  visit,
  previous: visit.length > 1 ? visit[visit.length - 2] : null,
  dealt: [],
  target: { kind: 'slime', chilled: false, burn: 0 },
  others: 0,
  hero: { seat: 0, block: 0, healSegment: null },
  ...over,
})
const on = (def: ArtifactDef, c: DartContext) => artifactEntry(def).hooks.onDart?.(c) ?? []
const after = (def: ArtifactDef, c: DartContext, damage = 0) => artifactEntry(def).hooks.afterDart?.({ ...c, damage }) ?? []

describe('artifacts as rules', () => {
  it("Tower Shield's block is a quarter of the number hit, to the nearest 5, none when that is 0", () => {
    expect(on(ARTIFACTS.towerShield, ctx([S(20)]))).toEqual([
      { effect: 'block', value: 5 },
      { effect: 'base_add', value: 5 },
    ])
    expect(on(ARTIFACTS.towerShield, ctx([S(1)]))).toEqual([{ effect: 'base_add', value: 5 }])
    expect(on(ARTIFACTS.towerShield, ctx([MISS]))).toEqual([])
  })

  it('Piercing Sword doubles the third of three on one segment and repays the first two', () => {
    const visit = [T(20), T(20), T(20)]
    expect(on(ARTIFACTS.piercingSword, ctx(visit))).toEqual([{ effect: 'mult_mul', value: 2 }])
    expect(after(ARTIFACTS.piercingSword, ctx(visit, { dealt: [60, 60] }))).toEqual([{ effect: 'damage', value: 120 }])
    expect(on(ARTIFACTS.piercingSword, ctx([T(20), T(20), T(19)]))).toEqual([])
  })

  it('Spiked Buckler hits for your block after the visit, and not at all without block', () => {
    const fire = (block: number) =>
      artifactEntry(ARTIFACTS.spikedBuckler).hooks.afterVisit?.({ visit: [], hero: { seat: 0, block, healSegment: null } })
    expect(fire(12)).toEqual([{ effect: 'damage', value: 12 }])
    expect(fire(0)).toEqual([])
  })

  it('Bomb blasts the next enemy only when there is one; Prayer Beads fire on the Healer’s number', () => {
    expect(after(ARTIFACTS.bomb, ctx([T(20)], { others: 1 }))).toEqual([{ effect: 'damage', value: 10, second: true }])
    expect(after(ARTIFACTS.bomb, ctx([T(20)], { others: 0 }))).toEqual([])
    const healer = { seat: 0, block: 0, healSegment: 7 }
    expect(on(ARTIFACTS.prayerBeads, ctx([S(7)], { hero: healer }))).toEqual([
      { effect: 'heal', value: 5, party: true },
      { effect: 'mult_mul', value: 2 },
    ])
    expect(on(ARTIFACTS.prayerBeads, ctx([S(8)], { hero: healer }))).toEqual([])
  })

  it('a fixed negative value still applies (a curse); text is rendered from the rules unless written by hand', () => {
    const curse: ArtifactDef = {
      name: 'Curse',
      rarity: 'common',
      trigger: 'On a treble',
      sprite: 'pinCushion',
      rules: [{ hook: 'onDart', when: [{ kind: 'rings', rings: ['treble'] }], effects: [{ effect: 'base_add', value: -10 }] }],
    }
    expect(on(curse, ctx([T(20)]))).toEqual([{ effect: 'base_add', value: -10 }])
    expect(describeArtifact(curse)).toBe('A dart, when it is a treble: -10 damage.')
    expect(artifactEntry(curse).description).toBe(describeArtifact(curse))
    expect(artifactEntry(ARTIFACTS.magicRing).description).toBe('Darts in the bull deal x2 damage.')
    expect(describeArtifact(ARTIFACTS.magicRing)).toBe('A dart, when it is in the bull: x2 damage.')
  })

  it('class artifacts are never offered', () => {
    expect(OFFERED_IDS.filter(id => isClassArtifact(id))).toEqual([])
    expect(OFFERED_IDS).toContain('crystalBall')
    expect(OFFERED_IDS).not.toContain('huntersQuiver')
  })
})
