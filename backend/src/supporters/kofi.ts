// Ko-fi's webhook (set up on ko-fi.com/manage/webhooks; https://help.ko-fi.com/hc/en-us/articles/360004162298):
// a POST, application/x-www-form-urlencoded, with one field `data` holding the event as JSON. The event
// carries the verification token Ko-fi shows the creator, which is the only proof it came from Ko-fi.
// Every type (Donation, Subscription, Shop Order, Commission) is a payment and counts; Ko-fi sends
// nothing for a refund, so taking a badge back stays an admin's job.
import { z } from 'zod'
import { donorEmail, sameSecret, type Donation, type DonationProvider } from './provider.js'

const Type = z.enum(['Donation', 'Subscription', 'Shop Order', 'Commission'])
const KINDS: Record<z.infer<typeof Type>, Donation['kind']> = {
  Donation: 'donation',
  Subscription: 'subscription',
  'Shop Order': 'shop_order',
  Commission: 'commission',
}

// "3.00": Ko-fi sends the amount as a string with the decimals
const Amount = z.union([z.string(), z.number()]).transform((v, ctx) => {
  const text = String(v).trim()
  if (!/^\d{1,9}(\.\d{1,2})?$/.test(text)) {
    ctx.addIssue({ code: 'custom', message: 'not an amount' })
    return z.NEVER
  }
  return Math.round(Number(text) * 100)
})

const Event = z.object({
  verification_token: z.string(),
  message_id: z.string().min(1).max(200),
  kofi_transaction_id: z.string().min(1).max(200),
  type: Type,
  email: z.string().max(320).nullish(),
  amount: Amount,
  currency: z
    .string()
    .regex(/^[A-Za-z]{3}$/)
    .transform(c => c.toUpperCase()),
})

const Form = z.object({ data: z.string().max(32_768) })

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text)
  } catch {
    return undefined
  }
}

export const kofi: DonationProvider = {
  id: 'kofi',
  secretEnv: 'KOFI_WEBHOOK_TOKEN',
  read(body, secret) {
    const form = Form.safeParse(body)
    if (!form.success) return 'malformed'
    const json = parseJson(form.data.data)
    // The token first: a stranger learns nothing about which shape we accept
    const token = z.object({ verification_token: z.string() }).safeParse(json)
    if (!token.success) return 'malformed'
    if (!sameSecret(token.data.verification_token, secret)) return 'unauthorized'
    const event = Event.safeParse(json)
    if (!event.success) return 'malformed'
    const e = event.data
    return {
      provider: 'kofi',
      externalId: e.kofi_transaction_id,
      kind: KINDS[e.type],
      email: donorEmail(e.email),
      amountCents: e.amount,
      currency: e.currency,
    }
  },
}
