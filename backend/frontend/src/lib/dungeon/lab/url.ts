// The lab's state in the page address, so a scenario can be linked: `#/admin/dungeon/animations?s=…`,
// the state as base64url JSON (the same text the Copy button gives). Whatever does not parse falls back to
// the defaults, per field.
import { z } from 'zod'
import { isClassId, type ClassId } from '$shared/dungeon/content/classes'
import { isEnemyId, type EnemyId } from '$shared/dungeon/content/enemies'
import { ANIMATIONS, animationById, normalize, type Values } from '../animations'
import { SPEEDS, type Speed } from './transport'
import { DEFAULT_CAST, MAX_CAST, type Cast } from './sample'

export const BACKGROUNDS = ['floor', 'dark', 'checker'] as const
export type Background = (typeof BACKGROUNDS)[number]

export const ZOOMS = [1, 2, 3, 4] as const
export type SeqItem = { key: number; id: string; values: Values }
export type LabState = {
  entry: string
  values: Values
  seq: SeqItem[]
  cast: Cast
  speed: Speed
  zoom: (typeof ZOOMS)[number]
  bg: Background
  reduced: boolean
  loop: boolean
}

export const defaultState = (): LabState => ({
  entry: ANIMATIONS[0].id,
  values: normalize(ANIMATIONS[0].params),
  seq: [],
  cast: structuredClone(DEFAULT_CAST),
  speed: 1,
  zoom: 1,
  bg: 'floor',
  reduced: false,
  loop: false,
})

const Raw = z
  .object({
    entry: z.string(),
    values: z.record(z.string(), z.union([z.number(), z.string(), z.boolean()])),
    seq: z.array(z.object({ id: z.string(), values: z.record(z.string(), z.union([z.number(), z.string(), z.boolean()])) })).max(40),
    cast: z.object({
      heroes: z
        .array(z.custom<ClassId>(v => typeof v === 'string' && isClassId(v)))
        .min(1)
        .max(MAX_CAST),
      enemies: z
        .array(z.custom<EnemyId>(v => typeof v === 'string' && isEnemyId(v)))
        .min(1)
        .max(MAX_CAST),
    }),
    speed: z.number(),
    zoom: z.number(),
    bg: z.enum(BACKGROUNDS),
    reduced: z.boolean(),
    loop: z.boolean(),
  })
  .partial()

/** The state as JSON text (without the item keys, which the page makes). */
export const toJson = (s: LabState): string => JSON.stringify({ ...s, seq: s.seq.map(({ id, values }) => ({ id, values })) })

export function fromJson(text: string): LabState {
  const d = defaultState()
  let raw: z.infer<typeof Raw>
  try {
    raw = Raw.parse(JSON.parse(text))
  } catch {
    return d
  }
  const a = animationById(raw.entry ?? '') ?? ANIMATIONS[0]
  return {
    entry: a.id,
    values: normalize(a.params, raw.values),
    seq: (raw.seq ?? []).flatMap((it, key) => {
      const a = animationById(it.id)
      return a ? [{ key, id: it.id, values: normalize(a.params, it.values) }] : []
    }),
    cast: raw.cast ?? d.cast,
    speed: SPEEDS.find(v => v === raw.speed) ?? d.speed,
    zoom: ZOOMS.find(v => v === raw.zoom) ?? d.zoom,
    bg: raw.bg ?? d.bg,
    reduced: raw.reduced ?? d.reduced,
    loop: raw.loop ?? d.loop,
  }
}

const b64 = (t: string) =>
  btoa(String.fromCharCode(...new TextEncoder().encode(t)))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replaceAll('=', '')
const unb64 = (t: string) =>
  new TextDecoder().decode(Uint8Array.from(atob(t.replaceAll('-', '+').replaceAll('_', '/')), c => c.charCodeAt(0)))

export const hashFor = (s: LabState): string => `#/admin/dungeon/animations?s=${b64(toJson(s))}`

/** The lab state in a hash like `#/admin/dungeon/animations?s=…`; null when it is not the lab's. */
export function fromHash(hash: string): LabState | null {
  const [path, query = ''] = hash.split('?')
  if (path !== '#/admin/dungeon/animations') return null
  const q = new URLSearchParams(query)
  try {
    const s = q.get('s')
    return fromJson(s ? unb64(s) : '{}')
  } catch {
    return defaultState()
  }
}
