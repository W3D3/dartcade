// Killer's words for the header, the rules line and the lobby, from the config and the view.
import type { KillerGame } from '../api'
import type { KillerRing } from '$shared/killer'

export const RING_NAME: Record<KillerRing, string> = { double: 'doubles', treble: 'trebles', segment: 'whole segment' }

/** "3 lives · doubles" */
export const killerRules = (c: { lives: number; ring: KillerRing }): string =>
  `${c.lives} ${c.lives === 1 ? 'life' : 'lives'} · ${RING_NAME[c.ring]}`

/** The match header: "5 players · 3 lives · doubles · Round 6", or "· drawing numbers" before the game. */
export function killerMeta(g: Pick<KillerGame, 'config' | 'phase' | 'round'>, players: number): string {
  const when = g.phase === 'draw' ? 'drawing numbers' : `Round ${g.round}`
  return `${players} players · ${killerRules(g.config)} · ${when}`
}
