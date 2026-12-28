import { describe, it, expect, vi, afterEach } from 'vitest'
import { render } from 'svelte/server'

vi.mock('svelte-spa-router', async () => {
  const { writable } = await import('svelte/store')
  return { push: vi.fn(), querystring: writable('') }
})

// A plain store instead of the one loading from the backend
vi.mock('$lib/preview', async () => ({ preview: (await import('svelte/store')).writable(null) }))

const { preview } = await import('$lib/preview')
const { default: AccountCard } = await import('../components/settings/AccountCard.svelte')
const { currentUser } = await import('../auth.js')

const me = (email: string | null) =>
  ({ id: 'u1', name: 'Lena', email, signInMethods: ['discord'], createdAt: '2026-08-01T10:00:00.000Z' }) as unknown as Parameters<
    typeof currentUser.set
  >[0]

describe('AccountCard', () => {
  afterEach(() => {
    currentUser.set(null)
    preview.set(null)
  })

  it('shows the email', () => {
    currentUser.set(me('lena@example.org'))
    expect(render(AccountCard).body).toContain('lena@example.org')
  })

  it('says Discord shared none when the account has no email', () => {
    currentUser.set(me(null))
    expect(render(AccountCard).body).toContain('Not shared by Discord')
  })

  it('offers Delete account, except on a PR preview, which says why', () => {
    currentUser.set(me('admin@dartcade.local'))
    expect(render(AccountCard).body).toContain('Delete account')
    preview.set({ pr: 969, url: 'https://github.com/W3D3/dartcade/pull/969' })
    const body = render(AccountCard).body
    expect(body).not.toContain('Delete account')
    expect(body).toContain('not available on preview deployments')
  })
})
