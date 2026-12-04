// The segments page's model (#/admin/dungeon/segments): the shared content doc (doc.svelte.ts) plus what
// the page edits on it, the items and the board a run starts with, and what it changes against the code.
import { EMPTY_SEGMENTS, checkSegments, segmentsDiff } from '$shared/dungeon/content/overrides.js'
import { SEGMENT_ITEMS, describeItem, isSegmentItemId, type SegmentItemDef } from '$shared/dungeon/content/segmentItems.js'
import { ContentDoc, clone, same, without } from './doc.svelte'

export type { ContentState, PlayOptions, SimOptions, Simulation } from './doc.svelte'

/** One change the form makes against the code, as the diff card lists it. */
export type Change = { id: string; kind: 'changed' | 'added'; before: string | null; after: string }

export class SegmentsEditor extends ContentDoc<'segments'> {
  readonly items: Record<string, SegmentItemDef>

  constructor() {
    super('segments', EMPTY_SEGMENTS, checkSegments)
    this.items = $derived({ ...SEGMENT_ITEMS, ...this.draft.items })
  }

  get changes(): Change[] {
    const d = segmentsDiff(this.draft)
    return [...d.changed, ...d.added].map(id => ({
      id,
      kind: isSegmentItemId(id) ? 'changed' : 'added',
      before: isSegmentItemId(id) ? `${SEGMENT_ITEMS[id].name}: ${describeItem(SEGMENT_ITEMS[id])}` : null,
      after: `${this.draft.items[id].name}: ${describeItem(this.draft.items[id])}`,
    }))
  }

  /** The item on a number at a run's start, or null. */
  boardItem = (number: number): string | null => this.draft.board.find(p => p.number === number)?.item ?? null

  setBoard = (number: number, item: string | null) => {
    const rest = this.draft.board.filter(p => p.number !== number)
    this.draft.board = item === null ? rest : [...rest, { number, item }].sort((a, b) => a.number - b.number)
  }

  /** Changes an item; one changed back to its built-in self stops being an override. */
  setItem = (id: string, def: SegmentItemDef) => {
    this.draft.items =
      isSegmentItemId(id) && same(def, SEGMENT_ITEMS[id]) ? without(this.draft.items, id) : { ...this.draft.items, [id]: def }
  }

  /** A new item (or a copy of `from`), its id free in the form; returns the id. */
  addItem = (from?: string): string => {
    const base = from ?? 'newItem'
    let n = 1
    while (Object.hasOwn(this.items, `${base}${n}`)) n++
    const id = `${base}${n}`
    const source = from ? this.items[from] : null
    this.draft.items[id] = source
      ? { ...clone(source), name: `${source.name} copy`.slice(0, 40) }
      : { name: 'New item', rarity: 'common', rings: [], effects: [{ effect: 'base_add', value: 10 }] }
    return id
  }

  /** A new item is deleted (and taken off the board); a built-in one goes back to the code's. */
  removeItem = (id: string) => {
    this.draft.items = without(this.draft.items, id)
    if (!isSegmentItemId(id)) this.draft.board = this.draft.board.filter(p => p.item !== id)
  }
}
