import { normalizeIP } from '@better-auth/core/utils/ip'

/** Who a cap counts by default: the client's address, an IPv6 one by its /64 (one host can hold a whole /64), as better-auth's own limit does. */
export const clientKey = (req: { ip: string }): string => normalizeIP(req.ip)

/**
 * Per-route request caps (@fastify/rate-limit), by `clientKey` unless a tier says otherwise, on top of
 * the global cap in app.ts. Use as `config: { rateLimit: RATE.lookup }`; every tier says what it
 * protects, so what can be hammered how hard is reviewed here.
 */
export const RATE = {
  /** Costly or abusable: pairing codes, bridge install token exchange, avatar and voice-pack uploads. */
  strict: { max: 10, timeWindow: '1 minute' },
  /** Hands out a credential to a signed-in user (a bridge install token). */
  issue: { max: 20, timeWindow: '1 minute' },
  /** Looks something up by a guessable key or a typed query: lobby codes, friend search, suggestions. */
  lookup: { max: 30, timeWindow: '1 minute' },
  /** Called often by design: the name check while typing, a bridge polling for its token. */
  poll: { max: 60, timeWindow: '1 minute' },
  /** Plays a light on the player's own strip (the Test buttons): a few a second at most, per signed-in user. */
  lightTest: { max: 60, timeWindow: '1 minute', hook: 'preHandler', keyGenerator: (req: { userId: string }) => req.userId },
  /** A bug report mail to the operator: few per signed-in user, whatever the IP. */
  feedback: { max: 5, timeWindow: '1 hour', hook: 'preHandler', keyGenerator: (req: { userId: string }) => req.userId },
  /** Mails a claim link to an address a signed-in user typed: few per user, whatever the IP. */
  supporterClaim: { max: 5, timeWindow: '1 hour', hook: 'preHandler', keyGenerator: (req: { userId: string }) => req.userId },
  /** Send test on a webhook: a real request to the player's own address, per signed-in user. */
  webhookTest: { max: 20, timeWindow: '1 minute', hook: 'preHandler', keyGenerator: (req: { userId: string }) => req.userId },
  /** Rating a minigolf course: a change of mind or two, per signed-in user. */
  rating: { max: 20, timeWindow: '1 minute', hook: 'preHandler', keyGenerator: (req: { userId: string }) => req.userId },
  /** A board command (Start, Stop, Reset, Calibrate), owner's and friends' together: per board, whoever presses it. */
  boardCommand: {
    max: 20,
    timeWindow: '1 minute',
    hook: 'preHandler',
    // The route's params are the board's id: the same key for everyone pressing it
    keyGenerator: (req: { params: unknown }) => `board:${JSON.stringify(req.params)}`,
  },
} as const
