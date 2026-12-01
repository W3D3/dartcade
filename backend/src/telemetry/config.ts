/**
 * Telemetry is off unless an OTLP endpoint is set; then it follows the standard OTEL_* variables
 * (docs: DEVELOPMENT.md, Telemetry). Read from the environment given, so tests pass their own.
 */
const ENDPOINTS = [
  'OTEL_EXPORTER_OTLP_ENDPOINT',
  'OTEL_EXPORTER_OTLP_TRACES_ENDPOINT',
  'OTEL_EXPORTER_OTLP_METRICS_ENDPOINT',
  'OTEL_EXPORTER_OTLP_LOGS_ENDPOINT',
] as const

export function telemetryEnabled(env: NodeJS.ProcessEnv): boolean {
  if (env.OTEL_SDK_DISABLED === 'true') return false
  return ENDPOINTS.some(k => (env[k] ?? '').trim() !== '')
}

/** The standard variables with this app's defaults filled in; the operator's own values win. */
export function withDefaults(env: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  const out = { ...env }
  out.OTEL_SERVICE_NAME ||= 'dartcade-backend'
  // A modest sample keeps the volume low; ParentBased honours a caller's decision
  if (!out.OTEL_TRACES_SAMPLER) {
    out.OTEL_TRACES_SAMPLER = 'parentbased_traceidratio'
    out.OTEL_TRACES_SAMPLER_ARG ||= out.DARTCADE_OTEL_SAMPLE_RATIO || '0.1'
  }
  const defaults = [
    'service.namespace=dartcade',
    `service.version=${env.APP_VERSION || 'dev'}`,
    `deployment.environment=${env.DEPLOYMENT_ENV || env.NODE_ENV || 'development'}`,
    ...(env.APP_COMMIT ? [`vcs.repository.ref.revision=${env.APP_COMMIT}`] : []),
  ]
  // Later keys win, so the operator's OTEL_RESOURCE_ATTRIBUTES go last
  out.OTEL_RESOURCE_ATTRIBUTES = [...defaults, env.OTEL_RESOURCE_ATTRIBUTES].filter(Boolean).join(',')
  return out
}

/** Origin of the first endpoint set, for the startup line: never its path, query or credentials. */
export function endpointHost(env: NodeJS.ProcessEnv): string | null {
  for (const k of ENDPOINTS) {
    const v = (env[k] ?? '').trim()
    if (!v) continue
    try {
      return new URL(v).host
    } catch {
      return 'invalid endpoint'
    }
  }
  return null
}
