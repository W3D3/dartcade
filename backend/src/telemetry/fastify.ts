import { trace } from '@opentelemetry/api'
import type { FastifyInstance } from 'fastify'
import { errorsTotal, wsConnections } from './metrics.js'
import { startConnectionSpan } from './trace.js'

/**
 * What the http instrumentation can't know: the route template (so a span is `GET /api/games/:id`,
 * never the path with an id in it), and the sockets (an upgrade is no `request` event, so it has no
 * http span; each gets one that lives as long as the connection). All no-ops while telemetry is off.
 */
export function instrumentFastify(app: FastifyInstance): void {
  app.addHook('onRequest', (req, _reply, done) => {
    const route = req.routeOptions.url
    if (route) trace.getActiveSpan()?.setAttribute('http.route', route)
    if (req.headers.upgrade?.toLowerCase() === 'websocket') {
      const kind = route ?? 'unknown'
      const end = startConnectionSpan(`ws ${kind}`, { 'socket.kind': kind })
      wsConnections.add(1, { 'socket.kind': kind })
      req.raw.socket.once('close', () => {
        wsConnections.add(-1, { 'socket.kind': kind })
        end()
      })
    }
    done()
  })
  app.addHook('onResponse', (_req, reply, done) => {
    if (reply.statusCode >= 500) errorsTotal.add(1, { kind: 'http_5xx' })
    done()
  })
}
