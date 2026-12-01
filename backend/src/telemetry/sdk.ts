import { HttpInstrumentation } from '@opentelemetry/instrumentation-http'
import { PgInstrumentation } from '@opentelemetry/instrumentation-pg'
import { PinoInstrumentation } from '@opentelemetry/instrumentation-pino'
import { RuntimeNodeInstrumentation } from '@opentelemetry/instrumentation-runtime-node'
import { OTLPLogExporter as JsonLogs } from '@opentelemetry/exporter-logs-otlp-http'
import { OTLPLogExporter as ProtoLogs } from '@opentelemetry/exporter-logs-otlp-proto'
import { OTLPTraceExporter as JsonTraces } from '@opentelemetry/exporter-trace-otlp-http'
import { OTLPTraceExporter as ProtoTraces } from '@opentelemetry/exporter-trace-otlp-proto'
import { NodeSDK } from '@opentelemetry/sdk-node'
import { BatchLogRecordProcessor, type LogRecordExporter } from '@opentelemetry/sdk-logs'
import type { IMetricReader } from '@opentelemetry/sdk-metrics'
import type { SpanExporter } from '@opentelemetry/sdk-trace'
import { endpointHost, withDefaults } from './config.js'
import { failureOnce, ScrubbingLogExporter, ScrubbingSpanExporter } from './exporters.js'

/** Requests that would only be noise as spans: health checks, the version stamp, the SPA's files, the API docs. */
const QUIET = /^\/(health|api\/version|api\/docs|assets\/|favicon)|\.(js|css|map|png|jpe?g|svg|ico|woff2?|mp3|ogg|wav|webp|json)$/

export function quietPath(url: string | undefined): boolean {
  return QUIET.test((url ?? '').split('?')[0])
}

export interface Overrides {
  traceExporter?: SpanExporter
  logExporter?: LogRecordExporter
  metricReaders?: IMetricReader[]
}

/** http/json when asked for; http/protobuf otherwise (the default of the standard). gRPC is not bundled. */
const json = (env: NodeJS.ProcessEnv, signal: 'TRACES' | 'LOGS') =>
  (env[`OTEL_EXPORTER_OTLP_${signal}_PROTOCOL`] ?? env.OTEL_EXPORTER_OTLP_PROTOCOL)?.trim() === 'http/json'

/**
 * Starts the SDK from the standard OTEL_* variables (with this app's defaults, config.ts). Spans and
 * logs go through the scrubbing exporters (exporters.ts); `overrides` swaps the exporters for tests.
 */
export function startTelemetry(env: NodeJS.ProcessEnv, warn: (msg: string) => void, overrides: Overrides = {}): NodeSDK {
  Object.assign(env, withDefaults(env))
  const failed = (what: string) =>
    failureOnce(() => warn(`telemetry: exporting ${what} to ${endpointHost(env) ?? 'the collector'} failed; retrying quietly`))
  const traceExporter =
    overrides.traceExporter ?? new ScrubbingSpanExporter(json(env, 'TRACES') ? new JsonTraces() : new ProtoTraces(), failed('traces'))
  const logExporter =
    overrides.logExporter ?? new ScrubbingLogExporter(json(env, 'LOGS') ? new JsonLogs() : new ProtoLogs(), failed('logs'))
  const sdk = new NodeSDK({
    traceExporter,
    logRecordProcessors: [new BatchLogRecordProcessor({ exporter: logExporter })],
    ...(overrides.metricReaders ? { metricReaders: overrides.metricReaders } : {}),
    instrumentations: [
      new HttpInstrumentation({
        ignoreIncomingRequestHook: req => quietPath(req.url),
        requireParentforOutgoingSpans: true,
      }),
      // Statement text with placeholders only: bind values are never captured (enhancedDatabaseReporting off)
      new PgInstrumentation({ enhancedDatabaseReporting: false, requireParentSpan: true }),
      new PinoInstrumentation(),
      new RuntimeNodeInstrumentation(),
    ],
  })
  sdk.start()
  return sdk
}
