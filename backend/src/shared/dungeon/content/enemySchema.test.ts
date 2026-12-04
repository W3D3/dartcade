import { describe, expect, it } from 'vitest'
import { CODE_ENEMIES, checkEnemies, enemiesDiff, issueText, resolveContent } from './overrides.js'
import type { EnemyDef } from './types.js'

const imp: EnemyDef = {
  name: 'Imp',
  rarity: 'common',
  hp: 50,
  sprite: 'slime',
  pattern: [
    { kind: 'attack', id: 'impBite', name: 'Bite', value: 6, fx: 'slimeSlam' },
    { kind: 'block', id: 'impCower', name: 'Cower', value: 10 },
  ],
  defences: { weak: [{ ring: 'double' }], resist: [{ number: 20 }], immune: [] },
  note: '',
  appears: [{ room: 'fight', from: 1, weight: 3 }],
}
const issues = (doc: unknown) => checkEnemies(doc).issues.map(issueText).join('\n')

describe('the enemies document', () => {
  it('accepts a new enemy and an override of a built-in one, rhythm and summons included', () => {
    const warden = { ...CODE_ENEMIES.dungeonWarden, hp: 450 }
    expect(issues({ enemies: { imp, dungeonWarden: warden } })).toBe('')
  })

  it.each([
    [{ ...imp, hp: 0 }, 'enemies.imp.hp'],
    [{ ...imp, sprite: 'dragon' }, 'enemies.imp.sprite'],
    [{ ...imp, pattern: [] }, 'At least one intent'],
    [{ ...imp, pattern: [{ kind: 'attack', id: 'x', name: 'X', value: 999 }] }, 'enemies.imp.pattern'],
    [
      { ...imp, pattern: [{ kind: 'summon', id: 'call', name: 'Call', enemy: 'dragon', hp: 0.5, cap: 1 }] },
      'Call summons dragon, which is no enemy',
    ],
    [{ ...imp, pattern: { regular: 1, moves: [], prep: imp.pattern, hard: imp.pattern } }, 'enemies.imp.pattern'],
    [{ ...imp, phases: [{ below: 1.5, weak: [], resist: [], immune: [] }] }, 'enemies.imp.phases.0.below'],
    [{ ...imp, defences: { ...imp.defences, weak: [{ number: 21 }] } }, 'A number is 1 to 20, or 25 for the bull'],
    [{ ...imp, appears: [{ room: 'shop', from: 1, weight: 1 }] }, 'enemies.imp.appears.0.room'],
  ])('refuses %j', (bad, message) => expect(issues({ enemies: { imp: bad } })).toContain(message))

  it('refuses an id another kind of content has', () =>
    expect(issues({ enemies: { tinderbox: imp } })).toContain('Another kind of content has this id'))

  it('merges over the code enemies by id and lists what changed', () => {
    const doc = { enemies: { imp, slime: { ...CODE_ENEMIES.slime, hp: 999 } } }
    const c = resolveContent({ enemies: doc })
    expect(c.enemies.slime.hp).toBe(999)
    expect(c.enemies.imp.sprite).toBe('slime')
    expect(c.enemies.skeleton).toEqual(CODE_ENEMIES.skeleton)
    expect(enemiesDiff(doc)).toEqual({ changed: ['slime'], added: ['imp'] })
  })
})
