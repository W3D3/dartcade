import { describe, expect, it } from 'vitest'
import { kofi } from './kofi.js'
import { donorEmail, maskEmail } from './provider.js'

const read = (event: object) => kofi.read({ data: JSON.stringify(event) }, 'secret')
const event = (over: object = {}) => ({
  verification_token: 'secret',
  message_id: 'm1',
  kofi_transaction_id: 't1',
  type: 'Donation',
  email: 'a@b.co',
  amount: '3.00',
  currency: 'eur',
  ...over,
})

describe('Ko-fi', () => {
  it('reads the amount in cents, whatever its decimals', () => {
    for (const [amount, cents] of [
      ['3.00', 300],
      ['12.5', 1250],
      ['7', 700],
      [4.25, 425],
      ['0.01', 1],
    ] as const) {
      expect(read(event({ amount })), String(amount)).toMatchObject({ amountCents: cents, currency: 'EUR' })
    }
    for (const amount of ['-1', '1.234', '', 'free', '1e3']) expect(read(event({ amount })), amount).toBe('malformed')
  })

  it('checks the token before the shape, and refuses an event without one', () => {
    expect(read(event({ verification_token: 'nope', amount: 'bad' }))).toBe('unauthorized')
    expect(read({ type: 'Donation' })).toBe('malformed')
    expect(kofi.read({ data: '{' }, 'secret')).toBe('malformed')
    expect(kofi.read({}, 'secret')).toBe('malformed')
  })
})

describe('donor emails', () => {
  it('matches in lower case and drops what is no address', () => {
    expect(donorEmail('  Ann@Example.COM ')).toBe('ann@example.com')
    expect(donorEmail('')).toBeNull()
    expect(donorEmail(null)).toBeNull()
    expect(donorEmail('not an address')).toBeNull()
  })

  it('masks one for admins', () => {
    expect(maskEmail('anna@gmail.com')).toBe('a***@g***.com')
    expect(maskEmail('x@localhost')).toBe('x***@l***')
    expect(maskEmail(null)).toBeNull()
  })
})
