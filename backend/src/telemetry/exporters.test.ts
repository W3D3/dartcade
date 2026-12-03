import { describe, expect, it } from 'vitest'
import { scrubLogRecord, scrubSpan } from './exporters.js'
import { scrubAttributes, scrubBody, spanNameFor } from './scrub.js'

const span = (name: string, attributes: Record<string, unknown>, events: unknown[] = []) =>
  ({ name, attributes, events, spanContext: () => ({ traceId: 't' }) }) as never

describe('scrubSpan', () => {
  it('names a request by method and route template, never by what was asked for', () => {
    const out = scrubSpan(
      span('GET', { 'http.request.method': 'GET', 'http.route': '/api/games/:id', 'url.path': '/api/games/42', 'url.query': 'token=x' }),
    )
    expect(out.name).toBe('GET /api/games/:id')
    expect(out.attributes).toEqual({ 'http.request.method': 'GET', 'http.route': '/api/games/:id' })
    expect(out.spanContext()).toEqual({ traceId: 't' })
  })
  it('leaves only the method on a request no route matched', () => {
    expect(scrubSpan(span('GET /secret/abc', { 'http.request.method': 'GET', 'url.full': 'http://h/secret/abc' })).name).toBe('GET')
  })
  it('drops addresses, user agents and headers, and scrubs e-mails and bearer tokens out of the rest, events included', () => {
    const out = scrubSpan(
      span(
        'x',
        {
          'client.address': '1.2.3.4',
          'user_agent.original': 'curl',
          'http.request.header.cookie': 'sid=1',
          'db.query.text': 'select 1 where email = $1',
          note: 'mail amy@example.com with Bearer abc.def',
        },
        [{ name: 'exception', attributes: { 'exception.message': 'no user bob@example.org' } }],
      ),
    )
    expect(out.attributes).toEqual({ 'db.query.text': 'select 1 where email = $1', note: 'mail [redacted] with Bearer [redacted]' })
    expect(out.events[0].attributes).toEqual({ 'exception.message': 'no user [redacted]' })
  })
})

describe('scrubLogRecord', () => {
  it('redacts secret keys at any depth and e-mails in the body, keeping what the record is', () => {
    const rec = scrubLogRecord({
      body: 'sent to amy@example.com, see https://x.test/a/b?token=zzz',
      severityText: 'info',
      attributes: {
        req: { headers: { authorization: 'Bearer abc', cookie: 'sid=1', 'set-cookie': 'a', accept: 'text/html' } },
        password: 'pw',
        gameId: 'x01',
        res: { statusCode: 500 },
        err: { code: '23505' },
        claim_code: 'abc',
        sessionId: 'G1',
        session: 'tok',
        ip: '10.0.0.1',
      },
    } as never)
    expect(rec.body).toBe('sent to [redacted], see https://x.test/a/b')
    expect(rec.severityText).toBe('info')
    expect(rec.attributes).toEqual({
      req: { headers: { authorization: '[redacted]', cookie: '[redacted]', 'set-cookie': '[redacted]', accept: 'text/html' } },
      password: '[redacted]',
      gameId: 'x01',
      res: { statusCode: 500 },
      err: { code: '23505' },
      claim_code: '[redacted]',
      sessionId: 'G1',
      session: '[redacted]',
      ip: '[redacted]',
    })
  })
})

describe('scrub helpers', () => {
  it('scrubAttributes keeps numbers and booleans', () => expect(scrubAttributes({ n: 1, b: true })).toEqual({ n: 1, b: true }))
  it('scrubBody strips a path query', () => expect(scrubBody('GET /api/x?email=a@b.co failed')).toBe('GET /api/x failed'))
  it('spanNameFor falls back to the current name without a method', () => expect(spanNameFor(undefined, undefined, 'job x')).toBe('job x'))
})
