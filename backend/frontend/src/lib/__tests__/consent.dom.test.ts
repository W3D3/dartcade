import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { get } from 'svelte/store'

const URL = 'https://js-cdn.example.com/jstag/abc/def_complete.js'
const scripts = () => [...document.querySelectorAll('script')].filter(s => s.src === URL)

// Fresh module state (whether the script is loaded) per test; its storage listener goes with it
const stops: (() => void)[] = []
const load = async () => {
  const c = await import('../consent')
  return { ...c, startConsent: (o: { ask: boolean; wait?: boolean }) => void stops.push(c.startConsent(o)) }
}

beforeEach(() => {
  vi.resetModules()
  localStorage.clear()
  document.head.innerHTML = `<meta name="dartcade-rum" content="${URL}" />`
})

afterEach(() => {
  stops.splice(0).forEach(stop => stop())
  vi.restoreAllMocks()
  delete (window as { dtrum?: unknown }).dtrum
})

describe('RUM consent', () => {
  it('loads nothing and asks on a first visit', async () => {
    const c = await load()
    c.startConsent({ ask: true })
    expect(scripts()).toHaveLength(0)
    expect(get(c.consentOpen)).toBe(true)
  })

  it('loads the script after Accept and remembers it on the next visit', async () => {
    const c = await load()
    c.startConsent({ ask: true })
    c.decide('accepted')
    expect(scripts()).toHaveLength(1)
    expect(scripts()[0].crossOrigin).toBe('anonymous')
    expect(get(c.consentOpen)).toBe(false)

    vi.resetModules()
    document.head.innerHTML = `<meta name="dartcade-rum" content="${URL}" />`
    const next = await load()
    next.startConsent({ ask: true })
    expect(scripts()).toHaveLength(1)
    expect(get(next.consentOpen)).toBe(false)
  })

  it('never loads it after Decline, and does not ask again', async () => {
    const c = await load()
    c.startConsent({ ask: true })
    c.decide('declined')
    expect(scripts()).toHaveLength(0)

    vi.resetModules()
    const next = await load()
    next.startConsent({ ask: true })
    expect(scripts()).toHaveLength(0)
    expect(get(next.consentOpen)).toBe(false)
  })

  it('asks again when the stored choice is for an older version', async () => {
    localStorage.setItem('dartcade.consent', JSON.stringify({ version: 0, choice: 'accepted' }))
    const c = await load()
    c.startConsent({ ask: true })
    expect(scripts()).toHaveLength(0)
    expect(get(c.consentOpen)).toBe(true)
  })

  it('withdrawing disables the script, removes its cookies and storage and reloads', async () => {
    const disable = vi.fn()
    const c = await load()
    c.startConsent({ ask: true })
    c.decide('accepted')
    ;(window as { dtrum?: unknown }).dtrum = { disable }
    document.cookie = 'dtCookie=abc; path=/'
    document.cookie = 'keep=1; path=/'
    localStorage.setItem('rxVisitor', 'x')
    sessionStorage.setItem('dtSa', 'y')
    vi.spyOn(console, 'error').mockImplementation(() => {}) // jsdom: "Not implemented: navigation"
    // A frozen clock: a cookie removed by expiring it "now" would never go
    vi.spyOn(Date, 'now').mockReturnValue(Date.now())

    c.decide('declined')
    expect(disable).toHaveBeenCalledOnce()
    expect(document.cookie).not.toContain('dtCookie')
    expect(document.cookie).toContain('keep=1')
    expect(localStorage.getItem('rxVisitor')).toBeNull()
    expect(sessionStorage.getItem('dtSa')).toBeNull()
    expect(c.storedChoice()).toBe('declined')
  })

  it('the big screen never asks but follows a choice made elsewhere', async () => {
    const c = await load()
    c.startConsent({ ask: false })
    expect(get(c.consentOpen)).toBe(false)
    localStorage.setItem('dartcade.consent', JSON.stringify({ version: c.CONSENT_VERSION, choice: 'accepted' }))
    window.dispatchEvent(new StorageEvent('storage', { key: 'dartcade.consent' }))
    expect(scripts()).toHaveLength(1)
  })

  it('does nothing when the server names no script', async () => {
    document.head.innerHTML = ''
    const c = await load()
    c.startConsent({ ask: true })
    expect(get(c.consentOpen)).toBe(false)
  })

  describe('follows the account', () => {
    const at = (m: number) => new Date(Date.UTC(2026, 11, 1, 0, m)).toISOString()
    const dec = (choice: 'accepted' | 'declined', m: number, version = 1) => ({ choice, at: at(m), version })
    const fakeApi = (rumConsent?: unknown) => ({
      GET: vi.fn().mockResolvedValue({ data: rumConsent ? { rumConsent } : {} }),
      PUT: vi.fn().mockResolvedValue({ data: {} }),
    })

    it('reconcile: account only, device only, same, newest wins, old version, nothing', async () => {
      const { reconcile } = await load()
      const a = dec('accepted', 1)
      const d = dec('declined', 2)
      expect(reconcile(null, a)).toEqual({ use: a, upload: null })
      expect(reconcile(d, null)).toEqual({ use: d, upload: d })
      expect(reconcile(a, a)).toEqual({ use: a, upload: null })
      expect(reconcile(a, d)).toEqual({ use: d, upload: null })
      expect(reconcile(d, a)).toEqual({ use: d, upload: d })
      expect(reconcile(null, dec('accepted', 1, 0))).toEqual({ use: null, upload: null })
      expect(reconcile(null, null)).toEqual({ use: null, upload: null })
    })

    it("applies the account's decision to a device with none, without the banner", async () => {
      const api = fakeApi(dec('accepted', 1))
      const c = await load()
      c.startConsent({ ask: true, wait: true })
      await c.syncAccountConsent('u1', api)
      await Promise.resolve()
      expect(scripts()).toHaveLength(1)
      expect(c.storedChoice()).toBe('accepted')
      expect(get(c.consentOpen)).toBe(false)
      expect(api.PUT).not.toHaveBeenCalled()
    })

    it('uploads a device decision the account lacks, and the banner stays away', async () => {
      localStorage.setItem('dartcade.consent', JSON.stringify(dec('declined', 1)))
      const api = fakeApi()
      const c = await load()
      await c.syncAccountConsent('u1', api)
      expect(api.PUT).toHaveBeenCalledWith('/api/me/preferences', { body: { rumConsent: dec('declined', 1) } })
    })

    it("a withdrawal made on another device is seen before the script ever loads", async () => {
      localStorage.setItem('dartcade.consent', JSON.stringify(dec('accepted', 1)))
      const api = fakeApi(dec('declined', 2))
      const c = await load()
      c.startConsent({ ask: true, wait: true })
      expect(scripts()).toHaveLength(0)
      await c.syncAccountConsent('u1', api)
      await Promise.resolve()
      expect(scripts()).toHaveLength(0)
      expect(c.storedChoice()).toBe('declined')
    })

    it('a stored Accept still loads once the account has had its say', async () => {
      localStorage.setItem('dartcade.consent', JSON.stringify(dec('accepted', 1)))
      const c = await load()
      c.startConsent({ ask: true, wait: true })
      expect(scripts()).toHaveLength(0)
      c.settleConsent()
      await Promise.resolve()
      await Promise.resolve()
      expect(scripts()).toHaveLength(1)
    })

    it("another account's device decision is not uploaded: the banner asks instead", async () => {
      localStorage.setItem('dartcade.consent', JSON.stringify({ ...dec('accepted', 1), userId: 'alice' }))
      const api = fakeApi()
      const c = await load()
      await c.syncAccountConsent('bob', api)
      expect(api.PUT).not.toHaveBeenCalled()
      expect(c.storedChoice()).toBeNull()
      expect(get(c.consentOpen)).toBe(true)
    })

    it("another account's device decision gives way to this account's own", async () => {
      localStorage.setItem('dartcade.consent', JSON.stringify({ ...dec('accepted', 5), userId: 'alice' }))
      const api = fakeApi(dec('declined', 1))
      const c = await load()
      await c.syncAccountConsent('bob', api)
      expect(c.storedChoice()).toBe('declined')
      expect(api.PUT).not.toHaveBeenCalled()
    })

    it('Accept and a withdrawal are saved to the account', async () => {
      const api = fakeApi()
      const c = await load()
      c.startConsent({ ask: true })
      await c.syncAccountConsent('u1', api)
      vi.spyOn(console, 'error').mockImplementation(() => {})
      c.decide('accepted', api)
      c.decide('declined', api)
      expect(api.PUT.mock.calls.map(([, o]) => o.body.rumConsent.choice)).toEqual(['accepted', 'declined'])
    })

    it('a signed-out visitor is asked once the wait is over, nothing is sent', async () => {
      vi.useFakeTimers()
      const api = fakeApi()
      const c = await load()
      c.startConsent({ ask: true, wait: true })
      expect(get(c.consentOpen)).toBe(false)
      c.settleConsent()
      await vi.advanceTimersByTimeAsync(0)
      expect(get(c.consentOpen)).toBe(true)
      c.decide('accepted', api)
      expect(api.PUT).not.toHaveBeenCalled()
      vi.useRealTimers()
    })

    it('a slow account never holds the banner past two seconds', async () => {
      vi.useFakeTimers()
      const c = await load()
      c.startConsent({ ask: true, wait: true })
      await vi.advanceTimersByTimeAsync(2000)
      expect(get(c.consentOpen)).toBe(true)
      vi.useRealTimers()
    })
  })
})
