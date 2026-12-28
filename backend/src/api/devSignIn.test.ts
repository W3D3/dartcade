import { describe, it, expect, vi } from 'vitest'
import { createFastify } from './fastify.js'
import { devSignInApiPlugin, type DevSignIn } from './devSignIn.js'

describe('POST /api/dev/sign-in', () => {
  const app = async () => {
    const signIn = vi.fn<DevSignIn>(email => Promise.resolve(new Headers([['set-cookie', `session=${email}; Path=/; HttpOnly`]])))
    const a = createFastify()
    await a.register(devSignInApiPlugin, { signIn })
    return { a, signIn }
  }
  const post = (a: Awaited<ReturnType<typeof app>>['a'], email: string) =>
    a.inject({ method: 'POST', url: '/api/dev/sign-in', payload: { email } })

  it('signs in as a dev account and sets its session cookie', async () => {
    const { a, signIn } = await app()
    const res = await post(a, ' Admin@dartcade.local ')
    expect(res.statusCode).toBe(204)
    expect(res.headers['set-cookie']).toEqual(['session=admin@dartcade.local; Path=/; HttpOnly'])
    expect(signIn).toHaveBeenCalledWith('admin@dartcade.local', expect.any(Headers))
  })

  it('refuses any other account', async () => {
    const { a, signIn } = await app()
    expect((await post(a, 'someone@x.org')).statusCode).toBe(403)
    expect(signIn).not.toHaveBeenCalled()
  })
})
