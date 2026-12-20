// Pure view helpers for Bob's 27: the header and rules lines, the round's target and what a round did,
// and when a miss would put the thrower out. Fed by the Bobs27Game snapshot.
import type { Bobs27Game } from '../api/game-ws'
import { plural } from '../fmt.js'
import { isHit, missWouldEnd, targetLabel, valueOf } from '$shared/bobs27'

export { isHit, targetLabel, valueOf }

/** The number whose double this round aims at (25: the bull). */
export const targetOf = (g: Pick<Bobs27Game, 'round' | 'targets'>): number => g.targets[g.round - 1]

/** "Round 7 of 21" or "Bull round". */
export const roundLabel = (g: Pick<Bobs27Game, 'round' | 'targets'>): string =>
  targetOf(g) === 25 ? 'Bull round' : `Round ${g.round} of ${g.targets.length}`

/** The rules as one line, for the header and the lobby: "D1–D20 + Bull", "D1–D20 · keep going below 0". */
export const bobs27Rules = (c: { bull: boolean; belowZero: 'out' | 'continue' }): string =>
  `D1–D20${c.bull ? ' + Bull' : ''}${c.belowZero === 'continue' ? ' · keep going below 0' : ''}`

/** "2 players · D1–D20 + Bull · Round 7 of 21". */
export const bobs27Meta = (g: Bobs27Game, players: number): string =>
  `${plural(players, 'player')} · ${bobs27Rules(g.cfg)} · ${roundLabel(g)}`

/** What a round did to the score: "+14", "−14". */
export const deltaText = (delta: number): string => (delta > 0 ? `+${delta}` : `−${-delta}`)

/** The thrower is on a round where a miss of all three darts would put them out. */
export const atRisk = (g: Bobs27Game, seat: number): boolean =>
  g.phase === 'game' &&
  g.cfg.belowZero === 'out' &&
  seat === g.currentPlayer &&
  g.hits === 0 &&
  missWouldEnd(g.seats[seat].score, targetOf(g))

/** "Out on D5". */
export const outLabel = (round: number, targets: readonly number[]): string => `Out on ${targetLabel(targets[round - 1])}`
