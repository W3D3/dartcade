import { describe, it, expect } from 'vitest'
import pino from 'pino'
import { logFormat, logOptions } from './log.js'

function capture(env: NodeJS.ProcessEnv = {}) {
  const lines: Record<string, unknown>[] = []
  const l = pino(
    { ...logOptions(env), level: 'debug' },
    { write: (line: string) => lines.push(JSON.parse(line) as Record<string, unknown>) },
  )
  return { l, lines }
}

describe('logOptions', () => {
  it('writes the level as a word, the time as ISO and no pid or hostname', () => {
    const { l, lines } = capture()
    l.info({ boardId: 'b' }, 'hi')
    expect(lines[0]).toEqual({ level: 'info', time: expect.stringMatching(/^\d{4}-\d\d-\d\dT/) as unknown, boardId: 'b', msg: 'hi' })
  })

  it('logs an error passed as err with its message and stack', () => {
    const { l, lines } = capture()
    l.warn({ err: new Error('boom') }, 'x')
    expect(lines[0].err).toMatchObject({ type: 'Error', message: 'boom', stack: expect.stringContaining('log.test') as unknown })
  })

  it('redacts secret-named fields, at the top, one level down and in headers', () => {
    const { l, lines } = capture()
    l.info(
      {
        email: 'a@b.co',
        password: 'p',
        token: 't',
        user: { email: 'a@b.co', token: 't' },
        headers: { cookie: 'sid=1', accept: 'x' },
        req: { headers: { authorization: 'Bearer x' } },
      },
      'hit',
    )
    expect(lines[0]).toMatchObject({
      email: '[redacted]',
      password: '[redacted]',
      token: '[redacted]',
      user: { email: '[redacted]', token: '[redacted]' },
      headers: { cookie: '[redacted]', accept: 'x' },
      req: { headers: { authorization: '[redacted]' } },
    })
  })

  it('takes LOG_LEVEL, and is silent in tests otherwise', () => {
    expect(logOptions({ LOG_LEVEL: 'debug' }).level).toBe('debug')
    expect(logOptions({ NODE_ENV: 'test' }).level).toBe('silent')
    expect(logOptions({ NODE_ENV: 'production' }).level).toBe('info')
  })
})

describe('logFormat', () => {
  it('is pretty in development and JSON elsewhere, unless LOG_FORMAT says', () => {
    expect(logFormat({ NODE_ENV: 'development' })).toBe('pretty')
    expect(logFormat({ NODE_ENV: 'production' })).toBe('json')
    expect(logFormat({})).toBe('json')
    expect(logFormat({ NODE_ENV: 'development', LOG_FORMAT: 'json' })).toBe('json')
    expect(logFormat({ NODE_ENV: 'production', LOG_FORMAT: 'pretty' })).toBe('pretty')
  })
})
