import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushSync, mount, unmount } from 'svelte'

const calls: { method: string; path: string; body?: unknown }[] = []
const state = (saved: unknown = null) => ({
  part: 'artifacts',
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
    POST: vi.fn(
      (path: string, o: { body: unknown }) => (calls.push({ method: 'POST', path, body: o.body }), Promise.resolve({ data: state() })),
    ),
  },
}))
// The art library, two images: the picker lists them, the preview shows the picked one
vi.mock('$lib/dungeon/art/library', async () => {
  const { writable } = await import('svelte/store')
  const art = (slug: string, name: string) => ({ slug, name, kind: 'gif', etag: 'e', width: 16, height: 16, createdAt: '', uses: [] })
  return {
    artLibrary: writable({ items: [art('magic-charm', 'Magic charm'), art('bomb', 'Bomb')], max: 10, loaded: true }),
    artUrl: (a: { slug: string }, form: string) => `/art/${a.slug}.${form}`,
    loadArtLibrary: () => Promise.resolve(true),
    ensureArtLibrary: () => Promise.resolve(true),
    uploadArt: () => Promise.resolve(null),
  }
})

const { ArtifactsEditor } = await import('$lib/dungeon/content/artifacts.svelte')
const ArtifactEditor = (await import('$lib/components/dungeon/content/ArtifactEditor.svelte')).default
const TestPanel = (await import('$lib/components/dungeon/content/TestPanel.svelte')).default

describe('the Artifacts tab', () => {
  let target: HTMLElement
  let apps: ReturnType<typeof mount>[]
  let ed: InstanceType<typeof ArtifactsEditor>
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
    ed = new ArtifactsEditor()
    apps = [
      mount(ArtifactEditor, { target, props: { ed } }),
      mount(TestPanel, {
        target,
        props: {
          busy: false,
          dirty: false,
          disabled: false,
          simulate: ed.simulate,
          play: ed.play,
          grant: { id: 'pinCushion', name: 'Pin Cushion', saved: true },
        },
      }),
    ]
    await ed.load()
    flushSync()
  })
  afterEach(() => {
    for (const a of apps) void unmount(a)
    target.remove()
  })

  it('lists every artifact, class ones marked, and shows the picked one with its catalogue text', () => {
    expect(target.textContent).toContain('Pin Cushion · Built-in')
    expect(target.textContent).toContain("Hunter's Quiver · Class")
    expect($('[data-testid="artifact-text"]').textContent).toBe('Each dart on the same segment as your previous dart deals +10 damage.')
  })

  it('locks a class artifact as its class’s', () => {
    button('Iron Knuckles').click()
    flushSync()
    expect($('[data-testid="class-flag"]').textContent).toContain('cannot be deleted')
    expect(target.querySelector('[aria-label="Rarity"]')).toBeNull()
    expect(button('Delete')).toBeUndefined()
  })

  it('edits a rule, renders the text from it, and saves the override', async () => {
    button('Crystal Ball').click()
    flushSync()
    type(field('[aria-label="Rule 1 effect 1 value"]'), '25')
    expect(ed.changes).toEqual([expect.objectContaining({ id: 'crystalBall', kind: 'changed' })])
    // The catalogue's line described +15: the text is rendered from the retuned rule now
    expect($('[data-testid="artifact-text"]').textContent).toBe('A dart, when it is your first dart and the dart scores: +25 damage.')
    await ed.save()
    expect(calls.at(-1)).toMatchObject({
      method: 'PUT',
      body: { artifacts: { crystalBall: { rules: [{ effects: [{ effect: 'base_add', value: 25 }] }] } } },
    })
  })

  it('picks an image from the art library, and keeps an after-visit rule to the visit', () => {
    button('New artifact').click()
    flushSync()
    $('summary').click()
    flushSync()
    ;[...target.querySelectorAll<HTMLButtonElement>('button[title]')].find(b => b.title === 'Bomb')!.click()
    flushSync()
    const id = Object.keys(ed.draft.artifacts)[0]
    expect(ed.draft.artifacts[id].art).toBe('bomb')
    expect($('[data-testid="artifact-preview"] img').getAttribute('src')).toBe('/art/bomb.png')
    type(field('[aria-label="Rule 1 hook"]'), 'afterVisit', 'change')
    expect([...field('[aria-label="Rule 1 add condition"]').querySelectorAll('option')].map(o => o.value)).toEqual([
      '',
      'allThreeSame',
      'allDifferent',
    ])
  })

  it('weighs the artifact on the first hero and plays a run where they have it', async () => {
    expect(button('Simulate Pin Cushion')).toBeDefined()
    button('Simulate Pin Cushion').click()
    await vi.waitFor(() => expect(calls.at(-1)?.path).toBe('/api/admin/dungeon/simulate'))
    expect(calls.at(-1)?.body).toMatchObject({ grant: 'pinCushion', drafts: { artifacts: { artifacts: {} } } })
    expect(button('Give Pin Cushion to the first hero and play').disabled).toBe(false)
  })
})
