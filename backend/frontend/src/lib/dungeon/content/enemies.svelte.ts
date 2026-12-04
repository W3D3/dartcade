// The enemies page's model (#/admin/dungeon/enemies): the shared content doc (doc.svelte.ts) plus the
// enemies it edits and what it changes against the code.
import { CODE_ENEMIES, EMPTY_ENEMIES, checkEnemies, enemiesDiff } from '$shared/dungeon/content/overrides.js'
import type { EnemyDef } from '$shared/dungeon/content/types.js'
import { ContentDoc, clone, same, without } from './doc.svelte'
import { enemySummary } from './enemyText'

export type Change = { id: string; kind: 'changed' | 'added'; before: string | null; after: string }

const isCode = (id: string) => Object.hasOwn(CODE_ENEMIES, id)

export class EnemiesEditor extends ContentDoc<'enemies'> {
  readonly enemies: Record<string, EnemyDef>

  constructor() {
    super('enemies', EMPTY_ENEMIES, checkEnemies)
    this.enemies = $derived({ ...CODE_ENEMIES, ...this.draft.enemies })
  }

  get changes(): Change[] {
    const d = enemiesDiff(this.draft)
    return [...d.changed, ...d.added].map(id => ({
      id,
      kind: isCode(id) ? 'changed' : 'added',
      before: isCode(id) ? enemySummary(CODE_ENEMIES[id]) : null,
      after: enemySummary(this.draft.enemies[id]),
    }))
  }

  /** Changes an enemy; one changed back to its built-in self stops being an override. */
  setEnemy = (id: string, def: EnemyDef) => {
    this.draft.enemies = isCode(id) && same(def, CODE_ENEMIES[id]) ? without(this.draft.enemies, id) : { ...this.draft.enemies, [id]: def }
  }

  /** A new enemy (or a copy of `from`), its id free in the form; returns the id. */
  addEnemy = (from?: string): string => {
    const base = from ?? 'newEnemy'
    let n = 1
    while (Object.hasOwn(this.enemies, `${base}${n}`)) n++
    const id = `${base}${n}`
    const source = from ? this.enemies[from] : null
    this.draft.enemies[id] = source
      ? { ...clone(source), name: `${source.name} copy`.slice(0, 40) }
      : {
          name: 'New enemy',
          rarity: 'common',
          hp: 100,
          sprite: 'slime',
          pattern: [{ kind: 'attack', id: `${id}Hit`, name: 'Hit', value: 8 }],
          defences: { weak: [], resist: [], immune: [] },
          note: '',
          appears: [{ room: 'fight', from: 1, weight: 1 }],
        }
    return id
  }

  /** A new enemy is deleted; a built-in one goes back to the code's. */
  removeEnemy = (id: string) => {
    this.draft.enemies = without(this.draft.enemies, id)
  }
}
