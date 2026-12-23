// The live coach on the solo X01 match screen (coach.live.enabled): the next dart's best aims, the
// open visit's darts as the coach classes them, and the last finished visit's grade, by the model of
// the player's target tier (LiveCoach.svelte loads only that tier's table).
import type { Dart } from '$lib/api/game-ws'
import type { ReviewVisit } from '$shared/coach'
import { aimPoints, isDoubleAim, type Aim } from '$shared/coach/aims'
import type { CoachModels } from '$shared/coach/model'
import { coachOpenVisit, scoringAims } from '$shared/coach/openVisit'
import { afterDart, coachDart, dartPhase } from '$shared/coach/walk'
import { DARTS_PER_VISIT, perVisitAverage } from '$shared/darts.js'

export type LiveAim = { label: string; aimId: string; detail: string }
export type LiveCoach = {
  /** The score before the next dart */
  left: number
  /** More than 170 left, and not the leave dart (walk.ts): the scoring aims (points a dart); else the checkout aims (chance) */
  scoring: boolean
  /** The next dart's best aims; empty once the visit is done */
  aims: LiveAim[]
  /** The open visit as the coach reviews it; null before a dart */
  visit: ReviewVisit | null
  /** The visit is over (three darts, a bust or a checkout): its grade is final */
  done: boolean
}

const TOP = 3

/** "leaves 40", "leaves 37 or 40", "checks out" (a double or the bull to 0), "busts". */
function leaves(left: number, a: Aim, label: string): string {
  const word = (x: number | 'out' | 'bust') => (x === 'out' ? 'checks out' : x === 'bust' ? 'busts' : String(x))
  // The bull and the 25 are two beds of the bull aim: the label says which one is meant
  const [points, double] = label === '25' ? [[25], false] : label === 'Bull' ? [[50], true] : [aimPoints(a), isDoubleAim(a)]
  const each = [...new Set(points.map(p => afterDart(left, p, double)))]
  const head = typeof each[0] === 'number' ? `leaves ${each[0]}` : word(each[0])
  return each.length === 1 ? head : `${head} or ${word(each[1])}`
}

/** The coach on the open visit: `start` is the score when it started, `average` the player's
 *  (null: the visit's own, as the coach does without one), `models` their target tier's
 *  (loadCoachModels). Solo: no opponent, w = 1. */
export function liveCoach(models: CoachModels, start: number, darts: readonly Dart[], average: number | null): LiveCoach {
  const r = coachOpenVisit({ start, opponent: null, average }, darts.map(coachDart), models, TOP)
  const scoring = dartPhase({ left: r.left, darts: DARTS_PER_VISIT - darts.length }) === 'scoring'
  const aims = r.done
    ? []
    : scoring
      ? scoringAims(models.model, TOP).map(({ aim, points }) => ({
          label: aim.label,
          aimId: aim.id,
          detail: `${points.toFixed(1)} a dart`,
        }))
      : r.next.map(n => ({ label: n.label, aimId: n.aim.id, detail: `${Math.round(n.chance * 100)}% · ${leaves(r.left, n.aim, n.label)}` }))
  return { left: r.left, scoring, aims, visit: r.visit, done: r.done }
}

/** The graded visit to show: the open one once it's done, the last finished one (`last`) while
 *  the next has no dart yet, none once it has. */
export function shownVisit(last: ReviewVisit | null, live: LiveCoach): ReviewVisit | null {
  return live.done ? live.visit : live.visit ? null : last
}

export type LiveAverage = { value: number | null; line: string }

/** The average the coach grades against, as a stored review does: your X01 average over your last 100 legs
 *  (GET /api/coach/average), else this game's so far, else none (a scoring visit is then
 *  measured against itself). */
export function liveAverage(recent: number | null | undefined, points: number, darts: number): LiveAverage {
  if (recent != null) return { value: recent, line: `Graded against your average over your last 100 legs, ${recent.toFixed(1)}.` }
  const game = perVisitAverage(points, darts)
  if (game !== null) {
    return { value: game, line: `Graded against this game's average, ${game.toFixed(1)}.` }
  }
  return { value: null, line: 'No average yet: a scoring visit is graded on its own.' }
}
