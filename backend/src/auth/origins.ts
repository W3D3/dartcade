/** BETTER_AUTH_TRUSTED_ORIGINS: the other origins the app's pages are served from. */
export const trustedOrigins =
  process.env.BETTER_AUTH_TRUSTED_ORIGINS?.split(',')
    .map(s => s.trim())
    .filter(Boolean) ?? []

/** The origins the app's pages come from, besides a request's own: BETTER_AUTH_URL's and the trusted ones. */
export const appOrigins = [...(process.env.BETTER_AUTH_URL ? [new URL(process.env.BETTER_AUTH_URL).origin] : []), ...trustedOrigins]
