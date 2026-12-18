// The coach's review of one seat's leg, as the leg review page renders it: every visit graded,
// three A–D skills and the coach's take.
import { bedAim } from './aims.js'
import { classifyDart, NOT_COUNTED, type DartClass } from './dartClass.js'
import { explainedNote, type VisitGrade, type VisitTag, type VisitValue } from './grade.js'
import { classifyVisit } from './visitText.js'
import { grouping, type Grouping } from './grouping.js'
import { fewestPath } from './minDarts.js'
import type { CoachModels } from './model.js'
import { strategyNotes, throwEvaluations, type CoachNote } from './notes.js'
import { executionStats } from './stats.js'
import { deltasOf, visitValues } from './value.js'
import { visitStart } from './visitStart.js'
import { tierOf, type CoachTierId } from './tiers.js'
import { mean } from '../math.js'
import { onFinish, throwsOf, type CoachLeg, type CoachVisit } from './walk.js'
import { DARTS_PER_VISIT, perVisitAverage } from '../darts.js'
import { plural } from '../plural.js'

/** `left`: the score after the dart; after a bust, the visit's start again. `bust`: this dart
 *  busted. The darts the game keeps after a bust aren't walked: `left` is the start, `bust` false,
 *  `class` notCounted. `delta`: the dart's change in checkout chance, in percentage points (value.ts),
 *  `closeness`: the credit for missing its target by little (grade.ts); both null on a Scoring visit
 *  and for the darts after a bust, `closeness` also for a hit or a typed dart. */
export type ReviewDart = {
  name: string
  /** The AIMS id of the bed it landed in (a single's outer bed); null off the board */
  bedAimId: string | null
  coords: { x: number; y: number } | null
  left: number
  bust: boolean
  class: DartClass
  delta: number | null
  closeness: number | null
}
export type ReviewVisit = {
  /** 1-based among the seat's visits in the leg */
  n: number
  left: number
  darts: ReviewDart[]
  scored: number
  then: number
  bust: boolean
  /** Every phase the visit went through, in order (grade.ts tagsOf) */
  tags: VisitTag[]
  grade: VisitGrade
  text: string
  /** The text is a tip's: shown in the blue Info style */
  tip: boolean
  notes: CoachNote[]
  /** The note the visit explains (grade.ts explainedNote): its dart and better aim are the ones to show; null without notes */
  explained: CoachNote | null
  /** How its placed darts sat together, and its rating; null with fewer than 2 (grouping.ts) */
  grouping: Grouping | null
  /** How the grade was worked out (grade.ts VisitValue); `startChance`: the checkout chance (%,
   *  value.ts) before the first dart, null on a Scoring visit */
  value: VisitValue & { startChance: number | null }
}
export type SkillGrade = { grade: 'A' | 'B' | 'C' | 'D' | null; line: string }
export type LegCounts = { lowVisits: number; badSetups: number; missedDoubles: number; clean: boolean }
export type LegReview = {
  /** The tier whose model judged the leg (tiers.ts targetTier) */
  coachTier: CoachTierId
  leg: number
  seat: number
  won: boolean
  darts: number
  average: number | null
  visits: ReviewVisit[]
  skills: { scoring: SkillGrade; setup: SkillGrade; doubling: SkillGrade }
  take: string
  counts: LegCounts
  /** The scoring visits' mean grouping spread and edge distance (grouping.ts); null without any */
  grouping: { spreadMm: number | null; edgeMm: number | null }
}
/** Leg pattern: a long finish takes more than this many darts from 170 or less to the checkout */
export const LONG_FINISH = 9
/** Leg pattern: scoring visits 4 and later average this much less than visits 1–3… */
export const LATE_DROP = 20
/** …in a leg with at least this many scoring visits */
export const LATE_DROP_VISITS = 6

export type ReviewContext = {
  startScore: number
  average: number | null
  /** The player's target tier's model and the reference landing */
  models: CoachModels
  opponentName: (seat: number) => string
}

/** Still being thrown: fewer than 3 darts, no checkout or bust yet. The fewest-darts floor/Brilliant
 *  rule (grade.ts OVERRIDES) must wait for the visit to be over, or a visit on pace reads as a made
 *  finish before the last dart is thrown (the live panel, the admin sandbox). */
const isOpenVisit = (v: CoachVisit): boolean => !v.bust && v.remaining !== 0 && v.darts.length < DARTS_PER_VISIT

/** A Setup visit graded Bad as a setup: by its checkout chance or a note, not by a low score (a leave dart's visit, on the scoring scale) */
const isBadSetup = (v: ReviewVisit) => v.grade === 'bad' && (v.value.scoring === null || v.notes.length > 0)

const NONE: SkillGrade = { grade: null, line: '–' }
const RANK = { A: 0, B: 1, C: 2, D: 3 }

