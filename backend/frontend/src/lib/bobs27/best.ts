// The viewer's best Bob's 27, for the solo screen's Personal best and its line on the score chart:
// its total and the viewer's score after each round of it. Signed out (the big screen's kiosk): none.
import { quietApi } from '$lib/api/client'

export type BestGame = { total: number; scores: number[] }

export async function loadBestGame(): Promise<BestGame | null> {
  const { data } = await quietApi.GET('/api/games/best', { params: { query: { mode: 'bobs27', stat: 'total' } } })
  const best = data?.best
  if (!best) return null
  const { data: game } = await quietApi.GET('/api/games/{id}', { params: { path: { id: best.gameId } } })
  const seat = game?.game.mySeat
  const scores = game?.detail.mode === 'bobs27' && seat != null ? game.detail.visits.filter(v => v.seat === seat).map(v => v.score) : []
  return { total: best.value, scores }
}
