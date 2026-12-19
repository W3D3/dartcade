// The Supporter badge's claim (Settings → Profile) and the admins' unmatched donations (#/admin/donations).
import { api } from '$lib/api'
import type { components } from '$lib/api/schema'

export type UnmatchedDonations = components['schemas']['UnmatchedDonations']

/** The query parameter the mailed claim link carries its token in (`#/settings/profile?supporter=…`). */
export const CLAIM_PARAM = 'supporter'

/** Asks for a claim link to `email`. Null when sent (or not, the server won't say); else the message to show. */
export async function requestClaim(email: string): Promise<string | null> {
  const res = await api.POST('/api/me/supporter/claim', { body: { email: email.trim() } })
  if (res.response.ok) return null
  if (res.response.status === 429) return 'Too many tries. Wait an hour and try again.'
  return res.error?.error ?? 'Something went wrong. Try again.'
}

/** Opens a claim link. Null when the badge is yours; else the message to show. */
export async function confirmClaim(token: string): Promise<string | null> {
  const res = await api.POST('/api/me/supporter/claim/confirm', { body: { token } })
  if (res.response.ok) return null
  if (res.response.status === 409) return 'This link has expired or was already used. Ask for a new one.'
  return res.error?.error ?? 'Something went wrong. Try again.'
}

export async function listUnmatched(): Promise<UnmatchedDonations | null> {
  return (await api.GET('/api/admin/donations')).data ?? null
}

/** Hands a donation to an account. Null when done; else the message to show. */
export async function assignDonation(id: string, userId: string): Promise<string | null> {
  const res = await api.POST('/api/admin/donations/{id}/assign', { params: { path: { id } }, body: { userId } })
  return res.response.ok ? null : (res.error?.error ?? 'Something went wrong.')
}

/** "Donation", "Shop order": a donation's kind in words. */
export const KIND_LABEL: Record<UnmatchedDonations['donations'][number]['kind'], string> = {
  donation: 'Donation',
  subscription: 'Membership',
  shop_order: 'Shop order',
  commission: 'Commission',
}
