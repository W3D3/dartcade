import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { get } from 'svelte/store'

const URL = 'https://js-cdn.example.com/jstag/abc/def_complete.js'
const scripts = () => [...document.querySelectorAll('script')].filter(s => s.src === URL)

// Fresh module state (whether the script is loaded) per test; its storage listener goes with it
const stops: (() => void)[] = []
const load = async () => {
  const c = await import('../consent')
  return { ...c, startConsent: (o: { ask: boolean }) => void stops.push(c.startConsent(o)) }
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
})
