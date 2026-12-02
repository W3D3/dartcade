import pino, { type LoggerOptions } from 'pino'
import pretty from 'pino-pretty'
import { errorsTotal } from './telemetry/metrics.js'

/** A log line's fields: flat, camelCase ids (`userId`, `boardId`, `sessionId`), an error as `err` (logged with its stack). */
export type LogFields = Record<string, unknown>
/** How services take their warnings (`warn` below, or a request's logger in a route). */
export type Warn = (message: string, fields?: LogFields) => void

const SECRETS = ['password', 'token', 'email', 'authorization', 'cookie']

/**
 * The one configuration for the backend's logs: Fastify's own logger and the services' `log` are the
 * same instance. LOG_LEVEL picks the level (info; silent in tests), LOG_FORMAT `pretty` or `json`
 * (pretty in development).
 */
export function logOptions(env: NodeJS.ProcessEnv = process.env): LoggerOptions {
  return {
    level: env.LOG_LEVEL || (env.NODE_ENV === 'test' ? 'silent' : 'info'),
    // The OTel log export reads the level from pino itself, so the label here is only for readers
    formatters: { level: label => ({ level: label }) },
    timestamp: pino.stdTimeFunctions.isoTime,
    // A container's pid and hostname say nothing; the OTel resource names the host
    base: null,
    // Credentials and addresses never reach a log line, stdout or the OTel export alike (telemetry/scrub.ts redacts the export again)
    redact: { paths: [...SECRETS, ...SECRETS.map(k => `*.${k}`), '*.headers.authorization', '*.headers.cookie'], censor: '[redacted]' },
  }
}

export function logFormat(env: NodeJS.ProcessEnv = process.env): 'pretty' | 'json' {
  if (env.LOG_FORMAT === 'pretty' || env.LOG_FORMAT === 'json') return env.LOG_FORMAT
  return env.NODE_ENV === 'development' ? 'pretty' : 'json'
}

export const log =
  logFormat() === 'pretty'
    ? pino(logOptions(), pretty({ sync: true, singleLine: true, translateTime: 'SYS:HH:MM:ss.l' }))
    : pino(logOptions())

/** A warning from a service: something failed and was recovered from, counted in `dartcade.errors`. */
export const warn: Warn = (message, fields = {}) => {
  errorsTotal.add(1, { kind: 'warning' })
  log.warn(fields, message)
}
