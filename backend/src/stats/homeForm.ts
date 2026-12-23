// Home's Your form card: the player's last PROFILE_AVERAGE_LEGS X01 legs, compared with the ones before.
import { legsAverage, type LegRow } from '../db/ranked.js'
import type { components } from '../schema/api.js'
import { PROFILE_AVERAGE_LEGS } from '../shared/avgClass.js'

const BLOCK = 10

/** The form over the newest PROFILE_AVERAGE_LEGS of `legs` (newest first; up to twice that, the rest is "before"); null: still being counted. */
export function homeForm(legs: readonly LegRow[] | null): components['schemas']['HomeForm'] {
  if (legs === null) return { legs: null, average: null, previous: null, checkoutRate: null, bestCheckout: null, blocks: [] }
  const current = legs.slice(0, PROFILE_AVERAGE_LEGS)
  const tries = current.reduce((n, l) => n + l.tries, 0)
  const checkouts = current.flatMap(l => (l.checkout === null ? [] : [l.checkout]))
  const oldestFirst = [...current].reverse()
  // Blocks end on the newest leg, so a short block is the oldest
  const first = oldestFirst.length % BLOCK || BLOCK
  const blocks = oldestFirst.length === 0 ? [] : [oldestFirst.slice(0, first)]
  for (let i = first; i < oldestFirst.length; i += BLOCK) blocks.push(oldestFirst.slice(i, i + BLOCK))
  return {
    legs: current.length,
    average: legsAverage(current),
    previous: legsAverage(legs.slice(PROFILE_AVERAGE_LEGS, 2 * PROFILE_AVERAGE_LEGS)),
    checkoutRate: tries > 0 ? checkouts.length / tries : null,
    bestCheckout: checkouts.length > 0 ? Math.max(...checkouts) : null,
    blocks: blocks.flatMap(b => {
      const a = legsAverage(b)
      return a === null ? [] : [a]
    }),
  }
}
