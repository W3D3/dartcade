// A Coach page list row for the tests, Leg `leg` of game `gameId`: a clean win in a 501 first-to-2
// game against Lena; `o` changes any field.
import type { CoachLegRow } from '$lib/api'

/** A list row of game `gameId`'s leg `leg` */
export function legRow(gameId: string, leg: number, o: Partial<CoachLegRow> = {}): CoachLegRow {
  return {
    gameId,
    leg,
    finishedAt: new Date(2025, 10, 5, 21, 14).toISOString(),
    opponents: ['Lena'],
    won: true,
    darts: 15,
    average: 100.2,
    lowVisits: 0,
    badSetups: 0,
    missedDoubles: 0,
    clean: true,
    grades: { scoring: 'A', setup: null, doubling: 'B' },
    config: { startScore: 501, inMode: 'straight', outMode: 'double', firstTo: 2 },
    ranked: false,
    lobby: null,
    gameWon: true,
    legsWon: 2,
    legsPlayed: 3,
    ...o,
  }
}
