import { describe, it, expect } from 'vitest'
import Fastify from 'fastify'
import { registerSecurityHeaders, reportOnlyPolicy } from './securityHeaders.js'

function app(rumUrl: string | null = null) {
  const app = Fastify({ trustProxy: 1 })
  registerSecurityHeaders(app, rumUrl)
  app.get('/', (_req, reply) => reply.type('text/html').send('<!doctype html>'))
  app.get('/art', (_req, reply) => reply.header('content-security-policy', "default-src 'none'; sandbox").send('<svg/>'))
  return app
}

describe('security headers', () => {
  it('sends nosniff, the referrer policy and a frame policy that still lets the big screen frame the app', async () => {
    const res = await app().inject({ url: '/' })
    expect(res.headers).toMatchObject({
      'x-content-type-options': 'nosniff',
      'referrer-policy': 'strict-origin-when-cross-origin',
      'x-frame-options': 'SAMEORIGIN',
      'content-security-policy': "frame-ancestors 'self'; object-src 'none'; base-uri 'self'",
    })
    expect(res.headers['content-security-policy-report-only']).toContain("script-src 'self' 'wasm-unsafe-eval';")
  })

  it('sends HSTS only for a request that arrived over https', async () => {
    expect((await app().inject({ url: '/' })).headers['strict-transport-security']).toBeUndefined()
    const https = await app().inject({ url: '/', headers: { 'x-forwarded-proto': 'https' } })
    expect(https.headers['strict-transport-security']).toBe('max-age=31536000')
  })

  it("keeps a route's own policy", async () => {
    const res = await app().inject({ url: '/art' })
    expect(res.headers['content-security-policy']).toBe("default-src 'none'; sandbox")
    expect(res.headers['content-security-policy-report-only']).toBeUndefined()
  })

  it("lets the RUM script's origin load and report", () => {
    const policy = reportOnlyPolicy('https://js.rum.example.com/agent.js?app=1')
    expect(policy).toContain("script-src 'self' 'wasm-unsafe-eval' https://js.rum.example.com;")
    expect(policy).toContain("connect-src 'self' https://js.rum.example.com;")
  })
})
