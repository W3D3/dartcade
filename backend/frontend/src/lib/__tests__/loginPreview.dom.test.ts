import { describe, it, expect, vi, afterEach } from 'vitest'
import { mount, unmount, flushSync } from 'svelte'

vi.mock('svelte-spa-router', async () => {
  const { writable } = await import('svelte/store')
  return { push: vi.fn(), querystring: writable('') }
})
// A plain store instead of the one loading from the backend
vi.mock('$lib/preview', async () => ({ preview: (await import('svelte/store')).writable(null) }))

const { preview } = await import('$lib/preview')
const { default: Login } = await import('../../routes/Login.svelte')

describe('Login on a PR preview', () => {
  let app: ReturnType<typeof mount> | undefined
  afterEach(() => {
    if (app) void unmount(app)
    app = undefined
    document.body.innerHTML = ''
    preview.set(null)
  })
  const render = () => {
    app = mount(Login, { target: document.body })
    flushSync()
    return { body: document.body.innerHTML }
  }

  it('offers the test accounts above the normal form', () => {
    preview.set({ pr: 969, url: 'https://github.com/W3D3/dartcade/pull/969' })
    const body = render().body
    expect(body).toContain('Preview of PR #969')
    expect(body).toContain('Continue as Admin')
    expect(body.indexOf('Continue as Admin')).toBeLessThan(body.indexOf('type="password"'))
  })

  it('shows only the normal form in production', () => {
    const body = render().body
    expect(body).not.toContain('Continue as Admin')
    expect(body).toContain('type="password"')
  })
})

describe('takeAsParam', () => {
  it("reads ?as= from the hash's query or the page's, and takes the page's off the address", async () => {
    const { takeAsParam } = await import('$lib/devUsers')
    history.replaceState(null, '', '/?as=luke&x=1#/stats')
    expect(takeAsParam('')?.email).toBe('luke@dartcade.local')
    expect(location.search).toBe('?x=1')
    expect(location.hash).toBe('#/stats')
    expect(takeAsParam('as=Admin')?.email).toBe('admin@dartcade.local')
    expect(takeAsParam('')).toBeUndefined()
    expect(takeAsParam('as=nobody')).toBeUndefined()
  })
})
