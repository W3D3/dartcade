import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushSync, mount, unmount } from 'svelte'
import { DUNGEON_RULES, attackDamage, enemyScale } from '$shared/dungeon/rules'

const calls: { method: string; path: string; body?: unknown }[] = []
const state = (saved: unknown = null) => ({
  part: 'enemies',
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

const { EnemiesEditor } = await import('$lib/dungeon/content/enemies.svelte')
const ContentToolbar = (await import('$lib/components/dungeon/content/ContentToolbar.svelte')).default
const EnemyEditor = (await import('$lib/components/dungeon/content/EnemyEditor.svelte')).default

describe('the enemies page', () => {
  let target: HTMLElement
  let apps: ReturnType<typeof mount>[]
  let ed: InstanceType<typeof EnemiesEditor>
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
    ed = new EnemiesEditor()
    apps = [
      mount(ContentToolbar, {
        target,
        props: {
          part: 'enemies',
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
      mount(EnemyEditor, { target, props: { ed } }),
    ]
    await ed.load()
    flushSync()
  })
  afterEach(() => {
    for (const a of apps) void unmount(a)
    target.remove()
  })

  it('lists the built-in enemies and previews the Slime round by round', () => {
    expect(target.textContent).toContain('Slime · Built-in')
    expect($('[data-testid="enemy-preview"]').textContent).toContain('Slime Slam')
    expect($('[data-testid="enemy-preview"]').textContent).toContain(
      `Attack ${attackDamage(8, enemyScale(1, 1, 'medium').power, false, DUNGEON_RULES)}`,
    )
    expect(button('Save').disabled).toBe(true)
  })

  it('edits and saves an override, listed against the built-in one', async () => {
    type(field('[aria-label="HP"]'), '120')
    expect(ed.changes).toEqual([expect.objectContaining({ id: 'slime', kind: 'changed', after: expect.stringContaining('Slime: 120 HP') })])
    button('Save').click()
    await vi.waitFor(() => expect(calls.at(-1)?.method).toBe('PUT'))
    expect(calls.at(-1)?.body).toMatchObject({ enemies: { slime: { hp: 120, sprite: 'slime' } } })
  })

  it("edits the Warden's rhythm, block and summon moves included", () => {
    button('Dungeon Warden').click()
    flushSync()
    expect(field('[aria-label="Pattern kind"]').value).toBe('rhythm')
    expect(field('[aria-label="Move 2 kind"]').value).toBe('block')
    expect(field('[aria-label="Move 3 summons"]').value).toBe('skeleton')
    type(field('[aria-label="Move 2 block"]'), '60')
    expect(ed.draft.enemies.dungeonWarden).toBeDefined()
    expect($('[data-testid="enemy-preview"]').textContent).toContain('Block 60')
  })

  it('shows a value out of bounds and will not save it', () => {
    type(field('[aria-label="Intent 1 damage"]'), '999')
    expect(target.textContent).toContain('enemies.slime.pattern')
    expect(button('Save').disabled).toBe(true)
  })
})
