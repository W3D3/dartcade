import { describe, expect, it } from 'vitest'
import { supportInfo } from './config.js'
import { SUPPORT_PROVIDERS } from './providers.js'

describe('SUPPORT_PROVIDERS', () => {
  it('has unique ids and env variables', () => {
    expect(new Set(SUPPORT_PROVIDERS.map(p => p.id)).size).toBe(SUPPORT_PROVIDERS.length)
    expect(new Set(SUPPORT_PROVIDERS.map(p => p.env)).size).toBe(SUPPORT_PROVIDERS.length)
  })
})

describe('supportInfo', () => {
  it('is null when no provider is set', () => {
    expect(supportInfo({})).toBeNull()
  })

  it.each([[undefined], [''], ['  '], ['http://ko-fi.com/x'], ['javascript:alert(1)'], ['ko-fi.com/x']])('ignores %j', raw => {
    expect(supportInfo({ SUPPORT_KOFI_URL: raw })).toBeNull()
  })

  it('lists one provider with its label and description', () => {
    expect(supportInfo({ SUPPORT_KOFI_URL: ' https://ko-fi.com/dartcade ' })).toEqual({
      providers: [{ id: 'kofi', label: 'Ko-fi', description: 'One-off tip, card or PayPal', url: 'https://ko-fi.com/dartcade' }],
    })
  })

  it('reads every provider in the list order and skips a bad one', () => {
    const env = Object.fromEntries(SUPPORT_PROVIDERS.map(p => [p.env, `https://example.org/${p.id}`]))
    env.SUPPORT_PAYPAL_URL = 'http://insecure.example'
    expect(supportInfo(env)?.providers.map(p => p.id)).toEqual(['kofi', 'patreon', 'github', 'liberapay'])
  })

  it('ignores the old single-link variable', () => {
    expect(supportInfo({ SUPPORT_URL: 'https://ko-fi.com/x' })).toBeNull()
  })
})
