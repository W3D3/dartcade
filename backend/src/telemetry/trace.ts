import { SpanStatusCode, trace, type Attributes, type Span } from '@opentelemetry/api'

const tracer = trace.getTracer('dartcade')

/** Runs `fn` in a span; a throw or a rejection is recorded on it and rethrown. No SDK: a no-op span. */
export function withSpan<T>(name: string, attributes: Attributes, fn: (span: Span) => T | Promise<T>): Promise<T> {
  return tracer.startActiveSpan(name, { attributes }, async span => {
    try {
      return await fn(span)
    } catch (err) {
      span.recordException(err instanceof Error ? err : String(err))
      span.setStatus({ code: SpanStatusCode.ERROR })
      throw err
    } finally {
      span.end()
    }
  })
}

/** A span that lives as long as a connection: ended by the returned function, once. */
export function startConnectionSpan(name: string, attributes: Attributes): () => void {
  const span = tracer.startSpan(name, { attributes })
  return () => {
    span.end()
  }
}
