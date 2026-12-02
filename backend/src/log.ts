import pino, { type LoggerOptions } from 'pino'
import { errorsTotal } from './telemetry/metrics.js'

/** A log line's fields: flat, camelCase ids (`userId`, `boardId`, `sessionId`), an error as `err` (logged with its stack). */
export type LogFields = Record<string, unknown>
/** How services take their warnings (`warn` below, or a request's logger in a route). */
export type Warn = (message: string, fields?: LogFields) => void

/** One configuration for the backend's logs: Fastify's own logger and the services' `log` share it. Silent in tests. */
export const logOptions: LoggerOptions = {
  level: process.env.NODE_ENV === 'test' ? 'silent' : 'info',
  // Credentials never reach a log line, stdout or the OTel export alike (telemetry/scrub.ts redacts the export again)
  redact: {
    paths: ['req.headers.authorization', 'req.headers.cookie', 'res.headers["set-cookie"]', '*.password', '*.token', '*.email'],
    censor: '[redacted]',
  },
}

export const log = pino(logOptions)

/** A warning from a service: something failed and was recovered from, counted in `dartcade.errors`. */
export const warn: Warn = (message, fields = {}) => {
  errorsTotal.add(1, { kind: 'warning' })
  log.warn(fields, message)
}
