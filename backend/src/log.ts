import pino, { type LoggerOptions } from 'pino'
import { errorsTotal } from './telemetry/metrics.js'

/** One configuration for the backend's logs: Fastify's own logger and the services' `log` share it. Silent in tests. */
export const logOptions: LoggerOptions = {
  level: process.env.NODE_ENV === 'test' ? 'silent' : 'info',
  // An Error passed as a warning's details would otherwise log as {}
  serializers: { details: pino.stdSerializers.err },
  // Credentials never reach a log line, stdout or the OTel export alike (telemetry/scrub.ts redacts the export again)
  redact: {
    paths: ['req.headers.authorization', 'req.headers.cookie', 'res.headers["set-cookie"]', '*.password', '*.token', '*.email'],
    censor: '[redacted]',
  },
}

export const log = pino(logOptions)

/** `warn(message, details)` as the services take it. */
export function warn(message: string, details?: unknown): void {
  errorsTotal.add(1, { kind: 'warning' })
  log.warn({ details }, message)
}
