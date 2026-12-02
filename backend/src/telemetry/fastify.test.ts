import Fastify, { type FastifyBaseLogger } from 'fastify'
import pino from 'pino'
import { describe, expect, it } from 'vitest'
import { logOptions } from '../log.js'
import { instrumentFastify, requestLevel, routeOf } from './fastify.js'

describe('requestLevel', () => {
  it.each([
    ['/api/games/1', 200, 'info'],
    ['/api/me', 401, 'info'],
    ['/api/games/1', 404, 'info'],
    ['/api/lobbies', 400, 'warn'],
    ['/api/feedback', 429, 'warn'],
    ['/api/games/1', 500, 'error'],
    ['/health', 200, 'debug'],
    ['/api/version', 200, 'debug'],
    ['/', 200, 'debug'],
    ['/assets/index-abc.js', 200, 'debug'],
    ['/wp-login.php', 404, 'debug'],
    ['/', 503, 'error'],
  ] as const)('%s %i is %s', (url, status, level) => expect(requestLevel(url, status)).toBe(level))
})

describe('routeOf', () => {
  it('keeps a plain template and names a wildcard route by its path, tokens masked', () => {
    expect(routeOf('/api/games/:id', undefined)).toBe('/api/games/:id')
    expect(routeOf(undefined, undefined)).toBeUndefined()
    expect(routeOf('/api/auth/*', 'sign-in/email')).toBe('/api/auth/sign-in/email')
    expect(routeOf('/api/auth/*', 'request-password-reset')).toBe('/api/auth/request-password-reset')
    expect(routeOf('/api/auth/*', 'passkey/generate-register-options')).toBe('/api/auth/passkey/generate-register-options')
    expect(routeOf('/api/auth/*', 'reset-password/aB3dE5fG7hJ9kL1mN?callbackURL=x')).toBe('/api/auth/reset-password/:token')
    expect(routeOf('/api/auth/*', 'x/amy@example.com')).toBe('/api/auth/x/[redacted]')
  })
})

describe('the request line', () => {
  async function serve(url: string, headers: Record<string, string> = {}) {
    const lines: Record<string, unknown>[] = []
    const logger: FastifyBaseLogger = pino(
      { ...logOptions({}), level: 'debug' },
      { write: (l: string) => lines.push(JSON.parse(l) as Record<string, unknown>) },
    )
    const app = Fastify({ logger, disableRequestLogging: true, genReqId: () => 'req-1' })
    instrumentFastify(app)
    app.get('/api/games/:id', () => ({ ok: true }))
    app.get('/api/boom', () => {
      throw new Error('boom')
    })
    const res = await app.inject({ method: 'GET', url, headers })
    await app.close()
    return { res, lines }
  }

  it('is one line with the route template, status, time and size, and the request id comes back as a header', async () => {
    const { res, lines } = await serve('/api/games/ID-12345?token=QUERYSECRET', { authorization: 'Bearer HEADERSECRET' })
    expect(res.headers['x-request-id']).toBe('req-1')
    expect(lines).toHaveLength(1)
    expect(lines[0]).toMatchObject({
      level: 'info',
      reqId: 'req-1',
      method: 'GET',
      route: '/api/games/:id',
      status: 200,
      bytes: 11,
      ip: '127.0.0.1',
    })
    expect(lines[0].msg).toMatch(/^GET \/api\/games\/:id 200 \d+ms$/)
    expect(typeof lines[0].ms).toBe('number')
    for (const secret of ['ID-12345', 'QUERYSECRET', 'HEADERSECRET']) expect(JSON.stringify(lines)).not.toContain(secret)
  })

  it('names an unmatched path without its query or an address in it', async () => {
    const { lines } = await serve('/api/nope/amy@example.com?token=QUERYSECRET')
    expect(lines.at(-1)).toMatchObject({ level: 'info', status: 404, path: '/api/nope/[redacted]' })
    expect(JSON.stringify(lines)).not.toContain('QUERYSECRET')
  })

  it('logs a server error at error', async () => {
    const { lines } = await serve('/api/boom')
    expect(lines.at(-1)).toMatchObject({ level: 'error', route: '/api/boom', status: 500 })
  })
})
