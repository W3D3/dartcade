import { describe, it, expect } from 'vitest'
import { clientKey } from './rateLimits.js'

describe('clientKey', () => {
  it('counts an IPv6 client by its /64', () => {
    expect(clientKey({ ip: '2001:db8:1:2::1' })).toBe(clientKey({ ip: '2001:db8:1:2:ffff:ffff:ffff:9' }))
    expect(clientKey({ ip: '2001:db8:1:2::1' })).not.toBe(clientKey({ ip: '2001:db8:1:3::1' }))
  })

  it('keeps an IPv4 client by its address, also when it arrives IPv4-mapped', () => {
    expect(clientKey({ ip: '192.0.2.1' })).toBe('192.0.2.1')
    expect(clientKey({ ip: '::ffff:192.0.2.1' })).toBe('192.0.2.1')
    expect(clientKey({ ip: '192.0.2.1' })).not.toBe(clientKey({ ip: '192.0.2.2' }))
  })
})
