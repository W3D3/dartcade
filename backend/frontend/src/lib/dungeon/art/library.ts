// The Dungeons & Darts art library on the client: the list (loaded once, shared), image URLs, and the
// upload of a PNG, a GIF or both (schema/api-v1.yaml, tag dungeon). The images live in the database, not in git.
import { writable, get } from 'svelte/store'
import { api, type DungeonArt } from '$lib/api'
import { slugify } from '$shared/dungeon/artSlug'

export type { DungeonArt }

export const ART_MAX_BYTES = 128 * 1024

type Library = { items: DungeonArt[]; max: number; loaded: boolean }
export const artLibrary = writable<Library>({ items: [], max: 0, loaded: false })

/** Loads (or reloads) the library; the previous list stays on a failure. */
export async function loadArtLibrary(): Promise<boolean> {
  // A network failure is a failed load too: the game then shows its pixel sprites
  const res = await api.GET('/api/dungeon/art').catch(() => null)
  if (!res?.data) return false
  artLibrary.set({ items: res.data.items, max: res.data.max, loaded: true })
  return true
}

let loading: Promise<boolean> | null = null
/** Loads the library the first time it is asked for; a failed load is tried again on the next ask. */
export function ensureArtLibrary(): Promise<boolean> {
  if (get(artLibrary).loaded) return Promise.resolve(true)
  loading ??= loadArtLibrary().finally(() => (loading = null))
  return loading
}

export const findArt = (slug: string | undefined | null): DungeonArt | undefined =>
  slug ? get(artLibrary).items.find(a => a.slug === slug) : undefined

/** An image's URL; the etag in it makes a replaced image a new URL, so the browser may cache it for good. */
export const artUrl = (art: Pick<DungeonArt, 'slug' | 'etag'>, form: 'png' | 'gif'): string =>
  `/api/dungeon/art/${art.slug}.${form}?v=${art.etag}`

const toBase64 = (bytes: Uint8Array): string => {
  let s = ''
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(s)
}

const isGif = (b: Uint8Array): boolean => b[0] === 0x47 && b[1] === 0x49 && b[2] === 0x46

/** The first frame of a GIF as a PNG, decoded by the browser. */
export async function firstFramePng(gif: Blob): Promise<Uint8Array> {
  const bitmap = await createImageBitmap(gif)
  const canvas = document.createElement('canvas')
  canvas.width = bitmap.width
  canvas.height = bitmap.height
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error("Couldn't read the GIF")
  ctx.drawImage(bitmap, 0, 0)
  bitmap.close()
  const png = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/png'))
  if (!png) throw new Error("Couldn't read the GIF")
  return new Uint8Array(await png.arrayBuffer())
}

const baseName = (f: File): string => f.name.replace(/\.[^.]+$/, '')

/** The upload body for dropped files: a PNG, a GIF, or a pair of the same name (the PNG is made from a lone GIF). */
export async function uploadBody(files: File[], name?: string): Promise<{ name: string; slug: string; png: string; gif?: string }> {
  const read = async (f: File) => new Uint8Array(await f.arrayBuffer())
  let png: Uint8Array | null = null
  let gif: Uint8Array | null = null
  let gifFile: File | null = null
  for (const f of files) {
    const bytes = await read(f)
    if (isGif(bytes)) {
      if (gif) throw new Error(`Two GIFs called ${baseName(f)}`)
      gif = bytes
      gifFile = f
    } else {
      if (png) throw new Error(`Two PNGs called ${baseName(f)}`)
      png = bytes
    }
  }
  if (!png && gifFile) png = await firstFramePng(gifFile)
  if (!png) throw new Error('Add a PNG or a GIF')
  const shown = name?.trim() || (files[0] ? baseName(files[0]) : '')
  return { name: shown, slug: slugify(shown), png: toBase64(png), ...(gif ? { gif: toBase64(gif) } : {}) }
}

const errorText = (body: unknown, fallback: string): string =>
  typeof body === 'object' && body !== null && 'error' in body && typeof body.error === 'string' ? body.error : fallback

/** Files by their name without the extension: `a.png` and `a.gif` are one image, `b.png` another. */
export function groupByName(files: File[]): File[][] {
  const groups = new Map<string, File[]>()
  for (const f of files) groups.set(baseName(f).toLowerCase(), [...(groups.get(baseName(f).toLowerCase()) ?? []), f])
  return [...groups.values()]
}

/** Uploads the images in `files`, one per name (a PNG, a GIF, or the pair); `name` only for a single image. The error is the server's own wording. */
export async function uploadArt(files: File[], name?: string): Promise<DungeonArt[]> {
  const big = files.find(f => f.size > ART_MAX_BYTES)
  if (big) throw new Error(`${big.name} is over ${ART_MAX_BYTES / 1024} KB`)
  const groups = groupByName(files)
  const added: DungeonArt[] = []
  try {
    for (const group of groups) {
      const res = await api.POST('/api/admin/dungeon/art', { body: await uploadBody(group, groups.length === 1 ? name : undefined) })
      if (!res.data) throw new Error(`${group.map(f => f.name).join(' + ')}: ${errorText(res.error, "Couldn't upload the image")}`)
      added.push(res.data)
    }
  } finally {
    if (added.length) await loadArtLibrary()
  }
  return added
}

export async function renameArt(slug: string, name: string): Promise<string | null> {
  const res = await api.PATCH('/api/admin/dungeon/art/{slug}', { params: { path: { slug } }, body: { name } })
  if (res.data) await loadArtLibrary()
  return res.data ? null : errorText(res.error, "Couldn't rename the image")
}

export async function deleteArt(slug: string): Promise<string | null> {
  const res = await api.DELETE('/api/admin/dungeon/art/{slug}', { params: { path: { slug } } })
  if (res.response.ok) await loadArtLibrary()
  return res.response.ok ? null : errorText(res.error, "Couldn't delete the image")
}
