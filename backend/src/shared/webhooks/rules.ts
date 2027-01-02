// A webhook as the API takes it, checked the same way by the server and the editor, and whether an
// event fires it (spec: Rules and conditions, A webhook).
import { z } from 'zod'
import { isGameId } from '../gameNames.js'
import { EVENT_KINDS, SAMPLE_EVENTS, WEBHOOK_EVENTS, type WebhookEvent, type WebhookEventKind } from './events.js'
import { render, unknownVariables, type Envelope } from './template.js'

export const WEBHOOK_LIMITS = {
  perUser: 20,
  name: 60,
  url: 2048,
  headers: 10,
  headerValue: 2048,
  body: 8 * 1024,
  renderedBody: 16 * 1024,
  cooldownS: 3600,
  maxSeat: 12,
  timeoutMs: { remote: { min: 1000, max: 10_000, default: 5000 }, local: { min: 1000, max: 5000, default: 3000 } },
  retries: { remote: 2, local: 1 },
} as const

export const METHODS = ['POST', 'GET', 'PUT', 'PATCH'] as const
export type Method = (typeof METHODS)[number]
export const BODY_TYPES = ['json', 'form', 'text', 'none'] as const
export type BodyType = (typeof BODY_TYPES)[number]
export const COMPARISONS = ['>', '>=', '=', '<=', '<'] as const
export type Comparison = (typeof COMPARISONS)[number]

/** The Content-Type each body type sends. */
export const CONTENT_TYPES: Record<BodyType, string | null> = {
  json: 'application/json',
  form: 'application/x-www-form-urlencoded',
  text: 'text/plain; charset=utf-8',
  none: null,
}

/** Headers set by the sender itself, never by a webhook. */
const RESERVED_HEADERS = new Set(['host', 'content-length', 'content-type', 'transfer-encoding', 'connection', 'cookie', 'upgrade'])
const TOKEN = /^[!#$%&'*+.^_`|~0-9A-Za-z-]+$/

export const ConditionsSchema = z.object({
  player: z.union([z.literal('me'), z.literal('any'), z.object({ seat: z.number().int().min(1).max(WEBHOOK_LIMITS.maxSeat) })]),
  modes: z.array(z.string().refine(isGameId, 'unknown game mode')).min(1).nullable(),
  myBoard: z.boolean(),
  value: z.object({ field: z.string(), op: z.enum(COMPARISONS), value: z.number() }).nullable(),
})
export type Conditions = z.infer<typeof ConditionsSchema>

export const HeaderInputSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, 'Name the header')
    .max(100)
    .regex(TOKEN, 'Letters, digits and - only')
    .refine(n => !RESERVED_HEADERS.has(n.toLowerCase()) && !n.toLowerCase().startsWith('x-dartcade-'), 'Set by Dartcade itself'),
  /** Absent: keep the value saved before (values are never sent back). */
  value: z
    .string()
    .max(WEBHOOK_LIMITS.headerValue)
    .regex(/^[\t\x20-\x7e\x80-\xff]*$/, 'Letters outside Latin-1 can’t go in a header')
    .optional(),
})

function urlProblem(raw: string): string | null {
  let u: URL
  try {
    u = new URL(raw)
  } catch {
    return 'Not a web address'
  }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') return 'Use http:// or https://'
  if (u.username || u.password) return 'Put credentials in a header, not the address'
  return null
}

/** A sample envelope for checking and previewing a template. */
export function sampleEnvelope(kind: WebhookEventKind): Envelope {
  const e = SAMPLE_EVENTS[kind]
  return {
    event: kind,
    timestamp: '2026-12-26T20:14:03.120Z',
    game: { id: 'sample-game', mode: 'x01', modeName: 'X01' },
    board: { id: 'sample-board', name: 'Living room' },
    player: e.seat === null ? null : { seat: e.seat + 1, name: 'Lena', isYou: true },
    data: e.data,
  }
}

