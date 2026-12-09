// The Artifacts tab's model (#/admin/dungeon/artifacts): the shared content doc (doc.svelte.ts) plus the
// artifacts it edits and what it changes against the code. A class artifact can be retuned but stays its
// class's (never offered, never deleted).
import { ARTIFACTS, isClassArtifact } from '$shared/dungeon/content/artifacts.js'
import { describeArtifact, type ArtifactDef } from '$shared/dungeon/content/artifactRules.js'
import { EMPTY_ARTIFACTS, artifactsDiff, checkArtifacts } from '$shared/dungeon/content/overrides.js'
import { ContentDoc, clone, same, without, type Change } from './doc.svelte'

const CODE: Readonly<Record<string, ArtifactDef>> = ARTIFACTS
const isCode = (id: string) => Object.hasOwn(CODE, id)
const textOf = (a: ArtifactDef) => `${a.name}: ${a.text ?? describeArtifact(a)}`

export class ArtifactsEditor extends ContentDoc<'artifacts'> {
  readonly artifacts: Record<string, ArtifactDef>

  constructor() {
    super('artifacts', EMPTY_ARTIFACTS, checkArtifacts)
    this.artifacts = $derived({ ...ARTIFACTS, ...this.draft.artifacts })
  }

  get changes(): Change[] {
    const d = artifactsDiff(this.draft)
    return [...d.changed, ...d.added].map(id => ({
      id,
      kind: isCode(id) ? 'changed' : 'added',
      before: isCode(id) ? textOf(CODE[id]) : null,
      after: textOf(this.draft.artifacts[id]),
    }))
  }

  /** Whether what is saved has this artifact as the form has it, so Play it can hand it out. */
  savedAs = (id: string): boolean => {
    const saved = this.server && this.check(this.server.saved).doc
    const theirs = saved && Object.hasOwn(saved.artifacts, id) ? saved.artifacts[id] : isCode(id) ? CODE[id] : null
    return theirs !== null && same(theirs, this.artifacts[id])
  }

  /**
   * Changes an artifact; one changed back to its built-in self stops being an override. Retuned rules
   * drop the catalogue's text (it would describe the old numbers): the text is rendered from the rules
   * again, unless written by hand here.
   */
  setArtifact = (id: string, edited: ArtifactDef) => {
    const code = isCode(id) ? CODE[id] : null
    const stale = code !== null && edited.text === code.text && !same(edited.rules, code.rules)
    const { text: _, ...rendered } = edited
    const def = stale ? rendered : edited
    this.draft.artifacts = isCode(id) && same(def, CODE[id]) ? without(this.draft.artifacts, id) : { ...this.draft.artifacts, [id]: def }
  }

  /** A new artifact (or a copy of `from`, never a class one), its id free in the form; returns the id. */
  addArtifact = (from?: string): string => {
    const base = from ?? 'newArtifact'
    let n = 1
    while (Object.hasOwn(this.artifacts, `${base}${n}`)) n++
    const id = `${base}${n}`
    const source = from ? this.artifacts[from] : null
    this.draft.artifacts[id] = source
      ? { ...clone(source), name: `${source.name} copy`.slice(0, 40), rarity: source.rarity === 'class' ? 'rare' : source.rarity }
      : {
          name: 'New artifact',
          rarity: 'common',
          trigger: 'On each dart',
          sprite: 'pinCushion',
          rules: [{ hook: 'onDart', when: [{ kind: 'scoring' }], effects: [{ effect: 'base_add', value: 5 }] }],
        }
    return id
  }

  /** A new artifact is deleted; a built-in one (a class one too) goes back to the code's. */
  removeArtifact = (id: string) => {
    this.draft.artifacts = without(this.draft.artifacts, id)
  }

  isClass = (id: string): boolean => isClassArtifact(id, this.artifacts)
}
