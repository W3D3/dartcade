// Sends a rendered webhook request from the server (spec: Remote delivery). The address check runs
// in the socket's own lookup, so the address checked is the address connected to: no DNS
// rebinding between a check and the connect. Redirects are never followed.
import dns from 'node:dns'
import http from 'node:http'
import https from 'node:https'
import net from 'node:net'
import ipaddr from 'ipaddr.js'
import type { Method } from '../shared/webhooks/rules.js'

export type OutgoingRequest = { method: Method; url: string; headers: Record<string, string>; body: string | null; timeoutMs: number }

export type Outcome = {
  ok: boolean
  status: number | null
  durationMs: number
  error: string | null
  /** The start of the response body, at most EXCERPT characters (not yet redacted). */
  excerpt: string | null
  /** A network error, a timeout, a 429 or a 5xx: worth another try. */
  retryable: boolean
}

export const EXCERPT = 512
const RESPONSE_CAP = 16 * 1024
// 198.18.0.0/15 (benchmarking) is not in ipaddr.js's ranges
const BENCHMARK = ipaddr.IPv4.parseCIDR('198.18.0.0/15')

/** Whether the server may connect to an address: public unicast only (spec: SSRF guard). */
export function publicAddress(addr: string): boolean {
  if (!ipaddr.isValid(addr)) return false
  let ip = ipaddr.parse(addr)
  if (ip instanceof ipaddr.IPv6 && ip.isIPv4MappedAddress()) ip = ip.toIPv4Address()
  if (ip.range() !== 'unicast') return false
  return !(ip instanceof ipaddr.IPv4 && ip.match(BENCHMARK))
}

/** 80, 443 and the unprivileged ports: never SMTP, SSH and the like on someone else's host. */
export const portAllowed = (port: number): boolean => port === 80 || port === 443 || (port >= 1024 && port <= 65535)

export class BlockedAddress extends Error {}

type Resolve = (
  host: string,
  opts: dns.LookupAllOptions,
  cb: (err: NodeJS.ErrnoException | null, addresses: dns.LookupAddress[]) => void,
) => void

/** A `lookup` for http.request that refuses the host when any of its addresses is not allowed. */
export function guardedLookup(allow: (addr: string) => boolean, resolve: Resolve = dns.lookup): net.LookupFunction {
  return (hostname, options, callback) => {
    resolve(hostname, { all: true, family: options.family ?? 0 }, (err, addresses) => {
      if (err) callback(err, '')
      else if (addresses.length === 0 || addresses.some(a => !allow(a.address)))
        callback(new BlockedAddress(`${hostname} is a private or reserved address`), '')
      else if (options.all) callback(null, addresses)
      else callback(null, addresses[0].address, addresses[0].family)
    })
  }
}

export type SendOptions = {
  /** Which addresses may be connected to; publicAddress unless the operator allowed private ones. */
  allow?: (addr: string) => boolean
  resolve?: Resolve
}

const refused = (error: string): Outcome => ({ ok: false, status: null, durationMs: 0, error, excerpt: null, retryable: false })

function errorText(err: Error, timeoutMs: number): string {
  if (err instanceof BlockedAddress) return `Refused: ${err.message}`
  if (err.message === 'timeout') return `Timed out after ${timeoutMs / 1000} s`
  const code = 'code' in err && typeof err.code === 'string' ? err.code : undefined
  if (code === 'ENOTFOUND' || code === 'EAI_AGAIN') return 'No such host'
  return code ? `Could not connect (${code})` : err.message
}

export function sendRemote(req: OutgoingRequest, opts: SendOptions = {}): Promise<Outcome> {
  const allow = opts.allow ?? publicAddress
  const url = new URL(req.url)
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return Promise.resolve(refused('Use http:// or https://'))
  const port = url.port ? Number(url.port) : url.protocol === 'https:' ? 443 : 80
  if (!portAllowed(port)) return Promise.resolve(refused(`Port ${port} is not allowed`))
  // Node skips the lookup for an address written as one, so it is checked here
  const host = url.hostname.replace(/^\[|\]$/g, '')
  if (net.isIP(host) && !allow(host)) return Promise.resolve(refused(`Refused: ${host} is a private or reserved address`))

  // http.request throws on a header it can't carry (a character outside Latin-1): a refusal, not a crash
  const bad = Object.entries(req.headers).find(([name, value]) => {
    try {
      http.validateHeaderName(name)
      http.validateHeaderValue(name, value)
      return false
    } catch {
      return true
    }
  })
  if (bad) return Promise.resolve(refused(`The ${bad[0]} header has a character it can't carry`))

  const started = performance.now()
  const took = () => Math.round(performance.now() - started)
  return new Promise(resolve => {
    let done = false
    const finish = (o: Omit<Outcome, 'durationMs'>) => {
      if (done) return
      done = true
      clearTimeout(timer)
      resolve({ ...o, durationMs: took() })
    }
    const headers = { ...req.headers, ...(req.body !== null ? { 'content-length': String(Buffer.byteLength(req.body)) } : {}) }
    const request = (url.protocol === 'https:' ? https : http).request(
      url,
      { method: req.method, headers, lookup: guardedLookup(allow, opts.resolve), agent: false },
      res => {
        const chunks: Buffer[] = []
        let size = 0
        const settle = () => {
          const status = res.statusCode ?? 0
          const excerpt = Buffer.concat(chunks).toString('utf8').slice(0, EXCERPT)
          const ok = status >= 200 && status < 300
          finish({ ok, status, error: ok ? null : `HTTP ${status}`, excerpt: excerpt || null, retryable: status === 429 || status >= 500 })
        }
        res.on('data', (c: Buffer) => {
          const room = RESPONSE_CAP - size
          size += c.length
          if (room > 0) chunks.push(room >= c.length ? c : c.subarray(0, room))
          // Enough read: a huge answer neither waits nor fills memory
          if (size > RESPONSE_CAP) {
            res.destroy()
            settle()
          }
        })
        res.on('end', settle)
        res.on('error', settle)
      },
    )
    const timer = setTimeout(() => request.destroy(new Error('timeout')), req.timeoutMs)
    request.on('error', err =>
      finish({ ok: false, status: null, error: errorText(err, req.timeoutMs), excerpt: null, retryable: !(err instanceof BlockedAddress) }),
    )
    request.end(req.body ?? undefined)
  })
}
