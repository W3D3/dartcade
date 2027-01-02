import { randomUUID } from 'node:crypto'
import Fastify, { errorCodes, type FastifyBaseLogger, type FastifyInstance } from 'fastify'
import { log } from '../log.js'
import { instrumentFastify } from '../telemetry/fastify.js'
import { registerErrorHandler } from './errors.js'
import { registerResponseValidation } from './responseValidation.js'

/** A Fastify instance with the API's validation rules; used by buildApp() and route tests. */
export function createFastify(): FastifyInstance {
  const logger: FastifyBaseLogger = log
  // Fastify's default Ajv options strip unknown request fields (removeAdditional): newer
  // clients keep working, and handlers only see fields from the spec
  // Behind a reverse proxy every request comes from the proxy: TRUST_PROXY makes rate limits count
  // the client's address from X-Forwarded-For instead (a hop count, or the proxies' addresses)
  const app = Fastify({
    // The shared logger; its one line per answered request is instrumentFastify's, so Fastify's own two are off
    logger,
    disableRequestLogging: true,
    // Every request gets its own id (in each of its log lines and the x-request-id header); a client's is not trusted
    requestIdHeader: false,
    genReqId: () => randomUUID(),
    trustProxy: trustProxy(process.env.TRUST_PROXY),
  })
  registerErrorHandler(app)
  instrumentFastify(app)
  // A POST without a body (create a lobby, close it, …) can still arrive looking like one: with a
  // content type Fastify has no parser for, or as an empty chunked body without any type, which a
  // proxy in front of a deployment most likely does. Fastify answers both with 415. This parser
  // takes every type nothing else claims and accepts only an empty body, so real bodies of an
  // unknown type are still refused.
  app.addContentTypeParser('*', { parseAs: 'buffer' }, (req, body: Buffer, done) => {
    if (body.length === 0) done(null, undefined)
    else done(new errorCodes.FST_ERR_CTP_INVALID_MEDIA_TYPE(req.headers['content-type'] ?? ''), undefined)
  })
  if (process.env.NODE_ENV !== 'production') registerResponseValidation(app)
  return app
}

/**
 * TRUST_PROXY as Fastify takes it: unset is off, a number counts the proxies, else their addresses.
 * "true" is refused: it would take the client address from whatever X-Forwarded-For a client sends.
 */
export function trustProxy(value: string | undefined): false | number | string {
  if (!value) return false
  if (value.toLowerCase() === 'true')
    throw new Error(
      'TRUST_PROXY=true trusts any client-sent X-Forwarded-For; set the number of proxies in front of Dartcade (e.g. 1) or their addresses',
    )
  return /^\d+$/.test(value) ? Number(value) : value
}
