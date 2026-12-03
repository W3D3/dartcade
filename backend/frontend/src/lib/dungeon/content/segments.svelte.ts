// The segments page's model (#/admin/dungeon/segments), a prototyping tool: the form's document, its
// problems (the shared schema, so the page and the server agree), what it changes against the code,
// and the calls that save it (new runs play it at once), simulate it unsaved and play the saved set.
import { api } from '$lib/api'
import type { components } from '$lib/api/schema'
import { EMPTY_SEGMENTS, checkSegments, issueText, segmentsDiff, type SegmentsDoc } from '$shared/dungeon/content/overrides.js'
import { SEGMENT_ITEMS, describeItem, isSegmentItemId, type SegmentItemDef } from '$shared/dungeon/content/segmentItems.js'

type Schemas = components['schemas']
type ErrorResponse = Schemas['ErrorResponse']
export type ContentState = Schemas['DungeonContentState']
export type Simulation = Schemas['DungeonSimulation']
export type SimOptions = Omit<Schemas['DungeonSimulateRequest'], 'drafts'>
export type PlayOptions = Schemas['DungeonPlayRequest']

const PART = { params: { path: { part: 'segments' as const } } }
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)
const clone = <T>(x: T) => structuredClone($state.snapshot(x))
const without = <T>(r: Record<string, T>, id: string): Record<string, T> => Object.fromEntries(Object.entries(r).filter(([k]) => k !== id))

/** One change the form makes against the code, as the diff card lists it. */
export type Change = { id: string; kind: 'changed' | 'added'; before: string | null; after: string }

export function createSegmentsEditor() {
  let server = $state<ContentState | null>(null)
  let draft = $state<SegmentsDoc>(clone(EMPTY_SEGMENTS))
  let message = $state('')
  let busy = $state(false)

  const items = $derived<Record<string, SegmentItemDef>>({ ...SEGMENT_ITEMS, ...draft.items })
  const problems = $derived(checkSegments(draft).issues.map(issueText))

  // Every request goes through here: one at a time, its error shown as the message
  async function run<T>(label: string, fn: () => Promise<{ data?: T; error?: ErrorResponse }>): Promise<T | null> {
    busy = true
    message = ''
    try {
      const r = await fn()
      if (r.data !== undefined) return r.data
      const listed = r.error?.details?.length ? `: ${r.error.details.map(issueText).join('; ')}` : ''
      message = `${label} failed${r.error ? ` (${r.error.error}${listed})` : ''}`
      return null
    } catch {
      message = `${label} failed (no connection)`
      return null
    } finally {
      busy = false
    }
  }

  const take = (s: ContentState | null) => {
    if (!s) return
    server = s
    draft = clone(s.saved ?? EMPTY_SEGMENTS)
  }

  return {
    get server() {
      return server
    },
    get draft() {
      return draft
    },
    get items() {
      return items
    },
    get problems() {
      return problems
    },
    get message() {
      return message
    },
    get busy() {
      return busy
    },
    /** The form differs from what is saved (and played). */
    get dirty() {
      return server !== null && !same(draft, server.saved ?? EMPTY_SEGMENTS)
    },
    get changes(): Change[] {
      const d = segmentsDiff(draft)
      return [...d.changed, ...d.added].map(id => ({
        id,
        kind: isSegmentItemId(id) ? 'changed' : 'added',
        before: isSegmentItemId(id) ? `${SEGMENT_ITEMS[id].name}: ${describeItem(SEGMENT_ITEMS[id])}` : null,
        after: `${draft.items[id].name}: ${describeItem(draft.items[id])}`,
      }))
    },
    /** The item on a number at a run's start, or null. */
    boardItem: (number: number): string | null => draft.board.find(p => p.number === number)?.item ?? null,

    setBoard: (number: number, item: string | null) => {
      const rest = draft.board.filter(p => p.number !== number)
      draft.board = item === null ? rest : [...rest, { number, item }].sort((a, b) => a.number - b.number)
    },
    /** Changes an item; one changed back to its built-in self stops being an override. */
    setItem: (id: string, def: SegmentItemDef) => {
      draft.items = isSegmentItemId(id) && same(def, SEGMENT_ITEMS[id]) ? without(draft.items, id) : { ...draft.items, [id]: def }
    },
    /** A new item (or a copy of `from`), its id free in the form; returns the id. */
    addItem: (from?: string): string => {
      const base = from ?? 'newItem'
      let n = 1
      while (Object.hasOwn(items, `${base}${n}`)) n++
      const id = `${base}${n}`
      const source = from ? items[from] : null
      draft.items[id] = source
        ? { ...clone(source), name: `${source.name} copy`.slice(0, 40) }
        : { name: 'New item', rarity: 'common', rings: [], effects: [{ effect: 'base_add', value: 10 }] }
      return id
    },
    /** A new item is deleted (and taken off the board); a built-in one goes back to the code's. */
    removeItem: (id: string) => {
      draft.items = without(draft.items, id)
      if (!isSegmentItemId(id)) draft.board = draft.board.filter(p => p.item !== id)
    },
    /** The form back to the code's content; Save makes it what runs play. */
    resetToDefault: () => {
      draft = clone(EMPTY_SEGMENTS)
    },
    exportJson: (): string => JSON.stringify($state.snapshot(draft), null, 2),
    /** Replaces the form with a JSON document; returns its problems (nothing changes when there are any). */
    importJson: (text: string): string[] => {
      let doc: unknown
      try {
        doc = JSON.parse(text)
      } catch {
        return ['Not JSON']
      }
      const r = checkSegments(doc)
      if (r.doc) draft = r.doc
      return r.issues.map(issueText)
    },

    load: async () => take(await run('Loading', () => api.GET('/api/admin/dungeon/content/{part}', PART))),
    save: async () =>
      take(await run('Saving', () => api.PUT('/api/admin/dungeon/content/{part}', { ...PART, body: $state.snapshot(draft) }))),
    /** Bot runs on the form as it is, saved or not. */
    simulate: (o: SimOptions) =>
      run('Simulating', () => api.POST('/api/admin/dungeon/simulate', { body: { ...o, drafts: { segments: $state.snapshot(draft) } } })),
    /** Starts a run with the saved content; returns its session id. */
    play: async (o: PlayOptions) => (await run('Starting', () => api.POST('/api/admin/dungeon/play', { body: o })))?.sessionId ?? null,
  }
}

export type SegmentsEditor = ReturnType<typeof createSegmentsEditor>
