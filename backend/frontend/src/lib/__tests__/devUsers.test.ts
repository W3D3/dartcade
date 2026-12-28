import { describe, it, expect, vi, beforeEach } from 'vitest'

const calls: string[] = []
vi.mock('../auth.js', () => ({
  authClient: {
    signOut: vi.fn(() => {
      calls.push('signOut')
      return Promise.resolve({})
    }),
  },
}))
vi.mock('../enterApp.js', () => ({
  enterApp: vi.fn(() => {
    calls.push('enter app')
    return Promise.resolve()
  }),
}))
let ok = true
vi.mock('$lib/api', () => ({
  api: {
    POST: vi.fn((path: string, init: { body: { email: string } }) => {
      calls.push(`POST ${path} ${init.body.email}`)
      return Promise.resolve(
        ok ? { response: { ok: true } } : { response: { ok: false }, error: { error: 'Only the dev accounts sign in here' } },
      )
    }),
  },
}))

const { devAccountNamed, signInAs } = await import('../devUsers.js')
const { DEV_ACCOUNTS } = await import('$shared/devAccounts')

describe('dev users', () => {
  beforeEach(() => {
    calls.length = 0
    ok = true
  })

  it('lists Admin and the darters, each with a distinct email', () => {
    expect(DEV_ACCOUNTS.map(u => u.name)).toEqual(['Admin', 'Luke', 'Phil', 'Michael', 'Gerwyn'])
    expect(new Set(DEV_ACCOUNTS.map(u => u.email)).size).toBe(DEV_ACCOUNTS.length)
  })

  it('carries no password: the server signs them in', () => {
    for (const user of DEV_ACCOUNTS) expect(Object.keys(user).sort()).toEqual(['email', 'name'])
  })

  it('switches user: signs out, signs in through the server, then goes where they were headed', async () => {
    expect(await signInAs(DEV_ACCOUNTS[1])).toBeNull()
    expect(calls).toEqual(['signOut', 'POST /api/dev/sign-in luke@dartcade.local', 'enter app'])
  })

  it("answers the server's refusal and stays put", async () => {
    ok = false
    expect(await signInAs(DEV_ACCOUNTS[0])).toBe('Only the dev accounts sign in here')
    expect(calls).not.toContain('enter app')
  })

  it('finds the user ?as= names, any case', () => {
    expect(devAccountNamed('ADMIN')?.email).toBe('admin@dartcade.local')
    expect(devAccountNamed('luke')?.email).toBe('luke@dartcade.local')
    expect(devAccountNamed('nobody')).toBeUndefined()
    expect(devAccountNamed(null)).toBeUndefined()
  })
})
