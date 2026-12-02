import { context, trace } from '@opentelemetry/api'
import { getRPCMetadata } from '@opentelemetry/core'
import type { FastifyInstance, FastifyRequest } from 'fastify'
import type { Level } from 'pino'
import { errorsTotal, wsConnections } from './metrics.js'
import { quietPath, scrubString } from './scrub.js'
import { startConnectionSpan } from './trace.js'

/** What the backend serves itself; anything else is the SPA's files (or a scanner's guess). */
const API = /^\/(api\/|ws\/|bridge$)/
/** Client mistakes and abuse worth a look; other 4xx (signed out, not found, a conflict) are answers. */
const WARN_4XX = new Set([400, 403, 413, 415, 429])

/** The level of a request's line: server errors stand out, health checks and the SPA's files stay out of the way. */
export function requestLevel(url: string, status: number): Level {
  if (status >= 500) return 'error'
  const path = url.split('?')[0]
  if (quietPath(path) || !API.test(path)) return 'debug'
  return WARN_4XX.has(status) ? 'warn' : 'info'
}

/** A wildcard route (better-auth's `/api/auth/*`) names what was asked, a token-like segment masked: `/api/auth/reset-password/:token`. */
export function routeOf(template: string | undefined, rest: unknown): string | undefined {
  if (!template?.endsWith('*') || typeof rest !== 'string') return template
  const path = rest
    .split('?')[0]
    .split('/')
    // better-auth's own route names are lower-case words (request-password-reset); its tokens are mixed-case
    .map(seg => (/^[\w-]{16,}$/.test(seg) && !/^[a-z]+(-[a-z]+)*$/.test(seg) ? ':token' : seg))
    .join('/')
  return template.slice(0, -1) + scrubString(path)
}

/** A request's line: the route template, never the path with its ids or query (an unmatched path is scrubbed). */
function requestFields(req: FastifyRequest, status: number, ms: number, bytes: unknown) {
  const params: unknown = req.params
  const route = routeOf(req.routeOptions.url, params && typeof params === 'object' && '*' in params ? params['*'] : undefined)
  // Undefined fields are left out of the line
  return {
    method: req.method,
    route,
    path: route ? undefined : scrubString(req.url.split('?')[0]),
    status,
    ms: Math.round(ms),
    bytes: Number(bytes) > 0 ? Number(bytes) : undefined,
    impersonatedBy: req.impersonatedBy ?? undefined,
    // The client's address (TRUST_PROXY: the one the proxy saw); stdout only, the OTel export drops it
    ip: req.ip,
  }
}

/**
 * One log line per request when it is answered (Fastify's own two are off, createFastify), the
 * request id as a response header, and what the http instrumentation can't know: the route template
 * (so the span and `http.server.request.duration` say `GET /api/games/:id`, never the path with an
 * id in it), and the sockets (an upgrade is no `request` event, so it has no http span; each gets one
 * that lives as long as the connection). The telemetry parts are no-ops while it is off.
 */
export function instrumentFastify(app: FastifyInstance): void {
  const open = new Map<string, number>()
  app.addHook('onRequest', (req, reply, done) => {
    void reply.header('x-request-id', req.id)
    const route = req.routeOptions.url
    if (route) {
      trace.getActiveSpan()?.setAttribute('http.route', route)
      const rpc = getRPCMetadata(context.active())
      if (rpc) rpc.route = route
    }
    if (req.headers.upgrade?.toLowerCase() === 'websocket') {
      const kind = route ?? 'unknown'
      const end = startConnectionSpan(`ws ${kind}`, { 'socket.kind': kind })
      const since = Date.now()
      wsConnections.add(1, { 'socket.kind': kind })
      open.set(kind, (open.get(kind) ?? 0) + 1)
      req.raw.socket.once('close', () => {
        wsConnections.add(-1, { 'socket.kind': kind })
        open.set(kind, (open.get(kind) ?? 1) - 1)
        req.log.debug({ socket: kind, ms: Date.now() - since, open: open.get(kind) }, `socket ${kind} closed`)
        end()
      })
    }
    done()
  })
  app.addHook('onResponse', (req, reply, done) => {
    const status = reply.statusCode
    if (status >= 500) errorsTotal.add(1, { kind: 'http_5xx' })
    const fields = requestFields(req, status, reply.elapsedTime, reply.getHeader('content-length'))
    req.log[requestLevel(req.url, status)](fields, `${req.method} ${fields.route ?? fields.path} ${status} ${fields.ms}ms`)
    done()
  })
}