export const WebhookInputSchema = z
  .object({
    name: z.string().trim().min(1, 'Give it a name').max(WEBHOOK_LIMITS.name),
    enabled: z.boolean(),
    event: z.enum(EVENT_KINDS),
    conditions: ConditionsSchema,
    target: z.enum(['remote', 'local']),
    boardId: z.string().nullable(),
    method: z.enum(METHODS),
    url: z.string().trim().max(WEBHOOK_LIMITS.url),
    headers: z.array(HeaderInputSchema).max(WEBHOOK_LIMITS.headers),
    bodyType: z.enum(BODY_TYPES),
    body: z.string().max(WEBHOOK_LIMITS.body),
    timeoutMs: z.number().int(),
    retries: z.number().int().min(0),
    cooldownS: z.number().int().min(0).max(WEBHOOK_LIMITS.cooldownS),
    signing: z.boolean(),
    /** Send other players' names; off, they go as "Seat N". */
    othersNames: z.boolean(),
  })
  .superRefine((w, ctx) => {
    const issue = (path: (string | number)[], message: string) => ctx.addIssue({ code: 'custom', path, message })
    const url = urlProblem(w.url)
    if (url) issue(['url'], url)
    for (const name of unknownVariables(w.url)) issue(['url'], `No variable {{${name}}}`)
    const meta = WEBHOOK_EVENTS[w.event]
    if (w.conditions.value && !meta.numbers.includes(w.conditions.value.field))
      issue(['conditions', 'value', 'field'], 'This event has no such number')
    if (!meta.subject && w.conditions.player !== 'any') issue(['conditions', 'player'], 'This event is about no player')
    if (w.target === 'local' && w.boardId === null) issue(['boardId'], 'Pick the board whose bridge sends it')
    const t = WEBHOOK_LIMITS.timeoutMs[w.target]
    if (w.timeoutMs < t.min || w.timeoutMs > t.max) issue(['timeoutMs'], `Between ${t.min / 1000} and ${t.max / 1000} seconds`)
    if (w.retries > WEBHOOK_LIMITS.retries[w.target]) issue(['retries'], `At most ${WEBHOOK_LIMITS.retries[w.target]}`)
    const names = w.headers.map(h => h.name.toLowerCase())
    names.forEach((n, i) => {
      if (names.indexOf(n) !== i) issue(['headers', i, 'name'], 'Already set above')
    })
    if (w.bodyType === 'none') return
    for (const name of unknownVariables(w.body)) issue(['body'], `No variable {{${name}}}`)
    if (w.method === 'GET') issue(['bodyType'], 'A GET request has no body')
    if (w.bodyType === 'json') {
      const rendered = render(w.body, sampleEnvelope(w.event), 'json')
      try {
        JSON.parse(rendered)
      } catch {
        issue(['body'], 'Not valid JSON once filled in (put text variables in quotes)')
      }
    }
  })
export type WebhookInput = z.infer<typeof WebhookInputSchema>

/** What `matches` needs to know of the game the event happened in. */
export type MatchContext = {
  mode: string
  /** Whether a seat is the webhook owner's own. */
  mine: (seat: number) => boolean
  /** Whether the event happened on a board the owner owns. */
  onMyBoard: boolean
}

const compare = (a: number, op: Comparison, b: number): boolean =>
  op === '>' ? a > b : op === '>=' ? a >= b : op === '=' ? a === b : op === '<=' ? a <= b : a < b

/** Whether an event fires a webhook with these conditions. */
export function matches(w: { event: WebhookEventKind; conditions: Conditions }, e: WebhookEvent, ctx: MatchContext): boolean {
  if (w.event !== e.kind) return false
  const c = w.conditions
  if (c.modes && !c.modes.some(m => m === ctx.mode)) return false
  if (c.myBoard && !ctx.onMyBoard) return false
  if (c.player !== 'any') {
    if (e.seat === null) return false
    if (c.player === 'me' ? !ctx.mine(e.seat) : e.seat !== c.player.seat - 1) return false
  }
  if (c.value) {
    const data: Record<string, unknown> = e.data
    const v = data[c.value.field]
    if (typeof v !== 'number' || !compare(v, c.value.op, c.value.value)) return false
  }
  return true
}
