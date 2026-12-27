// Sends a rendered webhook through the board's bridge, on the player's own network (spec: Local
// delivery). The bridge is the guard here: it refuses any address off its LAN. Nothing is queued
// for a bridge that's offline: a light flash a minute late is worse than none.
import type { WebhookResult, WebhookSend } from '../bridge-gw/connections.js'
import type { NoAnswer } from '../shared/boardErrors.js'
import type { OutgoingRequest, Outcome } from './remote.js'

/** The adbridge level from which a bridge sends local webhooks (webhook.send). */
export const LOCAL_LEVEL = 6

export type LocalBridges = {
  /** The level of the board's connected bridge; null when it's offline. */
  levelOf: (boardId: string) => number | null
  webhook: (boardId: string, req: WebhookSend, timeoutMs: number) => Promise<WebhookResult | NoAnswer>
}

const failed = (error: string): Outcome => ({ ok: false, status: null, durationMs: 0, error, excerpt: null, retryable: false })

const NO_ANSWER: Record<NoAnswer, string> = {
  offline: 'Bridge offline',
  disconnected: 'Bridge offline',
  timeout: 'The bridge didn’t answer in time',
}

export async function sendLocal(bridges: LocalBridges, boardId: string | null, req: OutgoingRequest, retry: boolean): Promise<Outcome> {
  if (boardId === null) return failed('Pick the board whose bridge sends it')
  const level = bridges.levelOf(boardId)
  if (level === null) return failed(NO_ANSWER.offline)
  if (level < LOCAL_LEVEL) return failed('Update your bridge to send local webhooks')
  const send: WebhookSend = { method: req.method, url: req.url, headers: req.headers, timeout_ms: req.timeoutMs, retry }
  if (req.body !== null) send.body = req.body
  // Room for the bridge's one retry and its queue
  const r = await bridges.webhook(boardId, send, req.timeoutMs * (retry ? 2 : 1) + 2000)
  if (typeof r === 'string') return failed(NO_ANSWER[r])
  const status = r.status ?? null
  return {
    ok: status !== null && status >= 200 && status < 300,
    status,
    durationMs: r.duration_ms,
    error: r.error ?? null,
    excerpt: r.excerpt ?? null,
    retryable: false,
  }
}
