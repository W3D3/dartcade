import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushSync, mount, unmount } from 'svelte'
import { tick } from 'svelte'

const art = (slug: string, kind: 'png' | 'gif') => ({
  slug,
  name: slug.replace('-', ' '),
  kind,
  width: 48,
  height: 48,
  bytes: 100,
  durationMs: kind === 'gif' ? 900 : null,
  etag: `e-${slug}`,
  createdAt: '2026-12-03T00:00:00Z',
  uses: [],
})
const items = [art('fire-potion', 'gif'), art('rune-coin', 'png'), art('magic-ring', 'gif')]

const GET = vi.hoisted(() => vi.fn())
const POST = vi.hoisted(() => vi.fn())
vi.mock('$lib/api', () => ({ api: { GET, POST } }))

import { groupByName, uploadBody } from '$lib/dungeon/art/library'
import ArtPicker from '$lib/components/dungeon/ArtPicker.svelte'

// A PNG signature plus filler: the picker only sends bytes, the server checks them
const png = () => new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47, 1, 2, 3])], 'Magic Charm.png', { type: 'image/png' })

describe('ArtPicker', () => {
  let target: HTMLElement
  let app: ReturnType<typeof mount>
  const picked: string[] = []
  const settle = async () => {
    for (let i = 0; i < 5; i++) await tick()
    flushSync()
  }
  const tile = (name: string) => target.querySelector<HTMLButtonElement>(`button[title="${name}"]`)!
  const img = (name: string) => tile(name).querySelector('img')!.getAttribute('src')!

  beforeEach(async () => {
    GET.mockResolvedValue({ data: { items, max: 500 } })
    POST.mockReset()
    picked.length = 0
    target = document.createElement('div')
    document.body.append(target)
    app = mount(ArtPicker, { target, props: { onpick: (a: { slug: string }) => picked.push(a.slug) } })
    await settle()
  })
  afterEach(() => {
    void unmount(app)
    target.remove()
  })

  it('shows every image as its still, with the etag in the address', () => {
    expect(target.querySelectorAll('ul[aria-label="Images"] li')).toHaveLength(3)
    expect(img('fire potion')).toBe('/api/dungeon/art/fire-potion.png?v=e-fire-potion')
  })

  it('plays the GIF while hovered or focused, only for a GIF, then goes back to the still', () => {
    tile('fire potion').dispatchEvent(new PointerEvent('pointerenter'))
    tile('rune coin').dispatchEvent(new PointerEvent('pointerenter'))
    flushSync()
    expect(img('fire potion')).toContain('.png') // the pointer moved on only with the next event
    tile('fire potion').dispatchEvent(new PointerEvent('pointerenter'))
    flushSync()
    expect(img('fire potion')).toBe('/api/dungeon/art/fire-potion.gif?v=e-fire-potion')
    tile('fire potion').dispatchEvent(new PointerEvent('pointerleave'))
    flushSync()
    expect(img('fire potion')).toContain('.png')
    tile('magic ring').focus()
    tile('magic ring').dispatchEvent(new FocusEvent('focus'))
    flushSync()
    expect(img('magic ring')).toContain('.gif')
    tile('rune coin').dispatchEvent(new PointerEvent('pointerenter'))
    flushSync()
    expect(img('rune coin')).toContain('.png')
  })

  it('filters by name and picks one', () => {
    const search = target.querySelector<HTMLInputElement>('input[type="search"]')!
    search.value = 'ring'
    search.dispatchEvent(new Event('input', { bubbles: true }))
    flushSync()
    expect(target.querySelectorAll('ul[aria-label="Images"] li')).toHaveLength(1)
    tile('magic ring').click()
    flushSync()
    expect(picked).toEqual(['magic-ring'])
    expect(tile('magic ring').getAttribute('aria-pressed')).toBe('true')
  })

  it('uploads dropped files and picks the new image; shows the server error otherwise', async () => {
    POST.mockResolvedValueOnce({ data: art('magic-charm', 'png') })
    const drop = new Event('drop', { bubbles: true, cancelable: true }) as Event & { dataTransfer?: unknown }
    drop.dataTransfer = { files: [png()] }
    target.querySelector('[role="group"]')!.dispatchEvent(drop)
    await settle()
    expect(POST).toHaveBeenCalledWith('/api/admin/dungeon/art', {
      body: expect.objectContaining({ name: 'Magic Charm', slug: 'magic-charm', png: expect.any(String) }),
    })
    expect(picked).toEqual(['magic-charm'])

    // Several files are several images, one upload each (not one image holding the last file's bytes)
    POST.mockClear()
    POST.mockResolvedValueOnce({ data: art('a', 'png') }).mockResolvedValueOnce({ data: art('b', 'png') })
    const many = new Event('drop', { bubbles: true, cancelable: true }) as Event & { dataTransfer?: unknown }
    const named = (name: string, byte: number) => new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47, byte])], name, { type: 'image/png' })
    many.dataTransfer = { files: [named('a.png', 1), named('b.png', 2)] }
    target.querySelector('[role="group"]')!.dispatchEvent(many)
    await vi.waitFor(() => expect(POST).toHaveBeenCalledTimes(2))
    await settle()
    expect(POST.mock.calls.map(c => c[1].body.name)).toEqual(['a', 'b'])
    expect(picked.at(-1)).toBe('b')

    POST.mockResolvedValueOnce({ error: { error: 'image must be 1 to 256 pixels each way' } })
    const again = new Event('drop', { bubbles: true, cancelable: true }) as Event & { dataTransfer?: unknown }
    again.dataTransfer = { files: [png()] }
    target.querySelector('[role="group"]')!.dispatchEvent(again)
    await settle()
    expect(target.textContent).toContain('256 pixels')
  })

  it('pairs a PNG and a GIF of one name, keeps other names apart, and refuses two of a kind', async () => {
    const f = (name: string, bytes: number[]) => new File([new Uint8Array(bytes)], name)
    const files = [f('Ring.png', [0x89, 1]), f('ring.gif', [0x47, 0x49, 0x46, 1]), f('coin.png', [0x89, 2])]
    expect(groupByName(files).map(g => g.map(x => x.name))).toEqual([['Ring.png', 'ring.gif'], ['coin.png']])
    expect(await uploadBody(groupByName(files)[0])).toMatchObject({ name: 'Ring', slug: 'ring', gif: expect.any(String) })
    await expect(uploadBody([f('x.png', [0x89, 1]), f('x.png', [0x89, 2])])).rejects.toThrow('Two PNGs called x')
  })
})