/** The letter for a value against A, B and C's lower bounds */
const letter = (v: number, a: number, b: number, c: number): SkillGrade['grade'] => (v >= a ? 'A' : v >= b ? 'B' : v >= c ? 'C' : 'D')

/** By the leg's average against yours: A at +10 or more, B within ±10, C below −10 down to −25, D below */
export const scoringLetter = (d: number): SkillGrade['grade'] => (d >= 10 ? 'A' : d >= -10 ? 'B' : d >= -25 ? 'C' : 'D')

/** By the share of darts at a double that checked out: A at 40% or more, B 25%, C 10%, D below */
export const doublingLetter = (checkouts: number, darts: number): SkillGrade['grade'] => letter(checkouts / darts, 0.4, 0.25, 0.1)

/** A leg's darts at a double (thrown with a one-dart finish left) and its checkouts, from its stored
 *  counts: a won leg is exactly one checkout, and that dart was thrown at a double too. */
export const legDoubles = (counts: Pick<LegCounts, 'missedDoubles'>, won: boolean): { darts: number; checkouts: number } => ({
  darts: counts.missedDoubles + (won ? 1 : 0),
  checkouts: won ? 1 : 0,
})

/** The seat's 3-dart average over the whole game; busts score 0. */
function gameAverage(legs: readonly CoachLeg[], seat: number): number {
  const visits = legs.flatMap(l => l.visits.filter(v => v.seat === seat))
  const darts = visits.reduce((s, v) => s + v.darts.length, 0)
  return (
    perVisitAverage(
      visits.reduce((s, v) => s + v.scored, 0),
      darts,
    ) ?? 0
  )
}

