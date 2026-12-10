import { describe, it, expect } from 'vitest'
import { supportsBots } from './index.js'

describe('supportsBots', () => {
  it('is true for x01: its module defines botTarget', () => {
    expect(supportsBots('x01')).toBe(true)
  })

  it('is true for cricket: its module defines botTarget', () => {
    expect(supportsBots('cricket')).toBe(true)
  })

  it('is false for minigolf: it has no botTarget', () => {
    expect(supportsBots('minigolf')).toBe(false)
  })

  it('is false for an unknown or unpicked game id', () => {
    expect(supportsBots('nonsense')).toBe(false)
    expect(supportsBots('')).toBe(false)
  })
})
