import { describe, expect, it } from 'vitest'
import { ARTIFACTS } from './artifacts.js'
import type { ArtifactDef } from './artifactRules.js'
import { artifactsDiff, checkArtifacts, issueText, resolveContent } from './overrides.js'

const charm: ArtifactDef = {
  name: 'Lucky Charm',
  rarity: 'uncommon',
  trigger: 'On each dart',
  sprite: 'pinCushion',
  art: 'magic-charm',
  rules: [{ hook: 'onDart', when: [{ kind: 'dart', n: 1 }, { kind: 'scoring' }], effects: [{ effect: 'base_add', value: 20 }] }],
}
const issues = (doc: unknown) => checkArtifacts(doc).issues.map(issueText).join('\n')

describe('the artifacts document', () => {
  it('accepts a new artifact and overrides of every built-in one, class artifacts included', () => {
    expect(issues({ artifacts: { charm, ...ARTIFACTS } })).toBe('')
  })

  it.each([
    [{ ...charm, rarity: 'class' }, 'Only the classes’ own artifacts are class artifacts'],
    [
      { ...charm, rules: [{ hook: 'afterVisit', when: [{ kind: 'scoring' }], effects: [{ effect: 'damage', value: 5 }] }] },
      'After the visit there is no dart to test',
    ],
    [
      { ...charm, rules: [{ hook: 'afterVisit', when: [], effects: [{ effect: 'damage', value: { from: 'numberHit' } }] }] },
      'After the visit only your block can be read',
    ],
    [{ ...charm, rules: [{ hook: 'onDart', when: [], effects: [{ effect: 'mult_mul', value: 50 }] }] }, 'mult_mul must be 0 to 10'],
    [{ ...charm, rules: [{ hook: 'onDart', when: [], effects: [] }] }, 'At least one effect'],
    [
      { ...charm, rules: [{ hook: 'onDart', when: [{ kind: 'rings', rings: [] }], effects: [{ effect: 'block', value: 5 }] }] },
      'Pick a ring',
    ],
    [{ ...charm, art: 'Not A Slug' }, 'An art library slug'],
    [{ ...charm, sprite: 'dragon' }, 'artifacts.charm.sprite'],
  ])('refuses %j', (bad, message) => expect(issues({ artifacts: { charm: bad } })).toContain(message))

  it('keeps a class artifact a class one, and refuses an id of another kind', () => {
    expect(issues({ artifacts: { towerShield: { ...ARTIFACTS.towerShield, rarity: 'rare' } } })).toContain(
      'A class artifact stays a class artifact',
    )
    expect(issues({ artifacts: { slime: charm } })).toContain('Another kind of content has this id')
  })

  it('merges over the code artifacts by id and lists what changed', () => {
    const doc = { artifacts: { charm, tinderbox: { ...ARTIFACTS.tinderbox, name: 'Firestarter' } } }
    const c = resolveContent({ artifacts: doc })
    expect(c.artifacts.tinderbox.name).toBe('Firestarter')
    expect(c.artifacts.charm).toEqual(charm)
    expect(c.artifacts.bomb).toEqual(ARTIFACTS.bomb)
    expect(artifactsDiff(doc)).toEqual({ changed: ['tinderbox'], added: ['charm'] })
  })
})
