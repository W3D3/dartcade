import { describe, expect, it, vi } from 'vitest'
import { render } from 'svelte/server'
import SupportButton from '../components/SupportButton.svelte'
import SupportPage from '../../routes/Support.svelte'

const info = vi.hoisted(() => ({
  support: null as { providers: { id: string; label: string; description: string; url: string }[] } | null,
}))

vi.mock('$lib/authInfo', async () => ({ authInfo: (await import('svelte/store')).readable(info) }))
vi.mock('$lib/components/Layout.svelte', async () => ({ default: (await import('./stubLayout.svelte')).default }))

const kofi = { id: 'kofi', label: 'Ko-fi', description: 'One-off tip, card or PayPal', url: 'https://ko-fi.com/dartcade' }
const patreon = { id: 'patreon', label: 'Patreon', description: 'Monthly, no perks', url: 'https://www.patreon.com/dartcade' }
const paypal = { id: 'paypal', label: 'PayPal', description: 'One-off', url: 'https://paypal.me/dartcade' }

describe('Support Dartcade', () => {
  it('shows no nav entry when no provider is set', () => {
    info.support = null
    expect(render(SupportButton).body).not.toContain('Support')
  })

  it('links the nav entry to the page, not a provider', () => {
    info.support = { providers: [kofi] }
    expect(render(SupportButton).body).toContain('href="#/support"')
    expect(render(SupportButton, { props: { variant: 'small' } }).body).not.toContain('>Support Dartcade')
  })

  it('marks the link and its heart for the pink hover and the fill', () => {
    info.support = { providers: [kofi] }
    const body = render(SupportButton).body
    expect(body).toMatch(/class="support-link /)
    expect(body).toMatch(/class="[^"]*support-heart/)
  })

  it('lists each provider as a plain external link, in order', () => {
    info.support = { providers: [kofi, paypal, patreon] }
    const body = render(SupportPage).body
    for (const p of [kofi, paypal, patreon]) {
      expect(body).toContain(`href="${p.url}"`)
      expect(body).toContain(p.description)
    }
    expect(body.indexOf('Ko-fi')).toBeLessThan(body.indexOf('PayPal'))
    expect(body.indexOf('PayPal')).toBeLessThan(body.indexOf('Patreon'))
    expect(body.match(/target="_blank"/g)).toHaveLength(3)
    expect(body.match(/rel="noopener noreferrer"/g)).toHaveLength(3)
    expect(body).not.toContain('<iframe')
    expect(body).not.toContain('<script')
    expect(body).toContain('Nothing is behind a paywall')
  })

  it('has no donation links when the deployment has none', () => {
    info.support = null
    const body = render(SupportPage).body
    expect(body).not.toContain('target="_blank"')
    expect(body).not.toContain('Nothing is behind a paywall')
  })
})
