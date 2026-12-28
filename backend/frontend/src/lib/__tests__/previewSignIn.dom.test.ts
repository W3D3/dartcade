import { describe, it, expect, vi, afterEach } from 'vitest'
import { mount, unmount, flushSync } from 'svelte'

const signInAs = vi.fn((_: { email: string }) => Promise.resolve<string | null>(null))
vi.mock('$lib/devUsers', async orig => ({ ...(await orig<typeof import('$lib/devUsers')>()), signInAs }))

const { default: PreviewSignIn } = await import('../components/PreviewSignIn.svelte')
const { DEV_ACCOUNTS } = await import('$shared/devAccounts')

let app: ReturnType<typeof mount> | undefined
afterEach(() => {
  if (app) void unmount(app)
  app = undefined
  document.body.innerHTML = ''
  signInAs.mockClear()
})

const show = (auto?: (typeof DEV_ACCOUNTS)[number]) => {
  app = mount(PreviewSignIn, { target: document.body, props: { pr: 969, auto } })
  flushSync()
}
const button = (name: string) => [...document.querySelectorAll('button')].find(b => b.textContent.trim() === name)!

describe('PreviewSignIn', () => {
  it('names the PR and offers Admin first, then every darter', () => {
    show()
    expect(document.body.textContent).toContain('Preview of PR #969')
    expect([...document.querySelectorAll('button')].map(b => b.textContent.trim())).toEqual([
      'Continue as Admin',
      'Luke',
      'Phil',
      'Michael',
      'Gerwyn',
    ])
    expect(signInAs).not.toHaveBeenCalled()
  })

  it('signs in as the account tapped', () => {
    show()
    button('Phil').click()
    expect(signInAs).toHaveBeenCalledWith(expect.objectContaining({ email: 'phil@dartcade.local' }))
  })

  it('signs straight in as the ?as= account', () => {
    show(DEV_ACCOUNTS[0])
    expect(signInAs).toHaveBeenCalledWith(expect.objectContaining({ email: 'admin@dartcade.local' }))
  })

  it("shows the server's refusal", async () => {
    signInAs.mockResolvedValueOnce('Sign-in failed')
    show()
    button('Continue as Admin').click()
    await vi.waitFor(() => expect(document.body.textContent).toContain('Sign-in failed'))
  })
})
