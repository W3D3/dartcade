import type { FastifyInstance } from 'fastify'

// Enforced now: nothing in the app needs more. The big screen frames the app itself, so 'self'.
const ENFORCED = "frame-ancestors 'self'; object-src 'none'; base-uri 'self'"

/**
 * The full policy, sent as Report-Only until the app (and the RUM script, when set) has run under
 * it without reports; then it moves into ENFORCED. Inline styles: the boot screen and Svelte's
 * style attributes. 'wasm-unsafe-eval': Rapier's physics (Minigolf).
 */
export function reportOnlyPolicy(rumUrl: string | null): string {
  const rum = rumUrl ? ` ${new URL(rumUrl).origin}` : ''
  return [
    "default-src 'self'",
    `script-src 'self' 'wasm-unsafe-eval'${rum}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self' data:",
    `connect-src 'self'${rum}`,
    "media-src 'self' data: blob:",
    "worker-src 'self' blob:",
    "frame-src 'self'",
    "form-action 'self'",
    ENFORCED,
  ].join('; ')
}

/**
 * Headers on every response. HSTS only when the request reached us over https (directly, or as
 * the trusted proxy's X-Forwarded-Proto says), never on plain http, where a browser ignores it anyway.
 * A route that sets its own policy (the dungeon art) keeps it.
 */
export function registerSecurityHeaders(app: FastifyInstance, rumUrl: string | null): void {
  const reportOnly = reportOnlyPolicy(rumUrl)
  app.addHook('onSend', (req, reply, payload, done) => {
    reply.header('x-content-type-options', 'nosniff')
    reply.header('referrer-policy', 'strict-origin-when-cross-origin')
    reply.header('x-frame-options', 'SAMEORIGIN')
    if (!reply.hasHeader('content-security-policy')) {
      reply.header('content-security-policy', ENFORCED)
      reply.header('content-security-policy-report-only', reportOnly)
    }
    if (req.protocol === 'https') reply.header('strict-transport-security', 'max-age=31536000')
    done(null, payload)
  })
}
