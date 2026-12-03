import type { AnyValue } from '@opentelemetry/api'

/**
 * Telemetry is operator infrastructure data, not user analytics (the privacy text promises no
 * tracking): whatever the instrumentations record that can name a person, a token or a raw URL is
 * removed here, in the one place every span and log record passes through before it is exported.
 */

/** Attribute keys that carry an address, a URL with ids, a query or a header; dropped. */
const DROP = new RegExp(
  '^(' +
    [
      'url\\.(full|query|path)',
      'http\\.(url|target|client_ip|user_agent|host)',
      'client\\.(address|port)',
      'net\\.(peer|host)\\..*',
      'network\\.(peer|local)\\..*',
      'user_agent\\..*',
      'http\\.(request|response)\\.header\\..*',
      'http\\.(request|response)\\.body.*',
    ].join('|') +
    ')$',
)

/** Log fields whose value is a secret or a person's data whatever it looks like. A `sessionId` is a game's id, kept; a `session` is not. */
const SECRET_KEY =
  /authorization|cookie|user[-_]?agent|forwarded|referer|password|passwd|secret|token|api[-_]?key|email|session(?!id$)|^ip$|^url$|hostname|remoteaddress|remoteport|invite|claim[-_]?code/i

const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g
const BEARER = /\b(Bearer|Basic)\s+[A-Za-z0-9._~+/=-]+/gi
const REDACTED = '[redacted]'

/** A string with e-mail addresses and bearer credentials replaced. */
export function scrubString(s: string): string {
  return s.replace(EMAIL, REDACTED).replace(BEARER, `$1 ${REDACTED}`)
}

function isMap(v: AnyValue): v is Record<string, AnyValue> {
  return v !== null && typeof v === 'object' && !(v instanceof Uint8Array)
}

function scrubAny(v: AnyValue, secretKeys: boolean): AnyValue {
  if (typeof v === 'string') return scrubString(v)
  if (Array.isArray(v)) return v.map(x => scrubAny(x, secretKeys))
  return isMap(v) ? scrubMap(v, secretKeys) : v
}

/** The entries without the dropped keys, strings scrubbed; with `secretKeys`, secret-named keys redacted whatever they hold. */
function scrubMap(o: Record<string, AnyValue>, secretKeys: boolean): Record<string, AnyValue> {
  const out: Record<string, AnyValue> = {}
  for (const [k, v] of Object.entries(o)) {
    if (v === undefined || DROP.test(k)) continue
    out[k] = secretKeys && SECRET_KEY.test(k) ? REDACTED : scrubAny(v, secretKeys)
  }
  return out
}

/** Span attributes without the dropped keys and with strings scrubbed. */
export function scrubAttributes(attrs: Record<string, AnyValue>): Record<string, AnyValue> {
  return scrubMap(attrs, false)
}

/** Log fields nest (a request's headers): walked all the way down, secret-looking keys redacted by name. */
export function scrubLogAttributes(attrs: Record<string, AnyValue>): Record<string, AnyValue> {
  return scrubMap(attrs, true)
}

/** A log message with the query stripped from any URL it names. */
export function scrubBody(body: string): string {
  return scrubString(body.replace(/(https?:\/\/[^\s?]+|\/[\w./-]+)\?\S*/g, '$1'))
}

/** `GET /api/games/:id`: the method and the route template, never the path that was asked for. */
export function spanNameFor(method: unknown, route: unknown, current: string): string {
  if (typeof method !== 'string') return current
  return typeof route === 'string' ? `${method} ${route}` : method
}

/** Requests that would only be noise as spans or info log lines: health checks, the version stamp, the SPA's files, the API docs. */
const QUIET = /^\/(health|api\/version|api\/docs|assets\/|favicon)|\.(js|css|map|png|jpe?g|svg|ico|woff2?|mp3|ogg|wav|webp|json)$/

export function quietPath(url: string | undefined): boolean {
  return QUIET.test((url ?? '').split('?')[0])
}
