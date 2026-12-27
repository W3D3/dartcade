import { describe, expect, it } from 'vitest'
import type { WebhookSend } from '../bridge-gw/connections.js'
import { LOCAL_LEVEL, sendLocal, type LocalBridges } from './local.js'
import type { OutgoingRequest } from './remote.js'

const req: OutgoingRequest = {
  method: 'POST',
  url: 'http://192.168.0.123:8123/api/webhook/x',
  headers: { authorization: 'Bearer t' },
  body: '{"score":140}',
  timeoutMs: 3000,
}

function bridges(level: number | null, answer: Awaited<ReturnType<LocalBridges['webhook']>>) {
  const asked: { boardId: string; send: WebhookSend; timeoutMs: number }[] = []
  const b: LocalBridges = {
    levelOf: () => level,
    webhook: (boardId, send, timeoutMs) => {
      asked.push({ boardId, send, timeoutMs })
      return Promise.resolve(answer)
    },
  }
  return { b, asked }
}

describe('sendLocal', () => {
  it('hands the rendered request to a bridge that can send it, and reads its result', async () => {
    const { b, asked } = bridges(LOCAL_LEVEL, { id: 'x', status: 200, duration_ms: 41, excerpt: 'ok' })
    expect(await sendLocal(b, 'board-a', req, false)).toEqual({
      ok: true,
      status: 200,
      durationMs: 41,
      error: null,
      excerpt: 'ok',
      retryable: false,
    })
    expect(asked).toEqual([
      {
        boardId: 'board-a',
        send: {
          method: 'POST',
          url: req.url,
          headers: { authorization: 'Bearer t' },
          body: '{"score":140}',
          timeout_ms: 3000,
          retry: false,
        },
        timeoutMs: 5000,
      },
    ])
  })

  it('waits long enough for the bridge’s one retry', async () => {
    const { b, asked } = bridges(LOCAL_LEVEL, { id: 'x', duration_ms: 3000, error: 'Could not connect' })
    expect(await sendLocal(b, 'board-a', { ...req, body: null }, true)).toMatchObject({
      ok: false,
      status: null,
      error: 'Could not connect',
    })
    expect(asked[0].send).not.toHaveProperty('body')
    expect(asked[0].timeoutMs).toBe(8000)
  })

  it('sends nothing without a board, to an offline bridge or to one too old', async () => {
    for (const [board, level, error] of [
      [null, LOCAL_LEVEL, 'Pick the board whose bridge sends it'],
      ['board-a', null, 'Bridge offline'],
      ['board-a', LOCAL_LEVEL - 1, 'Update your bridge to send local webhooks'],
    ] as const) {
      const { b, asked } = bridges(level, 'offline')
      expect(await sendLocal(b, board, req, false)).toMatchObject({ ok: false, error })
      expect(asked).toEqual([])
    }
  })

  it('reads a bridge that dropped or never answered', async () => {
    expect((await sendLocal(bridges(LOCAL_LEVEL, 'disconnected').b, 'board-a', req, false)).error).toBe('Bridge offline')
    expect((await sendLocal(bridges(LOCAL_LEVEL, 'timeout').b, 'board-a', req, false)).error).toBe('The bridge didn’t answer in time')
  })
})