export function reviewLeg(legs: readonly CoachLeg[], leg: number, seat: number, ctx: ReviewContext): LegReview | null {
  const l = legs.find(x => x.leg === leg)
  const mine = l?.visits.flatMap((v, i) => (v.seat === seat ? [{ v, i }] : [])) ?? []
  const darts = mine.reduce((s, { v }) => s + v.darts.length, 0)
  if (!l || darts === 0) return null

  const average = ctx.average ?? gameAverage(legs, seat)
  const { model, reference } = ctx.models
  const throws = throwsOf([l], seat, ctx.startScore, model)
  const evaluate = throwEvaluations(model)
  const notes = strategyNotes(throws, model, evaluate)
  const checkout = l.visits.find(v => v.remaining === 0 && !v.bust)
  const won = checkout?.seat === seat
  const lost = l.winner != null && l.winner !== seat

  // Every dart with the score before it, for the long finish
  const before: number[] = []
  const visits = mine.map(({ v, i }, k): ReviewVisit => {
    const start = visitStart(v)
    const vThrows = throws.filter(t => t.visit === i)
    // The darts on 170 or less left are the last ones of the visit: the scoring darts before them have no value change
    const onChance = vThrows.filter(onFinish)
    const skipped = vThrows.length - onChance.length
    const values = visitValues(onChance, evaluate, model)
    const deltas = [...Array<null>(skipped).fill(null), ...deltasOf(values)]
    const reviewDarts = v.darts.map((d, j): Omit<ReviewDart, 'closeness'> => {
      // Undefined for a dart after the bust
      const t = vThrows.at(j)
      before.push(t?.left ?? start)
      const bust = t?.bust ?? false
      const cls = t ? classifyDart(t, { evaluation: evaluate(t) }) : NOT_COUNTED
      const delta = deltas.at(j) ?? null
      return {
        name: d.segment.name,
        bedAimId: bedAim(d.segment.name)?.id ?? null,
        coords: d.coords,
        left: t?.after ?? start,
        bust,
        class: cls,
        delta,
      }
    })
    const vNotes = notes.filter(n => n.visit === i)
    // The walked darts' only: those after a bust aren't
    const walked = reviewDarts.slice(0, vThrows.length)
    const g = grouping(walked, v.scored, tierOf(model.tier).average)
    const grading = classifyVisit({
      start,
      throws: vThrows,
      scored: v.scored,
      then: v.remaining,
      bust: v.bust,
      classes: walked.map(d => d.class),
      deltas,
      grouping: g,
      notes: vNotes,
      average,
      first: k === 0,
      lastVisitOfLostLeg: lost && k === mine.length - 1,
      fewest: isOpenVisit(v) ? null : fewestPath(reference, start, vThrows.length, v.remaining, v.bust),
    })
    return {
      n: k + 1,
      left: start,
      // A walked dart's closeness is the one its grade summed (grade.ts DartTerm)
      darts: reviewDarts.map((d, j) => ({
        ...d,
        closeness: (j < skipped ? undefined : grading.value.terms[j - skipped])?.closeness ?? null,
      })),
      scored: v.scored,
      then: v.remaining,
      bust: v.bust,
      ...grading,
      notes: vNotes,
      explained: explainedNote(vNotes),
      grouping: g,
      value: { ...grading.value, startChance: values.length ? values[0] * 100 : null },
    }
  })

  const lowBand = (g: VisitGrade) => g === 'weak' || g === 'bad'
  const low = (v: ReviewVisit) => lowBand(v.grade)
  // A note's Bad on a leave dart is a setup mistake, not a low score: the scoring band says which
  const lowScore = (v: ReviewVisit) => lowBand(v.value.rule === 'note' ? v.value.band : v.grade)
  // Graded on the scoring scale, whatever the tag: a leave dart's visit is a scoring visit too
  const scoringVisits = visits.filter(v => v.value.scoring !== null)
  // Its most advanced phase is a setup: a visit that went on to a finish is a Doubling visit
  const setups = visits.filter(v => v.tags.at(-1) === 'setup')
  const stats = executionStats(throws)
  const counts: LegCounts = {
    lowVisits: scoringVisits.filter(lowScore).length,
    // The setup visits graded Bad as a setup, as the Setup skill's line counts them
    badSetups: setups.filter(isBadSetup).length,
    missedDoubles: stats.dartsAtDouble - stats.checkouts,
    clean: !visits.some(low),
  }

  const meanOf = (xs: (number | null | undefined)[]) => {
    const ns = xs.filter(x => x != null)
    return ns.length ? mean(ns) : null
  }
  const legGrouping = {
    spreadMm: meanOf(scoringVisits.map(v => v.grouping?.spreadMm)),
    edgeMm: meanOf(scoringVisits.map(v => v.grouping?.edgeMm)),
  }

  const legAverage = stats.scoringAverage
  const lowWords = counts.lowVisits === 0 ? 'no low visits' : counts.lowVisits === 1 ? 'one low visit' : `${counts.lowVisits} low visits`
  const skills = {
    scoring:
      legAverage === null
        ? NONE
        : { grade: scoringLetter(legAverage - average), line: `Leg average ${legAverage.toFixed(1)} · ${lowWords}` },
    setup: setups.length
      ? {
          grade: letter(1 - counts.badSetups / setups.length, 1, 0.75, 0.5),
          line: `${counts.badSetups} of ${plural(setups.length, 'setup visit')} graded Bad`,
        }
      : NONE,
    doubling: stats.dartsAtDouble
      ? {
          grade: doublingLetter(stats.checkouts, stats.dartsAtDouble),
          line: `${stats.checkouts} of ${plural(stats.dartsAtDouble, 'dart')} at a double`,
        }
      : NONE,
  }

  const take: string[] = []
  const myLast = mine[mine.length - 1].v.remaining
  if (won) take.push(`Won in ${darts} darts.`)
  else if (checkout && myLast <= 170 && model.fin[myLast][2] > 0) take.push(`You were on a finish after ${darts} darts and still lost.`)
  else if (checkout) take.push(`Lost: ${ctx.opponentName(checkout.seat)} checked out first.`)
  else take.push('Nobody checked out.')

  const graded = (['scoring', 'setup', 'doubling'] as const).flatMap(k => {
    const g = skills[k].grade
    return g === null ? [] : [{ k, rank: RANK[g] }]
  })
  const weakest = graded.reduce<(typeof graded)[number] | null>((w, s) => (w === null || s.rank > w.rank ? s : w), null)
  const faults = [
    [visits.filter(v => v.grade === 'bad').length, 'bad visit'],
    [visits.filter(v => v.grade === 'weak').length, 'weak visit'],
  ] as const
  const faultWords = faults
    .filter(([n]) => n > 0)
    .map(([n, word], i) => (n === 1 ? `${i === 0 ? 'One' : 'one'} ${word}` : plural(n, word)))
    .join(' and ')
  if (weakest === null || weakest.rank <= RANK.B) take.push(counts.clean ? 'A clean leg.' : `${faultWords}.`)
  else if (weakest.k === 'scoring') take.push('The scoring held you back.')
  else if (weakest.k === 'setup') take.push(`${plural(counts.badSetups, 'bad setup visit')}.`)
  else take.push(`${plural(counts.missedDoubles, 'missed double')}.`)

  const firstFinish = before.findIndex(b => b <= 170)
  if (won && firstFinish >= 0 && darts - firstFinish > LONG_FINISH)
    take.push(`From your first finish to the checkout took ${darts - firstFinish} darts.`)
  const scored = scoringVisits.map(v => v.scored)
  if (scored.length >= LATE_DROP_VISITS && mean(scored.slice(3)) <= mean(scored.slice(0, 3)) - LATE_DROP)
    take.push('Your scoring dropped after visit 3.')

  return {
    coachTier: model.tier,
    leg,
    seat,
    won,
    darts,
    average:
      perVisitAverage(
        mine.reduce((s, { v }) => s + v.scored, 0),
        darts,
      ) ?? 0,
    visits,
    skills,
    take: take.join(' '),
    counts,
    grouping: legGrouping,
  }
}
