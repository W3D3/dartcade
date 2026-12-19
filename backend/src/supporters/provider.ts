// Donation platforms whose webhooks report donations (Ko-fi today). Each reads its own request into
// one Donation; storing it and giving the Supporter badge is the same for all (db/supporters.ts).
// Adding one (PayPal, Patreon): a DonationProvider, its route in api/supporters.ts (`webhook`) and the spec.
import { createHash, timingSafeEqual } from 'node:crypto'

/** A donation as a platform reported it: any amount counts, the amount is kept for admins only. */
export type Donation = {
  provider: string
  /** The platform's id for the payment, unique per provider: a redelivered webhook records nothing new */
  externalId: string
  kind: 'donation' | 'subscription' | 'shop_order' | 'commission'
  /** Lower case, or null when the platform sent none */
  email: string | null
  amountCents: number
  /** ISO 4217, upper case */
  currency: string
}

export interface DonationProvider {
  /** Its id in supporter_donations.provider and its webhook route, POST /api/webhooks/<id> */
  id: string
  /** The env var holding the operator's secret for it; unset, its webhook is off (404) */
  secretEnv: string
  /**
   * The donation the request body reports. 'unauthorized' when it does not carry `secret`,
   * 'malformed' when it is not the platform's shape.
   */
  read(body: unknown, secret: string): Donation | 'unauthorized' | 'malformed'
}

/** Constant-time comparison of a secret the request sent with the configured one. */
export function sameSecret(sent: string, secret: string): boolean {
  // Hashed first, so both sides have the same length and the length leaks nothing
  const digest = (s: string) => createHash('sha256').update(s).digest()
  return timingSafeEqual(digest(sent), digest(secret))
}

/** The email of a donor, for matching: trimmed, lower case; null when it is no address. */
export function donorEmail(raw: string | null | undefined): string | null {
  const email = raw?.trim().toLowerCase() ?? ''
  return /^[^\s@]+@[^\s@]+$/.test(email) ? email : null
}

/** 'a***@g***.com': enough for an admin to tell donations apart, never the address. */
export function maskEmail(email: string | null): string | null {
  if (!email) return null
  const [local, domain] = email.split('@')
  const dot = domain.lastIndexOf('.')
  const host = dot > 0 ? domain.slice(0, dot) : domain
  const tld = dot > 0 ? domain.slice(dot) : ''
  return `${local.slice(0, 1)}***@${host.slice(0, 1)}***${tld}`
}
