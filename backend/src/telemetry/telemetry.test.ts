import { spawn } from 'node:child_process'
import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { once } from 'node:events'
import { afterEach, describe, expect, it } from 'vitest'
import { telemetryEnabled, withDefaults } from './config.js'
import { quietPath } from './scrub.js'

describe('telemetryEnabled', () => {
  it('is off without an endpoint, on with any of them, and forced off by OTEL_SDK_DISABLED', () => {
    expect(telemetryEnabled({})).toBe(false)
    expect(telemetryEnabled({ OTEL_EXPORTER_OTLP_ENDPOINT: ' ' })).toBe(false)
    expect(telemetryEnabled({ OTEL_EXPORTER_OTLP_ENDPOINT: 'http://c:4318' })).toBe(true)
    expect(telemetryEnabled({ OTEL_EXPORTER_OTLP_LOGS_ENDPOINT: 'http://c:4318/v1/logs' })).toBe(true)
    expect(telemetryEnabled({ OTEL_EXPORTER_OTLP_ENDPOINT: 'http://c:4318', OTEL_SDK_DISABLED: 'true' })).toBe(false)
  })
})

describe('withDefaults', () => {
  it('names the service, samples a tenth and stamps the build, leaving the operator the last word', () => {
    const env = withDefaults({
      APP_VERSION: '1.2.3',
      APP_COMMIT: 'abc',
      NODE_ENV: 'production',
      OTEL_RESOURCE_ATTRIBUTES: 'deployment.environment=staging',
    })
    expect(env.OTEL_SERVICE_NAME).toBe('dartcade-backend')
    expect(env.OTEL_TRACES_SAMPLER).toBe('parentbased_traceidratio')
    expect(env.OTEL_TRACES_SAMPLER_ARG).toBe('0.1')
    expect(env.OTEL_RESOURCE_ATTRIBUTES).toBe(
      'service.namespace=dartcade,service.version=1.2.3,deployment.environment=production,vcs.repository.ref.revision=abc,deployment.environment=staging',
    )
  })
  it('takes the ratio from DARTCADE_OTEL_SAMPLE_RATIO and keeps a sampler the operator set', () => {
    expect(withDefaults({ DARTCADE_OTEL_SAMPLE_RATIO: '1.0' }).OTEL_TRACES_SAMPLER_ARG).toBe('1.0')
    expect(withDefaults({ OTEL_TRACES_SAMPLER: 'always_on' }).OTEL_TRACES_SAMPLER_ARG).toBeUndefined()
  })
})

describe('quietPath', () => {
  it.each(['/health', '/api/version', '/assets/app.js', '/favicon.ico', '/x/y.png?v=1'])('skips %s', p => expect(quietPath(p)).toBe(true))
  it.each(['/api/games/1', '/ws/me', '/'])('keeps %s', p => expect(quietPath(p)).toBe(false))
})

// The real start path: tsx with the same --import the image uses, a local OTLP receiver, a request carrying secrets
describe('the SDK started by --import', () => {
  let server: Server | undefined
  afterEach(() => server?.close())

  async function run(env: Record<string, string>, endpoint?: string) {
    const received: { path: string; body: Buffer }[] = []
    server = createServer((req, res) => {
      const chunks: Buffer[] = []
      req.on('data', c => chunks.push(c))
      req.on('end', () => {
        received.push({ path: req.url ?? '', body: Buffer.concat(chunks) })
        res.writeHead(200, { 'content-type': 'application/x-protobuf' }).end()
      })
    })
    server.listen(0, '127.0.0.1')
    await once(server, 'listening')
    const otlp = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
    const child = spawn(process.execPath, ['--import', 'tsx', '--import', './src/telemetry/instrument.ts', './src/test/telemetryApp.ts'], {
      env: {
        ...process.env,
        NODE_ENV: 'development',
        // One JSON object per line, whatever colours the CI terminal asks for
        LOG_FORMAT: 'json',
        PORT: String(20000 + Math.floor(Math.random() * 20000)),
        DARTCADE_OTEL_SAMPLE_RATIO: '1',
        ...(endpoint === undefined ? { OTEL_EXPORTER_OTLP_ENDPOINT: otlp } : endpoint ? { OTEL_EXPORTER_OTLP_ENDPOINT: endpoint } : {}),
        ...env,
      },
    })
    let out = ''
    child.stdout.on('data', (d: Buffer) => (out += d.toString()))
    child.stderr.on('data', (d: Buffer) => (out += d.toString()))
    const [code, signal] = await once(child, 'exit')
    await new Promise(r => setTimeout(r, 300))
    return { received, out, code, signal }
  }

  const FORBIDDEN = ['amy.secret', 'QUERYSECRET', 'HEADERSECRET', 'COOKIESECRET', 'UAAGENT', 'ID-12345']

  it('delivers a trace, a metric and a log on SIGTERM, with none of the request carrying a secret', async () => {
    const { received, out, signal } = await run({})
    expect(signal).toBe('SIGTERM')
    const paths = new Set(received.map(r => r.path))
    expect(paths).toContain('/v1/traces')
    expect(paths).toContain('/v1/metrics')
    expect(paths).toContain('/v1/logs')
    const wire = Buffer.concat(received.map(r => r.body)).toString('latin1')
    expect(wire).toContain('GET /api/games/:id')
    expect(wire).toContain('dartcade.games.started')
    expect(wire).toContain('dartcade-backend')
    for (const s of FORBIDDEN) expect(wire, s).not.toContain(s)
    expect(wire).not.toContain('/health')
    expect(out).toContain('telemetry: on')
    expect(out).not.toContain('Bearer HEADERSECRET')
    // The request's own line names its route and the trace it belongs to
    const requestLine = out
      .split('\n')
      .filter(l => l.startsWith('{'))
      .map(l => JSON.parse(l) as Record<string, unknown>)
      .find(l => l.route === '/api/games/:id')
    expect(requestLine).toMatchObject({
      level: 'info',
      method: 'GET',
      status: 200,
      msg: expect.stringMatching(/^GET \/api\/games\/:id 200 \d+ms$/) as unknown,
    })
    expect(requestLine?.trace_id).toMatch(/^[0-9a-f]{32}$/)
  }, 60_000)

  it('does nothing without an endpoint: no export, no startup line, exits normally', async () => {
    const { received, out } = await run({}, '')
    expect(received).toEqual([])
    expect(out).not.toContain('telemetry:')
  }, 60_000)

  it('an unreachable collector neither crashes the app nor makes its requests fail, and is reported once', async () => {
    const { out, signal } = await run({ OTEL_BSP_SCHEDULE_DELAY: '100' }, 'http://127.0.0.1:9')
    expect(signal).toBe('SIGTERM')
    expect(out.match(/exporting traces/g)?.length ?? 0).toBeLessThanOrEqual(1)
  }, 60_000)
})
