import type { FastifyInstance, FastifyPluginOptions } from 'fastify'
import { fromNodeHeaders } from 'better-auth/node'
import { fromSpec } from './spec.js'
import type { Route } from './route.js'
import { ApiError } from './errors.js'
import { devAccountByEmail } from '../shared/devAccounts.js'

/** Signs in as a seeded dev account by its email; answers the session's Set-Cookie headers. */
export type DevSignIn = (email: string, headers: Headers) => Promise<Headers>

/**
 * POST /api/dev/sign-in: the one-tap sign-in of the SPA's dev buttons, so no password ships in its bundle.
 * Registered only where the dev accounts are seeded (NODE_ENV=development: local dev and every PR
 * preview); anywhere else the route does not exist (404).
 */
export function devSignInApiPlugin(
  app: FastifyInstance,
  opts: FastifyPluginOptions & { signIn: DevSignIn },
  done: (err?: Error) => void,
): void {
  app.post<Route<'devSignIn'>>(
    '/api/dev/sign-in',
    { schema: fromSpec('devSignIn'), config: { rateLimit: { max: 20, timeWindow: '1 minute' } } },
    async (req, reply) => {
      const account = devAccountByEmail(req.body.email)
      if (!account) throw new ApiError(403, { error: 'Only the dev accounts sign in here' })
      const headers = await opts.signIn(account.email, fromNodeHeaders(req.headers))
      return reply.code(204).header('set-cookie', headers.getSetCookie()).send()
    },
  )
  done()
}
