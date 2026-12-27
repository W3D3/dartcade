import { describe, expect, it } from 'vitest'
import { draftProblems } from '$lib/webhooks/model'
import { PRESETS, fromPreset } from '$lib/webhooks/presets'

const BOARDS = [
  { id: 'old', canSendWebhooks: false },
  { id: 'new', canSendWebhooks: true },
]

describe('webhook presets', () => {
  it('each holds up against the server’s schema but for what only the player knows', () => {
    for (const p of PRESETS) {
      const d = { ...fromPreset(p, BOARDS), url: 'http://192.168.0.123:8123/x' }
      expect([...draftProblems(d).keys()], p.id).toEqual([])
    }
  })

  it('starts a local one on the first board whose bridge can send it', () => {
    const ha = PRESETS.find(p => p.id === 'ha-webhook')
    if (!ha) throw new Error('no Home Assistant preset')
    expect(fromPreset(ha, BOARDS)).toMatchObject({ target: 'local', boardId: 'new', timeoutMs: 3000 })
    expect(fromPreset(ha, []).boardId).toBeNull()
  })

  it('leaves the address to fill in where there is no sensible default', () => {
    const chat = PRESETS.find(p => p.id === 'chat')
    if (!chat) throw new Error('no chat preset')
    expect(draftProblems(fromPreset(chat, BOARDS)).get('url')).toBe('Not a web address')
  })
})
