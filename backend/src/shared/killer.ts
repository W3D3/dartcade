// Killer's ring rule, shared by the game and the SPA (board highlights, the dart line).

/** Which part of a number counts: its double (classic), its treble, or the whole segment. */
export type KillerRing = 'double' | 'treble' | 'segment'

/** What a hit on your own number does once you are a killer. */
export type KillerOwnHit = 'lose' | 'nothing' | 'heal'

/**
 * The hits a dart scores on `target` for the ring: one for its double (or treble); on the whole
 * segment, a single is one, a double two and a treble three. The bull is nobody's number.
 */
export function hitsOn(segment: { number: number; multiplier: number }, target: number, ring: KillerRing): number {
  if (segment.number !== target || segment.multiplier === 0) return 0
  if (ring === 'segment') return segment.multiplier
  return segment.multiplier === (ring === 'double' ? 2 : 3) ? 1 : 0
}

/** The ring's label for a number: D14, T14, or 14 for the whole segment. */
export const ringLabel = (number: number, ring: KillerRing): string => `${ring === 'double' ? 'D' : ring === 'treble' ? 'T' : ''}${number}`
