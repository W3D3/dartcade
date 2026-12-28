// The accounts the backend seeds in development and on PR previews (auth/devAccounts.ts), offered by the
// SPA's one-tap sign-in. No passwords here: the SPA signs in through POST /api/dev/sign-in.

export type DevAccount = { name: string; email: string }

export const DEV_ADMIN_EMAIL = 'admin@dartcade.local'

export const DEV_ACCOUNTS: readonly DevAccount[] = [
  { name: 'Admin', email: DEV_ADMIN_EMAIL },
  ...['Luke', 'Phil', 'Michael', 'Gerwyn'].map(name => ({ name, email: `${name.toLowerCase()}@dartcade.local` })),
]

export const devAccountByEmail = (email: string): DevAccount | undefined => DEV_ACCOUNTS.find(a => a.email === email.trim().toLowerCase())

/** The words a preview answers for what it refuses (POST /api/dev/sign-in's 403s, the locked account settings). */
export const PREVIEW_REFUSAL = 'Not available on preview deployments'
