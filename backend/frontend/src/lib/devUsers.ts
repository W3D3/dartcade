// One-tap sign-in as the accounts the backend seeds in development and on PR previews (auth/devAccounts.ts).
// Shown only in a dev build or on a preview; production has no such accounts and no /api/dev/sign-in.
import { api } from '$lib/api'
import { DEV_ACCOUNTS, type DevAccount } from '$shared/devAccounts'
import { authClient } from './auth.js'
import { enterApp } from './enterApp.js'
import { clearBests } from './p121/best.js'
import { derived } from 'svelte/store'
import { preview } from './preview.js'

/** Whether the dev accounts exist here: a dev build, or a PR preview (whose production-built bundle learns it from /api/preview). */
export const devSignIn = derived(preview, p => import.meta.env.DEV || p !== null)

/** The dev account `?as=<name>` names (`admin`, `luke`, …), if any. */
export const devAccountNamed = (name: string | null): DevAccount | undefined =>
  name ? DEV_ACCOUNTS.find(a => a.name.toLowerCase() === name.trim().toLowerCase()) : undefined

/**
 * The account a preview link signs straight in as: `?as=` in the hash's query (`#/login?as=admin`) or
 * the page's (`/?as=luke#/stats`). The page's is taken off the address, so signing out later doesn't
 * sign straight back in.
 */
export function takeAsParam(hashQuery: string): DevAccount | undefined {
  const page = new URLSearchParams(location.search)
  const account = devAccountNamed(new URLSearchParams(hashQuery).get('as') ?? page.get('as'))
  if (page.has('as')) {
    const rest = new URLSearchParams([...page].filter(([key]) => key !== 'as')).toString()
    history.replaceState(history.state, '', `${location.pathname}${rest ? `?${rest}` : ''}${location.hash}`)
  }
  return account
}

/** Signs out whoever is signed in, then in as `user`, and goes where they were headed. Returns an error message or null. */
export async function signInAs(user: DevAccount): Promise<string | null> {
  await authClient.signOut().catch(() => undefined)
  clearBests()
  const res = await api.POST('/api/dev/sign-in', { body: { email: user.email } })
  if (!res.response.ok) return res.error?.error ?? 'Sign-in failed'
  await enterApp()
  return null
}
