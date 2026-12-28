// The manual advance: "Next player" when the visit is over (or without a board),
// otherwise the quiet "Skip to next" (on a board the takeout advances by itself).
// A visit that wins the game waits for "Finish game" or, on a board, its darts being pulled,
// so a misread dart can still be corrected first. A visit that wins a leg (but not the match)
// shows "Next leg" instead. The visit that hands over to the enemies (Dungeons & Darts' last
// hero of the round) ends the turn instead of passing it. A game already decided that only waits for
// the takeout (Bomb Defusal's last cut) shows "See result".
export interface NextButton {
  label: 'Next player' | 'Skip to next' | 'Finish game' | 'Next leg' | 'End turn' | 'See result'
  prominent: boolean
  enabled: boolean
}

export function nextButton(o: {
  manual: boolean
  dartCount: number
  locked: boolean
  active: boolean
  finish?: boolean
  legWon?: boolean
  endsRound?: boolean
  seeResult?: boolean
}): NextButton {
  if (o.finish) return { label: 'Finish game', prominent: true, enabled: o.active }
  if (o.seeResult) return { label: 'See result', prominent: true, enabled: o.active }
  if (o.legWon) return { label: 'Next leg', prominent: true, enabled: o.active }
  const done = o.manual || o.dartCount >= 3 || o.locked
  if (done && o.endsRound) return { label: 'End turn', prominent: true, enabled: o.active }
  return { label: done ? 'Next player' : 'Skip to next', prominent: done, enabled: o.active }
}
