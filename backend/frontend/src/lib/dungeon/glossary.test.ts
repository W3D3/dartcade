import { describe, expect, it } from 'vitest'
import { ARTIFACT_IDS, ARTIFACTS } from '$shared/dungeon/content/artifacts'
import { CLASS_IDS, CLASSES } from '$shared/dungeon/content/classes'
import { ENEMIES, intentsOf } from '$shared/dungeon/content/enemies'
import { EVENTS } from '$shared/dungeon/content/events'
import { STUN_STREAK } from '$shared/dungeon/clock'
import { DEFENCE_FACTOR } from '$shared/dungeon/defence'
import { DUNGEON_RULES } from '$shared/dungeon/rules'
import {
  artifactEntry,
  classEntry,
  DEFENCE_TERM,
  EFFECT_TERM,
  highlight,
  intentEntry,
  INTENT_TERM,
  RING_TERM,
  ROOM_TERM,
  termEntry,
  TERMS,
  UNTOOLTIPPED,
  type TermId,
} from './glossary'

const ids = (m: Record<string, TermId>) => Object.values(m)

describe('glossary coverage', () => {
  it('every engine effect, intent kind, room, ring and defence names a term that has text', () => {
    for (const id of [
      ...ids(EFFECT_TERM),
      ...ids(INTENT_TERM),
      ...ids(ROOM_TERM),
      ...ids(RING_TERM),
      ...ids(DEFENCE_TERM),
      'pierce' as const,
    ]) {
      expect(TERMS, id).toHaveProperty(id)
      const e = termEntry(id)
      expect(e.title.length).toBeGreaterThan(0)
      expect(e.text.length).toBeGreaterThan(10)
    }
  })

  it('every intent flag the content uses has a term (pierce), and no enemy intent kind is unknown', () => {
    const intents = Object.values(ENEMIES).flatMap(e => intentsOf(e.pattern))
    for (const i of intents) expect(INTENT_TERM).toHaveProperty(i.kind)
    expect(intents.some(i => i.kind === 'attack' && i.pierce)).toBe(true)
    // every kind the content really uses
    expect(new Set(intents.map(i => i.kind))).toEqual(new Set(Object.keys(INTENT_TERM)))
  })

  it('every class and artifact has a tooltip with its own words', () => {
    for (const id of CLASS_IDS) expect(classEntry(id).text).toContain(ARTIFACTS[CLASSES[id].artifact].description)
    for (const id of ARTIFACT_IDS) expect(artifactEntry(id).title.length).toBeGreaterThan(0)
  })

  it('what is left out on purpose says why, and no term is also left out', () => {
    for (const [key, why] of Object.entries(UNTOOLTIPPED)) {
      expect(why.length).toBeGreaterThan(10)
      expect(TERMS).not.toHaveProperty(key)
    }
    const kinds = new Set(Object.values(EVENTS).flatMap(e => e.decisions.flatMap(d => d.outcomes.map(o => `outcome.${o.kind}`))))
    for (const k of kinds) expect(UNTOOLTIPPED, k).toHaveProperty(k)
  })
})

describe('glossary text reads live values', () => {
  it('Chill and the defences quote the engine constants', () => {
    expect(termEntry('chill').text).toContain(`${Math.round(DUNGEON_RULES.chill * 100)}%`)
    expect(termEntry('weak', { spots: 'doubles' }).text).toContain(`x${DEFENCE_FACTOR.weakness}`)
    expect(termEntry('resist').text).toContain(`x${DEFENCE_FACTOR.resist}`)
  })

  it('the clock quotes the stun streak and the weakness, and counts down what is left', () => {
    expect(termEntry('clock').text).toContain(`${STUN_STREAK} hits on it in a row`)
    expect(termEntry('clock').text).toContain(`x${DEFENCE_FACTOR.weakness}`)
    expect(termEntry('clock', { value: 4, left: 1 }).text).toMatch(/^It stands on 4\..*1 to go/)
    expect(termEntry('stunned', { next: 'Midnight Chime' }).text).toContain('(Midnight Chime)')
  })

  it('the intent shows its name, damage, and what a wind-up announces', () => {
    const base = { id: 'x', fx: 'x', pierce: false, then: null }
    const slam = { id: 'wardenSlam', name: 'Warden Slam', value: 25 }
    const gather = intentEntry({ ...base, kind: 'none', name: 'Gather Power', value: null, then: slam })
    expect(gather.title).toBe('Gather Power')
    expect(gather.text).toContain('Warden Slam for 25')
    const ghost = intentEntry({ ...base, kind: 'attack', name: 'Soul Touch', value: 8, pierce: true })
    expect(ghost.kicker).toBe('Pierce')
    expect(ghost.text).toContain('8')
    expect(ghost.text).toContain('ignores Block')
    expect(intentEntry({ ...base, kind: 'block', name: 'Stone Skin', value: 40 }).text).toContain('40 Block')
  })

  it('names only what the run’s own intent says, so an admin’s renamed or retargeted enemy shows as it is', () => {
    const wolves = {
      id: 'summonSkeleton',
      fx: 'summonSkeleton',
      pierce: false,
      then: null,
      kind: 'summon',
      name: 'Call the Wolves',
      value: null,
    } as const
    const e = intentEntry(wolves)
    expect(e.title).toBe('Call the Wolves')
    expect(e.text).not.toMatch(/skeleton/i)
    const jab = intentEntry({ ...wolves, kind: 'none', id: 'gatherPower', name: 'Howl', then: { id: 'x', name: 'Moon Bite', value: 31 } })
    expect(jab.text).toContain('Moon Bite for 31')
  })

  it('Block names the class carry only when there is one', () => {
    expect(termEntry('block', { carry: 0.5 }).text).toContain('50%')
    expect(termEntry('block', { carry: 0 }).text).toContain('lost')
  })

  it('highlights the terms that have an entry', () => {
    const parts = highlight('Block soaks it. Pierce ignores Block.')
    expect(parts.filter(p => p.keyword).map(p => p.text)).toEqual(['Block', 'Pierce', 'Block'])
  })
})
