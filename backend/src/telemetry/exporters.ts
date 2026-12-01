import { ExportResultCode, type ExportResult } from '@opentelemetry/core'
import type { LogRecordExporter, ReadableLogRecord } from '@opentelemetry/sdk-logs'
import type { ReadableSpan, SpanExporter } from '@opentelemetry/sdk-trace'
import { scrubAttributes, scrubBody, scrubLogAttributes, spanNameFor } from './scrub.js'

/** `base` with some own properties replaced: it stays its prototype, so a class instance keeps its getters and methods, which a spread drops. */
function override<T extends object>(base: T, props: PropertyDescriptorMap): T {
  // oxlint-disable-next-line typescript/no-unsafe-return -- Object.create is typed any
  return Object.create(base, props)
}

/** A span as it is exported: named by method and route template, attributes and events scrubbed. */
export function scrubSpan(span: ReadableSpan): ReadableSpan {
  const attributes = scrubAttributes(span.attributes)
  const name =
    span.attributes['http.route'] !== undefined || span.attributes['http.request.method'] !== undefined
      ? spanNameFor(span.attributes['http.request.method'] ?? span.attributes['http.method'], span.attributes['http.route'], span.name)
      : span.name
  const events = span.events.map(e => ({ ...e, attributes: e.attributes && scrubAttributes(e.attributes) }))
  return override(span, {
    name: { value: name },
    attributes: { value: attributes },
    events: { value: events },
  })
}

export function scrubLogRecord(rec: ReadableLogRecord): ReadableLogRecord {
  return override(rec, {
    attributes: { value: scrubLogAttributes(rec.attributes) },
    body: { value: typeof rec.body === 'string' ? scrubBody(rec.body) : rec.body },
  })
}

/** Calls `onFail` once per outage (the first failure after a success), so a dead endpoint logs once, not per batch. */
export function failureOnce(onFail: (error: unknown) => void): (r: ExportResult) => void {
  let failing = false
  return r => {
    if (r.code === ExportResultCode.SUCCESS) failing = false
    else if (!failing) {
      failing = true
      onFail(r.error)
    }
  }
}

const noop = (): void => {}

/** Hands every batch to `inner` scrubbed: the one place that decides what leaves the process. */
export class ScrubbingSpanExporter implements SpanExporter {
  constructor(
    private readonly inner: SpanExporter,
    private readonly seen: (r: ExportResult) => void = noop,
  ) {}
  export(spans: ReadableSpan[], done: (r: ExportResult) => void): void {
    this.inner.export(spans.map(scrubSpan), r => {
      this.seen(r)
      done(r)
    })
  }
  shutdown(): Promise<void> {
    return this.inner.shutdown()
  }
  forceFlush(): Promise<void> {
    return this.inner.forceFlush?.() ?? Promise.resolve()
  }
}

export class ScrubbingLogExporter implements LogRecordExporter {
  constructor(
    private readonly inner: LogRecordExporter,
    private readonly seen: (r: ExportResult) => void = noop,
  ) {}
  export(logs: ReadableLogRecord[], done: (r: ExportResult) => void): void {
    this.inner.export(logs.map(scrubLogRecord), r => {
      this.seen(r)
      done(r)
    })
  }
  shutdown(): Promise<void> {
    return this.inner.shutdown()
  }
  forceFlush(): Promise<void> {
    return this.inner.forceFlush()
  }
}
