// What every Dungeon content page shares (#/admin/dungeon/<part>), a prototyping tool: the form's
// document, its problems (the shared schema, so the page and the server agree), and the calls that save
// it (new runs play it at once), simulate it unsaved and play the saved set.
import { api } from '$lib/api'
import type { components } from '$lib/api/schema'
import { issueText, type Checked, type ContentPart, type PartDoc } from '$shared/dungeon/content/overrides.js'

type Schemas = components['schemas']
type ErrorResponse = Schemas['ErrorResponse']
export type ContentState = Schemas['DungeonContentState']
export type Simulation = Schemas['DungeonSimulation']
export type SimOptions = Omit<Schemas['DungeonSimulateRequest'], 'drafts'>
export type PlayOptions = Schemas['DungeonPlayRequest']

/** One change the form makes against the code, as the diff card lists it. */
export type Change = { id: string; kind: 'changed' | 'added'; before: string | null; after: string }

export const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)
export const without = <T>(r: Record<string, T>, id: string): Record<string, T> =>
  Object.fromEntries(Object.entries(r).filter(([k]) => k !== id))
/** A deep copy without Svelte's proxies, typed as what went in. */
export function clone<T>(x: T): T
export function clone(x: unknown): unknown {
  return structuredClone($state.snapshot(x))
}

/** A page's document and its calls; a page's model extends it with what that page edits. Members are arrow functions, so they stay bound as handlers. */
export class ContentDoc<P extends ContentPart> {
  server = $state<ContentState | null>(null)
  draft: PartDoc[P]
  message = $state('')
  busy = $state(false)
  readonly problems: string[]
  readonly #path: { params: { path: { part: P } } }

  constructor(
    readonly part: P,
    readonly empty: PartDoc[P],
    readonly check: (doc: unknown) => Checked<PartDoc[P]>,
  ) {
    this.#path = { params: { path: { part } } }
    this.draft = $state(clone(empty))
    this.problems = $derived(check(this.draft).issues.map(issueText))
  }

  /** The form differs from what is saved (and played). */
  get dirty(): boolean {
    return this.server !== null && !same(this.draft, this.check(this.server.saved).doc ?? this.empty)
  }

  // Every request goes through here: one at a time, its error shown as the message
  #run = async <T>(label: string, fn: () => Promise<{ data?: T; error?: ErrorResponse }>): Promise<T | null> => {
    this.busy = true
    this.message = ''
    try {
      const r = await fn()
      if (r.data !== undefined) return r.data
      const listed = r.error?.details?.length ? `: ${r.error.details.map(issueText).join('; ')}` : ''
      this.message = `${label} failed${r.error ? ` (${r.error.error}${listed})` : ''}`
      return null
    } catch {
      this.message = `${label} failed (no connection)`
      return null
    } finally {
      this.busy = false
    }
  }

  // The saved document as the form's: the server checked it, so a stored one it no longer accepts reads as empty
  #take = (s: ContentState | null) => {
    if (!s) return
    this.server = s
    this.draft = clone(this.check(s.saved).doc ?? this.empty)
  }

  /** The form back to the code's content; Save makes it what runs play. */
  resetToDefault = () => {
    this.draft = clone(this.empty)
  }

  exportJson = (): string => JSON.stringify($state.snapshot(this.draft), null, 2)

  /** Replaces the form with a JSON document; returns its problems (nothing changes when there are any). */
  importJson = (text: string): string[] => {
    let doc: unknown
    try {
      doc = JSON.parse(text)
    } catch {
      return ['Not JSON']
    }
    const r = this.check(doc)
    if (r.doc) this.draft = r.doc
    return r.issues.map(issueText)
  }

  load = async () => this.#take(await this.#run('Loading', () => api.GET('/api/admin/dungeon/content/{part}', this.#path)))

  save = async () =>
    this.#take(
      await this.#run('Saving', () => api.PUT('/api/admin/dungeon/content/{part}', { ...this.#path, body: $state.snapshot(this.draft) })),
    )

  /** Bot runs on the form as it is, saved or not. */
  simulate = (o: SimOptions) =>
    this.#run('Simulating', () =>
      api.POST('/api/admin/dungeon/simulate', { body: { ...o, drafts: { [this.part]: $state.snapshot(this.draft) } } }),
    )

  /** Starts a run with the saved content; returns its session id. */
  play = async (o: PlayOptions) => (await this.#run('Starting', () => api.POST('/api/admin/dungeon/play', { body: o })))?.sessionId ?? null
}
