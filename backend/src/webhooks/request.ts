// A webhook and an event turned into the request to send, the same for remote and local delivery
// (spec: Escaping, Signature), and the redaction of what comes back.
import { createHmac, randomBytes, randomUUID } from 'node:crypto'
import { CONTENT_TYPES, WEBHOOK_LIMITS, type BodyType, type Method } from '../shared/webhooks/rules.js'
import { render, type Envelope } from '../shared/webhooks/template.js'
import type { OutgoingRequest } from './remote.js'

/** What a request is built from: a saved webhook's fields, or the editor's unsaved form. */
export type RequestSpec = {
  method: Method
  url: string
  headers: { name: string; value: string }[]
  body_type: BodyType
  body: string
  timeout_ms: number
  signing_secret: string | null
}

export const USER_AGENT = 'Dartcade-Webhooks/1'

export const newSecret = (): string => `whsec_${randomBytes(32).toString('base64url')}`

/** The request for one event, or why it can't be sent. */
export function buildRequest(w: RequestSpec, env: Envelope, nowMs: number): OutgoingRequest | { error: string } {
  const body = w.body_type === 'none' ? null : render(w.body, env, w.body_type)
  if (body !== null && Buffer.byteLength(body) > WEBHOOK_LIMITS.renderedBody) return { error: 'The body is over 16 KB once filled in' }
  const headers: Record<string, string> = { 'user-agent': USER_AGENT, 'x-dartcade-event': env.event, 'x-dartcade-delivery': randomUUID() }
  for (const h of w.headers) headers[h.name.toLowerCase()] = render(h.value, env, 'header')
  const type = CONTENT_TYPES[w.body_type]
  if (type) headers['content-type'] = type
  if (w.signing_secret) {
    const t = Math.floor(nowMs / 1000)
    const sig = createHmac('sha256', w.signing_secret)
      .update(`${t}.${body ?? ''}`)
      .digest('hex')
    headers['x-dartcade-signature'] = `t=${t},v1=${sig}`
  }
  return { method: w.method, url: render(w.url, env, 'url'), headers, body, timeoutMs: w.timeout_ms }
}

/** The strings a response or an error must not show: header values, the secret, and the long parts
 *  of the address (a Home Assistant webhook id sits in its path). */
function secretsOf(w: RequestSpec): string[] {
  const out = w.headers.map(h => h.value)
  if (w.signing_secret) out.push(w.signing_secret)
  try {
    const u = new URL(w.url)
    out.push(...u.pathname.split('/'), ...[...u.searchParams.values()])
  } catch {
    // An address that doesn't parse sent nothing to echo
  }
  return [...new Set(out.filter(s => s.length >= 8))].sort((a, b) => b.length - a.length)
}

export function redact(text: string | null, w: RequestSpec): string | null {
  if (text === null) return null
  let out = text
  for (const s of secretsOf(w)) out = out.split(s).join('•••')
  return out
}
