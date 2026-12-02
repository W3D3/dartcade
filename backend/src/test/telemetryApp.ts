// Run by telemetry/telemetry.test.ts in a child process, the way the image starts the backend:
// `node --import <instrument> <this file>`. Serves a few requests carrying things that must never
// leave the process, then stops itself with SIGTERM so the exporters flush.
import Fastify, { type FastifyBaseLogger } from 'fastify'
import { log } from '../log.js'
import { instrumentFastify } from '../telemetry/fastify.js'
import { gamesStarted } from '../telemetry/metrics.js'
import { withSpan } from '../telemetry/trace.js'

const logger: FastifyBaseLogger = log
const app = Fastify({ logger, disableRequestLogging: true })
instrumentFastify(app)
app.get('/api/games/:id', async req => {
  log.info({ user: 'amy.secret@example.com', req: { headers: req.headers } }, 'looked up a game for amy.secret@example.com')
  gamesStarted.add(1, { 'game.mode': 'x01' })
  await withSpan('domain.work', { 'game.mode': 'x01' }, () => undefined)
  return { ok: true }
})
app.get('/health', () => 'ok')
app.get('/boom', () => {
  throw new Error('boom for amy.secret@example.com')
})
await app.listen({ port: Number(process.env.PORT), host: '127.0.0.1' })
const base = `http://127.0.0.1:${process.env.PORT}`
await fetch(`${base}/api/games/ID-12345?token=QUERYSECRET&email=amy.secret@example.com`, {
  headers: { authorization: 'Bearer HEADERSECRET', cookie: 'sid=COOKIESECRET', 'user-agent': 'UAAGENT/1.0' },
})
await fetch(`${base}/health`)
await fetch(`${base}/boom`)
await app.close()
process.kill(process.pid, 'SIGTERM')
// Nothing else keeps the process alive now (the pretty log stream holds no handle): wait for the signal to land
setTimeout(() => undefined, 10_000)
