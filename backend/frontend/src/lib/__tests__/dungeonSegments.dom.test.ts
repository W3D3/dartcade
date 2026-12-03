import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushSync, mount, unmount } from 'svelte'

const calls: { method: string; path: string; body?: unknown }[] = []
const state = (saved: unknown = null) => ({
  part: 'segments',
  saved,
  problems: [],
  savedBy: saved ? 'Admin' : null,
  savedAt: saved ? new Date().toISOString() : null,
})
vi.mock('$lib/api', () => ({
  api: {
    GET: vi.fn((path: string) => (calls.push({ method: 'GET', path }), Promise.resolve({ data: state() }))),
    PUT: vi.fn(
      (path: string, o: { body: unknown }) => (calls.push({ method: 'PUT', path, body: o.body }), Promise.resolve({ data: state(o.body) })),
    ),
    POST: vi.fn((path: string) => (calls.push({ method: 'POST', path }), Promise.resolve({ data: state() }))),
  },
}))

const { createSegmentsEditor } = await import('$lib/dungeon/content/segments.svelte')
const ContentToolbar = (await import('$lib/components/dungeon/content/ContentToolbar.svelte')).default
const ItemEditor = (await import('$lib/components/dungeon/content/ItemEditor.svelte')).default
const SegmentBoard = (await import('$lib/components/dungeon/content/SegmentBoard.svelte')).default

describe('the segments page', () => {
  let target: HTMLElement
  let apps: ReturnType<typeof mount>[]
  let ed: ReturnType<typeof createSegmentsEditor>
  const $ = (sel: string) => target.querySelector<HTMLElement>(sel)!
  const field = (sel: string) => target.querySelector<HTMLInputElement | HTMLSelectElement>(sel)!
  const button = (name: string) => [...target.querySelectorAll('button')].find(b => b.textContent.trim().startsWith(name))!
  const type = (el: HTMLInputElement | HTMLSelectElement, value: string, event = 'input') => {
    el.value = value
    el.dispatchEvent(new Event(event, { bubbles: true }))
    flushSync()
  }

  beforeEach(async () => {
    calls.length = 0
    target = document.createElement('div')
    document.body.append(target)
    ed = createSegmentsEditor()
    const props = (extra: object = {}) => ({ props: { ed, ...extra }, target })
    apps = [
      mount(ContentToolbar, {
        target,
        props: {
          part: 'segments',
          get server() {
            return ed.server
          },
          get dirty() {
            return ed.dirty
          },
          get busy() {
            return ed.busy
          },
          get problems() {
            return ed.problems
          },
          get message() {
            return ed.message
          },
          onsave: ed.save,
          onreset: ed.resetToDefault,
          exportJson: ed.exportJson,
          onimport: ed.importJson,
        },
      }),
      mount(SegmentBoard, props()),
      mount(ItemEditor, props()),
    ]
    await ed.load()
    flushSync()
  })
  afterEach(() => {
    for (const a of apps) void unmount(a)
    target.remove()
  })

  it('loads the built-in content with nothing to save', () => {
    expect($('[data-testid="content-status"]').textContent).toContain('Nothing saved: runs play the built-in content')
    expect(button('Save').disabled).toBe(true)
    expect($('[data-testid="item-text"]').textContent).toBe('Whetstone Rune: Hits here: +10 damage.')
  })

  it('edits an item, renders its text, and saves it', async () => {
    type(field('[aria-label="Effect 1 value"]'), '25')
    expect($('[data-testid="item-text"]').textContent).toBe('Whetstone Rune: Hits here: +25 damage.')
    expect(ed.changes).toEqual([
      {
        id: 'whetstoneRune',
        kind: 'changed',
        before: 'Whetstone Rune: Hits here: +10 damage.',
        after: 'Whetstone Rune: Hits here: +25 damage.',
      },
    ])
    button('Save').click()
    await vi.waitFor(() => expect(calls.at(-1)?.method).toBe('PUT'))
    expect(calls.at(-1)?.body).toEqual({
      items: { whetstoneRune: { name: 'Whetstone Rune', rarity: 'common', rings: [], effects: [{ effect: 'base_add', value: 25 }] } },
      board: [],
    })
  })

  it('shows a value out of bounds and will not save it', () => {
    type(field('[aria-label="Effect 1"]'), 'mult_mul', 'change')
    type(field('[aria-label="Effect 1 value"]'), '50')
    expect(target.textContent).toContain('items.whetstoneRune.effects.0.value: mult_mul must be 0 to 10')
    expect(button('Save').disabled).toBe(true)
    expect(button('Simulate')).toBeUndefined()
  })

  it('puts an item on the clicked number and says what a dart there does', () => {
    type(field('[data-testid="board-item"]'), 'stoneWall', 'change')
    expect(ed.draft.board).toEqual([{ number: 20, item: 'stoneWall' }])
    expect($('[data-testid="board-effect"]').textContent).toBe('Hits here: 10 block.')
    button('Reset to default').click()
    flushSync()
    expect(ed.draft).toEqual({ items: {}, board: [] })
    expect($('[data-testid="board-effect"]').textContent).toContain('does its board score')
  })

  it('imports a JSON document and refuses a broken one', () => {
    expect(ed.importJson('{"items":{},"board":[{"number":7,"item":"nope"}]}')).toEqual(['board.0.item: No item nope'])
    expect(ed.importJson('{"items":{},"board":[{"number":7,"item":"whetstoneRune"}]}')).toEqual([])
    flushSync()
    expect(ed.draft.board).toEqual([{ number: 7, item: 'whetstoneRune' }])
    expect(button('Save').disabled).toBe(false)
  })
})
