// Loaded before the app: `node --import ./dist/telemetry/instrument.js dist/index.js` (npm start,
// the image, `npm run dev`). Instrumentation has to patch http, pg and the rest before they load.
// With no OTLP endpoint set this file imports nothing else: no SDK, no timers, no network.
import { register } from 'node:module'
import { endpointHost, telemetryEnabled } from './config.js'

if (telemetryEnabled(process.env)) {
  register('@opentelemetry/instrumentation/hook.mjs', import.meta.url)
  const { startTelemetry } = await import('./sdk.js')
  // pino is imported only after the SDK started: its instrumentation has to patch it first
  const sdk = startTelemetry(process.env, msg => void import('../log.js').then(m => m.log.warn(msg)))
  const { log } = await import('../log.js')
  log.info(`telemetry: on, exporting to ${endpointHost(process.env)} as ${process.env.OTEL_SERVICE_NAME}`)
  // Flush what is queued on a stop, then let the signal take its usual course
  for (const signal of ['SIGTERM', 'SIGINT'] as const)
    process.once(signal, () => {
      void sdk.shutdown().finally(() => process.kill(process.pid, signal))
    })
}
