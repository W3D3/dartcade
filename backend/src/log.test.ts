import { describe, it, expect } from 'vitest'
import pino from 'pino'
import { logOptions } from './log.js'

describe('logOptions', () => {
  it('logs an error passed as err with its message and stack', () => {
    const lines: string[] = []
    const l = pino({ ...logOptions, level: 'info' }, { write: (line: string) => lines.push(line) })
    l.warn({ err: new Error('boom') }, 'x')
    expect(JSON.parse(lines[0]).err).toMatchObject({ type: 'Error', message: 'boom', stack: expect.stringContaining('log.test') })
  })

  it('redacts credentials in request logs and secret-named fields', () => {
    const lines: string[] = []
    const l = pino({ ...logOptions, level: 'info' }, { write: (line: string) => lines.push(line) })
    l.info(
      { req: { headers: { authorization: 'Bearer abc', cookie: 'sid=1', accept: 'x' } }, user: { email: 'a@b.co', token: 't' } },
      'hit',
    )
    const line = JSON.parse(lines[0])
    expect(line.req.headers).toEqual({ authorization: '[redacted]', cookie: '[redacted]', accept: 'x' })
    expect(line.user).toEqual({ email: '[redacted]', token: '[redacted]' })
  })
})
