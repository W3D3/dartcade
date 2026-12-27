import http from 'node:http'
import type { AddressInfo } from 'node:net'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { portAllowed, publicAddress, sendRemote, type OutgoingRequest } from './remote.js'

describe('publicAddress', () => {
  it('takes public unicast addresses', () => {
    for (const a of ['93.184.216.34', '1.1.1.1', '2606:4700:4700::1111']) expect(publicAddress(a), a).toBe(true)
  })

  it('refuses private, loopback, link-local, CGNAT, ULA, metadata and IPv4 in IPv6 clothing', () => {
    const refused = [
      '10.0.0.1',
      '172.16.5.4',
      '192.168.0.123',
      '127.0.0.1',
      '0.0.0.0',
      '169.254.169.254',
      '100.64.0.1',
      '198.18.0.1',
      '224.0.0.1',
      '255.255.255.255',
      '::1',
      '::',
      'fe80::1',
      'fd00::1',
      '::ffff:127.0.0.1',
      '::ffff:10.0.0.1',
      '64:ff9b::a00:1',
      '2002:a00:1::',
      'not an address',
    ]
    for (const a of refused) expect(publicAddress(a), a).toBe(false)
  })

  it('allows 80, 443 and unprivileged ports only', () => {
    expect([80, 443, 1024, 8123, 65535].every(portAllowed)).toBe(true)
    expect([22, 25, 0, 1023, 65536].some(portAllowed)).toBe(false)
  })
})

describe('sendRemote', () => {
  let server: http.Server
  let port = 0
  const hits: string[] = []
  beforeAll(async () => {
    server = http.createServer((req, res) => {
      hits.push(`${req.method} ${req.url}`)
      if (req.url === '/redirect') return res.writeHead(302, { location: 'http://10.0.0.1/' }).end()
      if (req.url === '/big') return res.end('x'.repeat(1024 * 1024))
      if (req.url === '/slow') return // never answers
      if (req.url === '/fail') return res.writeHead(503).end('down')
      let body = ''
      req.on('data', (c: Buffer) => {
        body += c.toString()
      })
      req.on('end', () => res.end(`got ${body} ${req.headers['content-type']}`))
    })
    await new Promise<void>(r => server.listen(0, '127.0.0.1', r))
    port = (server.address() as AddressInfo).port
  })
  afterAll(() => {
    server.closeAllConnections()
    server.close()
  })

  const req = (path: string, o: Partial<OutgoingRequest> = {}): OutgoingRequest => ({
    method: 'POST',
    url: `http://hook.test:${port}${path}`,
    headers: { 'content-type': 'application/json' },
    body: '{"a":1}',
    timeoutMs: 2000,
    ...o,
  })
  // hook.test resolves to this machine: the guard must see that address, the one connected to
  const toLocal = (_h: string, _o: unknown, cb: (e: null, a: { address: string; family: number }[]) => void) =>
    cb(null, [{ address: '127.0.0.1', family: 4 }])
  const allowAll = { allow: () => true, resolve: toLocal }

  it('sends through the address its own lookup checked', async () => {
    const o = await sendRemote(req('/ok'), allowAll)
    expect(o).toMatchObject({ ok: true, status: 200, error: null, excerpt: 'got {"a":1} application/json' })
  })

  it('refuses a name that resolves to a private address, before any byte is sent', async () => {
    const before = hits.length
    const o = await sendRemote(req('/ok'), { resolve: toLocal })
    expect(o).toMatchObject({ ok: false, status: null, error: 'Refused: hook.test is a private or reserved address', retryable: false })
    expect(hits.length).toBe(before)
  })

  it('refuses a name with one public and one private address (a rebinding answer)', async () => {
    const mixed = (_h: string, _o: unknown, cb: (e: null, a: { address: string; family: number }[]) => void) =>
      cb(null, [
        { address: '93.184.216.34', family: 4 },
        { address: '10.0.0.1', family: 4 },
      ])
    expect((await sendRemote(req('/ok'), { resolve: mixed })).error).toBe('Refused: hook.test is a private or reserved address')
  })

  it('refuses private addresses written as such, and closed ports', async () => {
    expect((await sendRemote(req('/', { url: 'http://192.168.0.123:8123/api' }))).error).toBe(
      'Refused: 192.168.0.123 is a private or reserved address',
    )
    expect((await sendRemote(req('/', { url: 'http://[::1]:8080/' }))).error).toBe('Refused: ::1 is a private or reserved address')
    expect((await sendRemote(req('/', { url: 'http://example.com:22/' }))).error).toBe('Port 22 is not allowed')
  })

  it('refuses a header it can’t carry instead of throwing, and sends nothing', async () => {
    const before = hits.length
    const o = await sendRemote(req('/ok', { headers: { 'x-who': 'Łukasz' } }), allowAll)
    expect(o).toMatchObject({ ok: false, status: null, error: "The x-who header has a character it can't carry", retryable: false })
    expect(hits.length).toBe(before)
  })

  it('does not follow a redirect', async () => {
    const before = hits.length
    const o = await sendRemote(req('/redirect'), allowAll)
    expect(o).toMatchObject({ ok: false, status: 302, error: 'HTTP 302', retryable: false })
    expect(hits.length).toBe(before + 1)
  })

  it('reads at most a capped start of a huge answer', async () => {
    const o = await sendRemote(req('/big'), allowAll)
    expect(o.status).toBe(200)
    expect(o.excerpt?.length).toBe(512)
  })

  it('times out a server that never answers', async () => {
    const o = await sendRemote(req('/slow', { timeoutMs: 300 }), allowAll)
    expect(o).toMatchObject({ ok: false, status: null, error: 'Timed out after 0.3 s', retryable: true })
    expect(o.durationMs).toBeLessThan(1500)
  })

  it('marks a 5xx as worth another try', async () => {
    expect(await sendRemote(req('/fail'), allowAll)).toMatchObject({ ok: false, status: 503, excerpt: 'down', retryable: true })
  })
})
